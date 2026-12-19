import type { FastifyInstance } from "fastify";
import { nanoid } from "nanoid";
import { query, queryOne } from "../db.js";
import { requireAuth, requireFamily } from "../auth.js";
import { getVapidPublicKey, sendPush } from "../push.js";

interface SubscribeBody {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

export default async function pushRoutes(app: FastifyInstance) {
  app.get("/api/push/public-key", { preHandler: [requireAuth] }, async (_request, reply) => {
    try {
      return reply.send({ publicKey: getVapidPublicKey() });
    } catch (err: any) {
      return reply.code(503).send({ error: "push_not_configured", message: err?.message || "推送功能未配置" });
    }
  });

  app.post<{ Body: SubscribeBody }>(
    "/api/push/subscribe",
    { preHandler: [requireAuth, requireFamily] },
    async (request, reply) => {
      // Pulled into plain local variables (rather than destructuring
      // `keys.p256dh`/`keys.auth` directly, or checking `keys?.p256dh`
      // in the guard below) so the `!a || !b || !c` early-return guard
      // narrows each one to a definite string afterward — matching the
      // pattern already used elsewhere in this codebase to avoid a
      // TS control-flow narrowing pitfall with optional-chained fields.
      const endpoint = request.body?.endpoint;
      const p256dh = request.body?.keys?.p256dh;
      const auth = request.body?.keys?.auth;
      if (!endpoint || !p256dh || !auth) {
        return reply.code(400).send({ error: "invalid_input", message: "订阅信息不完整" });
      }
      const existing = await queryOne<{ id: string }>(
        "SELECT id FROM push_subscriptions WHERE endpoint = $1",
        [endpoint]
      );
      if (existing) {
        await query(
          "UPDATE push_subscriptions SET family_id = $1, user_id = $2, p256dh = $3, auth = $4 WHERE id = $5",
          [request.familyId, request.authUser.id, p256dh, auth, existing.id]
        );
      } else {
        await query(
          "INSERT INTO push_subscriptions (id, family_id, user_id, endpoint, p256dh, auth) VALUES ($1, $2, $3, $4, $5, $6)",
          [nanoid(), request.familyId, request.authUser.id, endpoint, p256dh, auth]
        );
      }
      return reply.code(201).send({ ok: true });
    }
  );

  app.delete<{ Querystring: { endpoint?: string } }>(
    "/api/push/subscribe",
    { preHandler: [requireAuth] },
    async (request, reply) => {
      // A query param rather than a body: the frontend's generic `api.delete`
      // helper doesn't send a request body (DELETE requests with bodies are
      // also inconsistently supported across fetch/proxy layers), so the
      // endpoint travels in the URL instead.
      const endpoint = request.query?.endpoint;
      if (!endpoint) return reply.code(400).send({ error: "invalid_input", message: "缺少 endpoint" });
      await query("DELETE FROM push_subscriptions WHERE endpoint = $1 AND user_id = $2", [
        endpoint,
        request.authUser.id,
      ]);
      return reply.send({ ok: true });
    }
  );

  // Called once a day by a GitHub Actions scheduled workflow (see
  // .github/workflows/daily-push.yml) rather than an in-process timer:
  // Render's free tier spins the instance down after inactivity, so a
  // setInterval/node-cron job inside this process can't be trusted to
  // still be running at 18:00 — an external HTTP call both wakes the
  // instance and fires the reminder. Authenticated with a shared secret
  // instead of a user's JWT since no human is logged in for this call.
  app.post("/api/push/trigger-daily", async (request, reply) => {
    const secret = process.env.PUSH_CRON_SECRET;
    if (!secret || request.headers["x-cron-secret"] !== secret) {
      return reply.code(401).send({ error: "unauthorized", message: "密钥不正确" });
    }

    const subs = await query<{ id: string; endpoint: string; p256dh: string; auth: string }>(
      "SELECT id, endpoint, p256dh, auth FROM push_subscriptions"
    );

    let sent = 0;
    let removed = 0;
    // Surfaced in the response (this endpoint is already gated by the
    // cron secret, same as everything else here) rather than only
    // request.log.warn, since there's currently no way to read this
    // process's logs other than through this response.
    const errors: { statusCode: number | null; message: string }[] = [];
    for (const sub of subs) {
      try {
        await sendPush(sub, {
          title: "宝宝成长档案",
          body: "记得记录一下宝宝今天的喂养、睡眠等日常哦 👶",
          url: "./#/logs",
        });
        sent++;
      } catch (err: any) {
        // 404/410 means the push service has permanently invalidated this
        // subscription (uninstalled, permission revoked, browser data
        // cleared, etc.). 401/403 means the push service rejected our
        // VAPID credentials *for this specific subscription* — which
        // happens whenever the subscription was created against a VAPID
        // public key that's since been replaced (e.g. during initial
        // setup, before the production keys were finalized): every send
        // to it will keep failing the same way forever. All four are
        // permanent, unrecoverable-without-resubscribing failures, so
        // clean them up the same way rather than silently retrying (and
        // silently failing) every single day.
        const code = err?.statusCode ?? null;
        if (code === 404 || code === 410 || code === 401 || code === 403) {
          await query("DELETE FROM push_subscriptions WHERE id = $1", [sub.id]);
          removed++;
        } else {
          request.log.warn({ err, statusCode: code, body: err?.body }, "推送发送失败");
          errors.push({
            statusCode: code,
            message: err?.body || err?.message || String(err),
          });
        }
      }
    }

    return reply.send({ ok: true, total: subs.length, sent, removed, errors });
  });
}
