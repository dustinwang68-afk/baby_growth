import type { FastifyReply, FastifyRequest } from "fastify";
import { queryOne } from "./db.js";

export interface AuthUser {
  id: string;
  email: string;
  display_name: string;
}

declare module "fastify" {
  interface FastifyRequest {
    authUser: AuthUser;
    familyId: string;
  }
}

/**
 * Verifies the JWT and attaches `request.authUser`.
 * Use as a preHandler on any route that requires login.
 */
export async function requireAuth(request: FastifyRequest, reply: FastifyReply) {
  try {
    await request.jwtVerify();
    const payload = request.user as { sub: string; email: string; name: string };
    request.authUser = { id: payload.sub, email: payload.email, display_name: payload.name };
  } catch {
    reply.code(401).send({ error: "unauthorized", message: "请先登录" });
  }
}

/**
 * Requires the user to belong to a family and attaches `request.familyId`.
 * Must run after requireAuth.
 */
export async function requireFamily(request: FastifyRequest, reply: FastifyReply) {
  const row = await queryOne<{ family_id: string }>(
    "SELECT family_id FROM family_members WHERE user_id = $1 LIMIT 1",
    [request.authUser.id]
  );
  if (!row) {
    reply.code(409).send({ error: "no_family", message: "请先创建或加入家庭" });
    return;
  }
  request.familyId = row.family_id;
}
