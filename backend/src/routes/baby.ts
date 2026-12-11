import type { FastifyInstance } from "fastify";
import { query, queryOne } from "../db.js";
import { requireAuth, requireFamily } from "../auth.js";

interface UpdateBabyBody {
  name?: string;
  birthday?: string | null;
  gender?: string;
  avatar_media_id?: string | null;
}

export default async function babyRoutes(app: FastifyInstance) {
  app.get(
    "/api/baby",
    { preHandler: [requireAuth, requireFamily] },
    async (request, reply) => {
      const baby = await queryOne("SELECT * FROM babies WHERE family_id = $1 LIMIT 1", [request.familyId]);
      if (!baby) return reply.code(404).send({ error: "not_found", message: "未找到宝宝信息" });
      return reply.send({ baby });
    }
  );

  app.put<{ Body: UpdateBabyBody }>(
    "/api/baby",
    { preHandler: [requireAuth, requireFamily] },
    async (request, reply) => {
      const current = await queryOne<any>("SELECT * FROM babies WHERE family_id = $1 LIMIT 1", [request.familyId]);
      if (!current) return reply.code(404).send({ error: "not_found", message: "未找到宝宝信息" });

      const { name, birthday, gender, avatar_media_id } = request.body || {};
      await query(
        `UPDATE babies SET name = $1, birthday = $2, gender = $3, avatar_media_id = $4, updated_at = now()
         WHERE id = $5`,
        [
          name !== undefined ? name.trim() : current.name,
          birthday !== undefined ? birthday : current.birthday,
          gender !== undefined ? gender : current.gender,
          avatar_media_id !== undefined ? avatar_media_id : current.avatar_media_id,
          current.id,
        ]
      );

      const updated = await queryOne("SELECT * FROM babies WHERE id = $1", [current.id]);
      return reply.send({ baby: updated });
    }
  );
}
