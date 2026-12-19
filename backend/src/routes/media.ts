import type { FastifyInstance } from "fastify";
import { nanoid } from "nanoid";
import sharp from "sharp";
import { query, queryOne } from "../db.js";
import { requireAuth, requireFamily } from "../auth.js";
import { deleteImagePair, uploadImagePair } from "../storage.js";

const ALLOWED_IMAGE_MIME = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
// The handful of video formats phone cameras actually produce: mp4
// (Android and most cameras), mov (iPhone's default), webm (some
// Android/desktop recorders).
const ALLOWED_VIDEO_MIME = new Set(["video/mp4", "video/quicktime", "video/webm"]);
const EXT_BY_MIME: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "video/mp4": "mp4",
  "video/quicktime": "mov",
  "video/webm": "webm",
};
const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
// Phone videos run much larger than photos; capped well under common
// free-tier Storage per-file limits so an oversized clip fails fast with
// a clear message instead of a confusing upload error.
const MAX_VIDEO_BYTES = 50 * 1024 * 1024;

export default async function mediaRoutes(app: FastifyInstance) {
  app.post(
    "/api/media/upload",
    { preHandler: [requireAuth, requireFamily] },
    async (request, reply) => {
      const file = await (request as any).file();
      if (!file) {
        return reply.code(400).send({ error: "no_file", message: "请选择要上传的照片或视频" });
      }
      const isImage = ALLOWED_IMAGE_MIME.has(file.mimetype);
      const isVideo = ALLOWED_VIDEO_MIME.has(file.mimetype);
      if (!isImage && !isVideo) {
        return reply
          .code(400)
          .send({ error: "invalid_type", message: "仅支持 JPG / PNG / WEBP / GIF 图片，或 MP4 / MOV / WEBM 视频" });
      }
      const buffer: Buffer = await file.toBuffer();
      const maxBytes = isVideo ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;
      if (buffer.length > maxBytes) {
        return reply.code(400).send({
          error: "too_large",
          message: isVideo ? "视频不能超过 50MB" : "图片不能超过 15MB",
        });
      }

      // Videos don't get a generated thumbnail (sharp can't decode video
      // frames) — the frontend plays the original file directly wherever
      // it would otherwise show a thumbnail.
      let thumbBuffer: Buffer | null = null;
      if (isImage) {
        try {
          thumbBuffer = await sharp(buffer).rotate().resize(480, 480, { fit: "cover" }).jpeg({ quality: 78 }).toBuffer();
        } catch {
          // Best-effort: fall back to the original if thumbnailing fails
          // (e.g. an animated GIF sharp can't summarize into a single frame).
          thumbBuffer = null;
        }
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
        media: { id, url: uploaded.url, thumb_url: uploaded.thumbUrl, mime_type: file.mimetype },
      });
    }
  );

  // Powers the 相册 (album) page: every photo or video ever uploaded for
  // the family — diary attachments, milestone covers, and media uploaded
  // straight into the album — shown as one unified stream. mime_type lets
  // the frontend tell photos and videos apart (videos have no generated
  // thumbnail, so thumb_url just points at the original file).
  app.get(
    "/api/media",
    { preHandler: [requireAuth, requireFamily] },
    async (request, reply) => {
      const media = await query(
        "SELECT id, url, thumb_url, mime_type, created_at FROM media WHERE family_id = $1 ORDER BY created_at DESC",
        [request.familyId]
      );
      return reply.send({ media });
    }
  );

  app.delete<{ Params: { id: string } }>(
    "/api/media/:id",
    { preHandler: [requireAuth, requireFamily] },
    async (request, reply) => {
      const existing = await queryOne<{ id: string; storage_path: string }>(
        "SELECT id, storage_path FROM media WHERE id = $1 AND family_id = $2",
        [request.params.id, request.familyId]
      );
      if (!existing) return reply.code(404).send({ error: "not_found", message: "照片不存在" });

      // A photo still attached to a diary entry, used as a milestone's
      // cover, or set as the baby's avatar shouldn't silently disappear
      // out from under those — ask the user to detach it there first.
      const [diaryUse, milestoneUse, avatarUse] = await Promise.all([
        queryOne("SELECT 1 FROM diary_media WHERE media_id = $1", [existing.id]),
        queryOne("SELECT 1 FROM milestones WHERE media_id = $1", [existing.id]),
        queryOne("SELECT 1 FROM babies WHERE avatar_media_id = $1", [existing.id]),
      ]);
      if (diaryUse || milestoneUse || avatarUse) {
        return reply.code(409).send({
          error: "media_in_use",
          message: "这张照片还被日记、里程碑或宝宝头像使用，请先在那里移除后再删除",
        });
      }

      await query("DELETE FROM media WHERE id = $1", [existing.id]);
      try {
        await deleteImagePair(existing.storage_path);
      } catch (err) {
        // The DB row is already gone (the source of truth for the album);
        // a leftover storage object is just wasted space, not a bug.
        request.log.warn(err, "删除存储中的图片文件失败");
      }
      return reply.send({ ok: true });
    }
  );
}
