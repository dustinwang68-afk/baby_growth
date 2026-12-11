import type { FastifyInstance } from "fastify";
import { nanoid } from "nanoid";
import { query, queryOne } from "../db.js";
import { requireAuth, requireFamily } from "../auth.js";

interface MilestoneBody {
  title: string;
  occurred_at?: string;
  note?: string | null;
  media_id?: string | null;
}

const SELECT_WITH_JOINS = `
  SELECT m.*, u.display_name as creator_name,
         med.url as media_url, med.thumb_url as media_thumb_url
  FROM milestones m
  JOIN users u ON u.id = m.created_by
  LEFT JOIN media med ON med.id = m.media_id
`;

function shape(row: any) {
  if (!row) return row;
  const { media_url, media_thumb_url, media_id, ...rest } = row;
  return {
    ...rest,
    media_id,
    media: media_id ? { id: media_id, url: media_url, thumb_url: media_thumb_url } : null,
  };
}

export default async function milestoneRoutes(app: FastifyInstance) {
  app.get("/api/milestones", { preHandler: [requireAuth, requireFamily] }, async (request, reply) => {
    const rows = await query<any>(
      `${SELECT_WITH_JOINS} WHERE m.family_id = $1 ORDER BY m.occurred_at DESC`,
      [request.familyId]
    );
    return reply.send({ milestones: rows.map(shape) });
  });

  app.post<{ Body: MilestoneBody }>(
    "/api/milestones",
    { preHandler: [requireAuth, requireFamily] },
    async (request, reply) => {
      const baby = await queryOne<{ id: string }>(
        "SELECT id FROM babies WHERE family_id = $1 LIMIT 1",
        [request.familyId]
      );
      if (!baby) return reply.code(409).send({ error: "no_baby", message: "请先在设置页填写宝宝信息" });

      const { title, occurred_at, note, media_id } = request.body || ({} as MilestoneBody);
      if (!title || !title.trim()) {
        return reply.code(400).send({ error: "invalid_input", message: "请填写里程碑标题" });
      }

      let validMediaId: string | null = null;
      if (media_id) {
        const media = await queryOne("SELECT id FROM media WHERE id = $1 AND family_id = $2", [
          media_id,
          request.familyId,
        ]);
        if (media) validMediaId = media_id;
      }

      const id = nanoid();
      await query(
        `INSERT INTO milestones (id, family_id, baby_id, title, note, occurred_at, media_id, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          id,
          request.familyId,
          baby.id,
          title.trim(),
          note?.trim() || null,
          occurred_at || new Date().toISOString(),
          validMediaId,
          request.authUser.id,
        ]
      );
      const created = await queryOne<any>(`${SELECT_WITH_JOINS} WHERE m.id = $1`, [id]);
      return reply.code(201).send({ milestone: shape(created) });
    }
  );

  app.put<{ Params: { id: string }; Body: MilestoneBody }>(
    "/api/milestones/:id",
    { preHandler: [requireAuth, requireFamily] },
    async (request, reply) => {
      const existing = await queryOne<any>(
        "SELECT * FROM milestones WHERE id = $1 AND family_id = $2",
        [request.params.id, request.familyId]
      );
      if (!existing) return reply.code(404).send({ error: "not_found", message: "里程碑不存在" });

      const { title, occurred_at, note, media_id } = request.body || ({} as MilestoneBody);
      if (title !== undefined && !title.trim()) {
        return reply.code(400).send({ error: "invalid_input", message: "请填写里程碑标题" });
      }

      let nextMediaId = existing.media_id;
      if (media_id !== undefined) {
        if (media_id === null) {
          nextMediaId = null;
        } else {
          const media = await queryOne("SELECT id FROM media WHERE id = $1 AND family_id = $2", [
            media_id,
            request.familyId,
          ]);
          nextMediaId = media ? media_id : existing.media_id;
        }
      }

      await query(
        `UPDATE milestones SET title = $1, note = $2, occurred_at = $3, media_id = $4, updated_at = now()
         WHERE id = $5`,
        [
          title !== undefined ? title.trim() : existing.title,
          note !== undefined ? note?.trim() || null : existing.note,
          occurred_at || existing.occurred_at,
          nextMediaId,
          request.params.id,
        ]
      );
      const updated = await queryOne<any>(`${SELECT_WITH_JOINS} WHERE m.id = $1`, [request.params.id]);
      return reply.send({ milestone: shape(updated) });
    }
  );

  app.delete<{ Params: { id: string } }>(
    "/api/milestones/:id",
    { preHandler: [requireAuth, requireFamily] },
    async (request, reply) => {
      const existing = await queryOne(
        "SELECT id FROM milestones WHERE id = $1 AND family_id = $2",
        [request.params.id, request.familyId]
      );
      if (!existing) return reply.code(404).send({ error: "not_found", message: "里程碑不存在" });
      await query("DELETE FROM milestones WHERE id = $1", [request.params.id]);
      return reply.send({ ok: true });
    }
  );
}
