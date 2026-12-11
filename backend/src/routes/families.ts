import type { FastifyInstance } from "fastify";
import { nanoid, customAlphabet } from "nanoid";
import { query, queryOne, withTransaction } from "../db.js";
import { requireAuth } from "../auth.js";

const inviteAlphabet = customAlphabet("ABCDEFGHJKLMNPQRSTUVWXYZ23456789", 6);

async function generateInviteCode(): Promise<string> {
  // Retry on the (very unlikely) collision.
  for (let i = 0; i < 20; i++) {
    const code = inviteAlphabet();
    const existing = await queryOne("SELECT id FROM families WHERE invite_code = $1", [code]);
    if (!existing) return code;
  }
  throw new Error("无法生成邀请码，请重试");
}

export default async function familyRoutes(app: FastifyInstance) {
  // Create a new family. Fails if the user already belongs to one.
  app.post<{ Body: { name?: string; baby_name?: string; birthday?: string } }>(
    "/api/families",
    { preHandler: requireAuth },
    async (request, reply) => {
      const userId = request.authUser.id;
      const already = await queryOne("SELECT family_id FROM family_members WHERE user_id = $1", [userId]);
      if (already) {
        return reply.code(409).send({ error: "already_in_family", message: "你已经加入了一个家庭" });
      }
      const { name, baby_name, birthday } = request.body || {};
      const familyId = nanoid();
      const inviteCode = await generateInviteCode();

      await withTransaction(async (run) => {
        await run(
          "INSERT INTO families (id, name, invite_code, created_by) VALUES ($1, $2, $3, $4)",
          [familyId, name?.trim() || "我的家庭", inviteCode, userId]
        );
        await run(
          "INSERT INTO family_members (id, family_id, user_id, role) VALUES ($1, $2, $3, 'owner')",
          [nanoid(), familyId, userId]
        );
        await run(
          "INSERT INTO babies (id, family_id, name, birthday, created_by) VALUES ($1, $2, $3, $4, $5)",
          [nanoid(), familyId, baby_name?.trim() || "", birthday || null, userId]
        );
      });

      return reply.send({ family_id: familyId, invite_code: inviteCode });
    }
  );

  // Join an existing family via invite code.
  app.post<{ Body: { invite_code?: string } }>(
    "/api/families/join",
    { preHandler: requireAuth },
    async (request, reply) => {
      const userId = request.authUser.id;
      const already = await queryOne("SELECT family_id FROM family_members WHERE user_id = $1", [userId]);
      if (already) {
        return reply.code(409).send({ error: "already_in_family", message: "你已经加入了一个家庭" });
      }
      const code = (request.body?.invite_code || "").trim().toUpperCase();
      if (!code) {
        return reply.code(400).send({ error: "invalid_input", message: "请输入邀请码" });
      }
      const family = await queryOne<{ id: string; name: string }>(
        "SELECT id, name FROM families WHERE invite_code = $1",
        [code]
      );
      if (!family) {
        return reply.code(404).send({ error: "not_found", message: "邀请码不存在，请确认后重试" });
      }
      await query(
        "INSERT INTO family_members (id, family_id, user_id, role) VALUES ($1, $2, $3, 'member')",
        [nanoid(), family.id, userId]
      );

      return reply.send({ family_id: family.id, family_name: family.name });
    }
  );

  // Current family info + member list.
  app.get("/api/families/me", { preHandler: requireAuth }, async (request, reply) => {
    const userId = request.authUser.id;
    const membership = await queryOne<{ family_id: string }>(
      "SELECT family_id FROM family_members WHERE user_id = $1",
      [userId]
    );
    if (!membership) {
      return reply.code(404).send({ error: "no_family", message: "尚未加入任何家庭" });
    }
    const family = await queryOne(
      "SELECT id, name, invite_code, created_at FROM families WHERE id = $1",
      [membership.family_id]
    );
    const members = await query(
      `SELECT u.id, u.display_name, u.email, fm.role, fm.created_at as joined_at
       FROM family_members fm JOIN users u ON u.id = fm.user_id
       WHERE fm.family_id = $1 ORDER BY fm.created_at ASC`,
      [membership.family_id]
    );
    return reply.send({ family, members });
  });
}
