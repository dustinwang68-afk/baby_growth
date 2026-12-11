import type { FastifyInstance } from "fastify";
import bcrypt from "bcryptjs";
import { nanoid } from "nanoid";
import { query, queryOne } from "../db.js";
import { requireAuth } from "../auth.js";

interface RegisterBody {
  email: string;
  password: string;
  display_name: string;
}
interface LoginBody {
  email: string;
  password: string;
}

export default async function authRoutes(app: FastifyInstance) {
  app.post<{ Body: RegisterBody }>("/api/auth/register", async (request, reply) => {
    const { email, password, display_name } = request.body || ({} as RegisterBody);
    if (!email || !password || !display_name) {
      return reply.code(400).send({ error: "invalid_input", message: "邮箱、密码、昵称均为必填" });
    }
    if (password.length < 6) {
      return reply.code(400).send({ error: "weak_password", message: "密码至少 6 位" });
    }
    const normalizedEmail = email.toLowerCase();
    const existing = await queryOne("SELECT id FROM users WHERE email = $1", [normalizedEmail]);
    if (existing) {
      return reply.code(409).send({ error: "email_taken", message: "该邮箱已被注册" });
    }
    const id = nanoid();
    const hash = bcrypt.hashSync(password, 10);
    await query(
      "INSERT INTO users (id, email, password_hash, display_name) VALUES ($1, $2, $3, $4)",
      [id, normalizedEmail, hash, display_name]
    );

    const token = app.jwt.sign({ sub: id, email: normalizedEmail, name: display_name });
    return reply.send({ token, user: { id, email: normalizedEmail, display_name } });
  });

  app.post<{ Body: LoginBody }>("/api/auth/login", async (request, reply) => {
    const { email, password } = request.body || ({} as LoginBody);
    if (!email || !password) {
      return reply.code(400).send({ error: "invalid_input", message: "请输入邮箱和密码" });
    }
    const user = await queryOne<{ id: string; email: string; password_hash: string; display_name: string }>(
      "SELECT id, email, password_hash, display_name FROM users WHERE email = $1",
      [email.toLowerCase()]
    );
    if (!user || !bcrypt.compareSync(password, user.password_hash)) {
      return reply.code(401).send({ error: "invalid_credentials", message: "邮箱或密码不正确" });
    }
    const token = app.jwt.sign({ sub: user.id, email: user.email, name: user.display_name });
    return reply.send({
      token,
      user: { id: user.id, email: user.email, display_name: user.display_name },
    });
  });

  app.get("/api/auth/me", { preHandler: requireAuth }, async (request) => {
    return { user: request.authUser };
  });
}
