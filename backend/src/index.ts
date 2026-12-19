import Fastify from "fastify";
import cors from "@fastify/cors";
import jwt from "@fastify/jwt";
import multipart from "@fastify/multipart";
import { runMigrations } from "./db.js";

import authRoutes from "./routes/auth.js";
import familyRoutes from "./routes/families.js";
import babyRoutes from "./routes/baby.js";
import logRoutes from "./routes/logs.js";
import diaryRoutes from "./routes/diaries.js";
import mediaRoutes from "./routes/media.js";
import timelineRoutes from "./routes/timeline.js";
import milestoneRoutes from "./routes/milestones.js";
import pushRoutes from "./routes/push.js";
import backupRoutes from "./routes/backup.js";
import recipeRoutes from "./routes/recipes.js";

const app = Fastify({ logger: true });

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  // eslint-disable-next-line no-console
  console.warn(
    "[warn] JWT_SECRET 未设置，使用开发默认值。生产环境（Render 等）请务必通过环境变量设置 JWT_SECRET。"
  );
}

const corsOriginEnv = process.env.CORS_ORIGIN;
const corsOrigin =
  !corsOriginEnv || corsOriginEnv === "*" ? true : corsOriginEnv.split(",").map((s) => s.trim());

await app.register(cors, {
  origin: corsOrigin,
});
await app.register(jwt, {
  secret: JWT_SECRET || "dev-only-insecure-secret-change-me",
  sign: { expiresIn: "30d" },
});
await app.register(multipart, {
  // Hard ceiling for any upload; media.ts enforces the tighter per-type
  // limits (15MB photos, 50MB videos) and returns a friendlier message
  // before a file ever gets this large.
  limits: { fileSize: 50 * 1024 * 1024 },
});

app.get("/api/health", async () => ({ ok: true }));

await app.register(authRoutes);
await app.register(familyRoutes);
await app.register(babyRoutes);
await app.register(logRoutes);
await app.register(diaryRoutes);
await app.register(mediaRoutes);
await app.register(timelineRoutes);
await app.register(milestoneRoutes);
await app.register(pushRoutes);
await app.register(backupRoutes);
await app.register(recipeRoutes);

const port = Number(process.env.PORT) || 4000;
const host = process.env.HOST || "0.0.0.0";

try {
  await runMigrations();
} catch (err) {
  app.log.error(err, "数据库迁移失败，请检查 DATABASE_URL 是否正确");
  process.exit(1);
}

app
  .listen({ port, host })
  .then(() => {
    app.log.info(`baby-growth-backend listening on ${host}:${port}`);
  })
  .catch((err) => {
    app.log.error(err);
    process.exit(1);
  });
