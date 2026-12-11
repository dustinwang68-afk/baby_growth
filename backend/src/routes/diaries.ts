import type { FastifyInstance } from "fastify";
import { nanoid } from "nanoid";
import { query, queryOne, withTransaction } from "../db.js";
import { requireAuth, requireFamily } from "../auth.js";

interface DiaryBody {
  content: string;
  occurred_at?: string;
  media_ids?: string[];
}

async function attachMedia(diaryIds: string[]) {
  const map = new Map<string, any[]>();
  if (diaryIds.length === 0) return map;
  const rows = await query<any>(
    `SELECT dm.diary_id, m.id, m.url, m.thumb_url
     FROM diary_media dm JOIN media m ON m.id = dm.media_id
     WHERE dm.diary_id = ANY($1::text[])`,
    [diaryIds]
  );
  for (const r of rows) {
    const list = map.get(r.diary_id) || [];
    list.push({ id: r.id, url: r.url, thumb_url: r.thumb_url });
    map.set(r.diary_id, list);
  }
  return map;
}

export default async function diaryRoutes(app: FastifyInstance) {
  app.get("/api/diaries", { preHandler: [requireAuth, requireFamily] }, async (request, reply) => {
    const diaries = await query<any>(
      `SELECT d.*, u.display_name as creator_name FROM diaries d
       JOIN users u ON u.id = d.created_by
       WHERE d.family_id = $1 ORDER BY d.occurred_at DESC`,
      [request.familyId]
    );

    const mediaMap = await attachMedia(diaries.map((d) => d.id));
    const commentCounts = await query<{ diary_id: string; cnt: string }>(
      "SELECT diary_id, COUNT(*) as cnt FROM comments WHERE family_id = $1 GROUP BY diary_id",
      [request.familyId]
    );
    const countMap = new Map(commentCounts.map((c) => [c.diary_id, Number(c.cnt)]));

    const result = diaries.map((d) => ({
      ...d,
      media: mediaMap.get(d.id) || [],
      comment_count: countMap.get(d.id) || 0,
    }));
    return reply.send({ diaries: result });
  });

  app.get<{ Params: { id: string } }>(
    "/api/diaries/:id/comments",
    { preHandler: [requireAuth, requireFamily] },
    async (request, reply) => {
      const diary = await queryOne(
        "SELECT id FROM diaries WHERE id = $1 AND family_id = $2",
        [request.params.id, request.familyId]
      );
      if (!diary) return reply.code(404).send({ error: "not_found", message: "日记不存在" });
      const comments = await query(
        `SELECT c.*, u.display_name as creator_name FROM comments c
         JOIN users u ON u.id = c.created_by
         WHERE c.diary_id = $1 ORDER BY c.created_at ASC`,
        [request.params.id]
      );
      return reply.send({ comments });
    }
  );

  app.post<{ Body: DiaryBody }>(
    "/api/diaries",
    { preHandler: [requireAuth, requireFamily] },
    async (request, reply) => {
      const baby = await queryOne<{ id: string }>(
        "SELECT id FROM babies WHERE family_id = $1 LIMIT 1",
        [request.familyId]
      );
      if (!baby) return reply.code(409).send({ error: "no_baby", message: "请先在设置页填写宝宝信息" });

      const { content, occurred_at, media_ids } = request.body || ({} as DiaryBody);
      if (!content || !content.trim()) {
        return reply.code(400).send({ error: "invalid_input", message: "日记内容不能为空" });
      }
      const id = nanoid();

      await withTransaction(async (run) => {
        await run(
          "INSERT INTO diaries (id, family_id, baby_id, content, occurred_at, created_by) VALUES ($1, $2, $3, $4, $5, $6)",
          [id, request.familyId, baby.id, content.trim(), occurred_at || new Date().toISOString(), request.authUser.id]
        );
        for (const mediaId of media_ids || []) {
          const media = await run("SELECT id FROM media WHERE id = $1 AND family_id = $2", [mediaId, request.familyId]);
          if (media.length > 0) {
            await run("INSERT INTO diary_media (diary_id, media_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", [id, mediaId]);
          }
        }
      });

      const created = await queryOne<any>(
        "SELECT d.*, u.display_name as creator_name FROM diaries d JOIN users u ON u.id = d.created_by WHERE d.id = $1",
        [id]
      );
      const mediaMap = await attachMedia([id]);
      return reply.code(201).send({ diary: { ...created, media: mediaMap.get(id) || [], comment_count: 0 } });
    }
  );

  app.put<{ Params: { id: string }; Body: DiaryBody }>(
    "/api/diaries/:id",
    { preHandler: [requireAuth, requireFamily] },
    async (request, reply) => {
      const existing = await queryOne<any>(
        "SELECT * FROM diaries WHERE id = $1 AND family_id = $2",
        [request.params.id, request.familyId]
      );
      if (!existing) return reply.code(404).send({ error: "not_found", message: "日记不存在" });

      const { content, occurred_at } = request.body || ({} as DiaryBody);
      await query(
        "UPDATE diaries SET content = $1, occurred_at = $2, updated_at = now() WHERE id = $3",
        [
          content !== undefined ? content.trim() : existing.content,
          occurred_at || existing.occurred_at,
          request.params.id,
        ]
      );
      const updated = await queryOne(
        "SELECT d.*, u.display_name as creator_name FROM diaries d JOIN users u ON u.id = d.created_by WHERE d.id = $1",
        [request.params.id]
      );
      return reply.send({ diary: updated });
    }
  );

  app.delete<{ Params: { id: string } }>(
    "/api/diaries/:id",
    { preHandler: [requireAuth, requireFamily] },
    async (request, reply) => {
      const existing = await queryOne(
        "SELECT id FROM diaries WHERE id = $1 AND family_id = $2",
        [request.params.id, request.familyId]
      );
      if (!existing) return reply.code(404).send({ error: "not_found", message: "日记不存在" });
      await query("DELETE FROM diaries WHERE id = $1", [request.params.id]);
      return reply.send({ ok: true });
    }
  );

  app.post<{ Params: { id: string }; Body: { content: string } }>(
    "/api/diaries/:id/comments",
    { preHandler: [requireAuth, requireFamily] },
    async (request, reply) => {
      const diary = await queryOne(
        "SELECT id FROM diaries WHERE id = $1 AND family_id = $2",
        [request.params.id, request.familyId]
      );
      if (!diary) return reply.code(404).send({ error: "not_found", message: "日记不存在" });
      const content = (request.body?.content || "").trim();
      if (!content) return reply.code(400).send({ error: "invalid_input", message: "留言内容不能为空" });

      const id = nanoid();
      await query(
        "INSERT INTO comments (id, family_id, diary_id, content, created_by) VALUES ($1, $2, $3, $4, $5)",
        [id, request.familyId, request.params.id, content, request.authUser.id]
      );
      const created = await queryOne(
        "SELECT c.*, u.display_name as creator_name FROM comments c JOIN users u ON u.id = c.created_by WHERE c.id = $1",
        [id]
      );
      return reply.code(201).send({ comment: created });
    }
  );

  app.delete<{ Params: { id: string } }>(
    "/api/comments/:id",
    { preHandler: [requireAuth, requireFamily] },
    async (request, reply) => {
      const existing = await queryOne(
        "SELECT id FROM comments WHERE id = $1 AND family_id = $2",
        [request.params.id, request.familyId]
      );
      if (!existing) return reply.code(404).send({ error: "not_found", message: "留言不存在" });
      await query("DELETE FROM comments WHERE id = $1", [request.params.id]);
      return reply.send({ ok: true });
    }
  );
}
