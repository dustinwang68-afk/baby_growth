import type { FastifyInstance } from "fastify";
import { nanoid } from "nanoid";
import sharp from "sharp";
import { query } from "../db.js";
import { requireAuth, requireFamily } from "../auth.js";
import { uploadImagePair } from "../storage.js";

const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
const EXT_BY_MIME: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

export default async function mediaRoutes(app: FastifyInstance) {
  app.post(
    "/api/media/upload",
    { preHandler: [requireAuth, requireFamily] },
    async (request, reply) => {
      const file = await (request as any).file();
      if (!file) {
        return reply.code(400).send({ error: "no_file", message: "请选择要上传的图片" });
      }
      if (!ALLOWED_MIME.has(file.mimetype)) {
        return reply.code(400).send({ error: "invalid_type", message: "仅支持 JPG / PNG / WEBP / GIF 图片" });
      }
      const buffer: Buffer = await file.toBuffer();
      if (buffer.length > 15 * 1024 * 1024) {
        return reply.code(400).send({ error: "too_large", message: "图片不能超过 15MB" });
      }

      let thumbBuffer: Buffer | null = null;
      try {
        thumbBuffer = await sharp(buffer).rotate().resize(480, 480, { fit: "cover" }).jpeg({ quality: 78 }).toBuffer();
      } catch {
        // Best-effort: fall back to the original if thumbnailing fails
        // (e.g. an animated GIF sharp can't summarize into a single frame).
        thumbBuffer = null;
      }

      const id = nanoid();
      const ext = EXT_BY_MIME[file.mimetype] || "jpg";

      let uploaded;
      try {
        uploaded = await uploadImagePair(request.familyId, id, ext, buffer, file.mimetype, thumbBuffer);
      } catch (err: any) {
        request.log.error(err);
        return reply.code(502).send({ error: "upload_failed", message: err?.message || "图片上传失败，请重试" });
      }

      await query(
        "INSERT INTO media (id, family_id, url, thumb_url, storage_path, mime_type, created_by) VALUES ($1, $2, $3, $4, $5, $6, $7)",
        [id, request.familyId, uploaded.url, uploaded.thumbUrl, uploaded.storagePath, file.mimetype, request.authUser.id]
      );

      return reply.code(201).send({
        media: { id, url: uploaded.url, thumb_url: uploaded.thumbUrl },
      });
    }
  );
}
