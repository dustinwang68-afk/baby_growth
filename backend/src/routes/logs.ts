import type { FastifyInstance } from "fastify";
import { nanoid } from "nanoid";
import { query, queryOne } from "../db.js";
import { requireAuth, requireFamily } from "../auth.js";

// growth_weight/growth_height piggyback on the same daily_logs table:
// value_number holds the weight (kg) or height (cm), occurred_at is the
// measurement date. This avoids a dedicated growth table since the shape
// (one numeric value + a timestamp + an optional note) is identical.
const LOG_TYPES = ["feeding", "sleep", "diaper", "vaccine", "medical", "other", "growth_weight", "growth_height"];

interface LogBody {
  type: string;
  occurred_at: string;
  ended_at?: string | null;
  value_number?: number | null;
  value_text?: string | null;
  note?: string | null;
}

interface LogQuery {
  date?: string; // YYYY-MM-DD, filters by occurred_at day
  from?: string;
  to?: string;
  type?: string;
}

export default async function logRoutes(app: FastifyInstance) {
  app.get<{ Querystring: LogQuery }>(
    "/api/logs",
    { preHandler: [requireAuth, requireFamily] },
    async (request, reply) => {
      const baby = await queryOne<{ id: string }>(
        "SELECT id FROM babies WHERE family_id = $1 LIMIT 1",
        [request.familyId]
      );
      if (!baby) return reply.send({ logs: [] });

      const { date, from, to, type } = request.query || {};
      let sql = `SELECT dl.*, u.display_name as creator_name
                 FROM daily_logs dl JOIN users u ON u.id = dl.created_by
                 WHERE dl.family_id = $1`;
      const params: any[] = [request.familyId];

      if (date) {
        params.push(date);
        sql += ` AND dl.occurred_at::date = $${params.length}::date`;
      }
      if (from) {
        params.push(from);
        sql += ` AND dl.occurred_at >= $${params.length}`;
      }
      if (to) {
        params.push(to);
        sql += ` AND dl.occurred_at <= $${params.length}`;
      }
      if (type && LOG_TYPES.includes(type)) {
        params.push(type);
        sql += ` AND dl.type = $${params.length}`;
      }
      sql += " ORDER BY dl.occurred_at DESC";

      const logs = await query(sql, params);
      return reply.send({ logs });
    }
  );

  app.post<{ Body: LogBody }>(
    "/api/logs",
    { preHandler: [requireAuth, requireFamily] },
    async (request, reply) => {
      const baby = await queryOne<{ id: string }>(
        "SELECT id FROM babies WHERE family_id = $1 LIMIT 1",
        [request.familyId]
      );
      if (!baby) return reply.code(409).send({ error: "no_baby", message: "请先在设置页填写宝宝信息" });

      const { type, occurred_at, ended_at, value_number, value_text, note } =
        request.body || ({} as LogBody);
      if (!type || !LOG_TYPES.includes(type)) {
        return reply.code(400).send({ error: "invalid_type", message: "记录类型不合法" });
      }
      if (!occurred_at) {
        return reply.code(400).send({ error: "invalid_input", message: "请填写时间" });
      }
      const id = nanoid();
      await query(
        `INSERT INTO daily_logs
          (id, family_id, baby_id, type, occurred_at, ended_at, value_number, value_text, note, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [
          id,
          request.familyId,
          baby.id,
          type,
          occurred_at,
          ended_at || null,
          value_number ?? null,
          value_text ?? null,
          note ?? null,
          request.authUser.id,
        ]
      );
      const created = await queryOne(
        `SELECT dl.*, u.display_name as creator_name FROM daily_logs dl
         JOIN users u ON u.id = dl.created_by WHERE dl.id = $1`,
        [id]
      );
      return reply.code(201).send({ log: created });
    }
  );

  app.put<{ Params: { id: string }; Body: LogBody }>(
    "/api/logs/:id",
    { preHandler: [requireAuth, requireFamily] },
    async (request, reply) => {
      const existing = await queryOne<any>(
        "SELECT * FROM daily_logs WHERE id = $1 AND family_id = $2",
        [request.params.id, request.familyId]
      );
      if (!existing) return reply.code(404).send({ error: "not_found", message: "记录不存在" });

      const { type, occurred_at, ended_at, value_number, value_text, note } =
        request.body || ({} as LogBody);
      if (type && !LOG_TYPES.includes(type)) {
        return reply.code(400).send({ error: "invalid_type", message: "记录类型不合法" });
      }
      await query(
        `UPDATE daily_logs SET type = $1, occurred_at = $2, ended_at = $3, value_number = $4,
          value_text = $5, note = $6, updated_at = now() WHERE id = $7`,
        [
          type || existing.type,
          occurred_at || existing.occurred_at,
          ended_at !== undefined ? ended_at : existing.ended_at,
          value_number !== undefined ? value_number : existing.value_number,
          value_text !== undefined ? value_text : existing.value_text,
          note !== undefined ? note : existing.note,
          request.params.id,
        ]
      );
      const updated = await queryOne(
        `SELECT dl.*, u.display_name as creator_name FROM daily_logs dl
         JOIN users u ON u.id = dl.created_by WHERE dl.id = $1`,
        [request.params.id]
      );
      return reply.send({ log: updated });
    }
  );

  app.delete<{ Params: { id: string } }>(
    "/api/logs/:id",
    { preHandler: [requireAuth, requireFamily] },
    async (request, reply) => {
      const existing = await queryOne(
        "SELECT id FROM daily_logs WHERE id = $1 AND family_id = $2",
        [request.params.id, request.familyId]
      );
      if (!existing) return reply.code(404).send({ error: "not_found", message: "记录不存在" });
      await query("DELETE FROM daily_logs WHERE id = $1", [request.params.id]);
      return reply.send({ ok: true });
    }
  );
}
