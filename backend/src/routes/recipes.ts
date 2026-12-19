import type { FastifyInstance } from "fastify";
import { nanoid } from "nanoid";
import { query, queryOne } from "../db.js";
import { requireAuth, requireFamily } from "../auth.js";
import { localDateStr } from "../time.js";
import { defaultRecipeFor } from "../recipeDefaults.js";

interface BabyRow {
  id: string;
  birthday: string | null;
}

async function getBaby(familyId: string): Promise<BabyRow | undefined> {
  return queryOne<BabyRow>("SELECT id, birthday FROM babies WHERE family_id = $1 LIMIT 1", [familyId]);
}

async function isParent(familyId: string, userId: string): Promise<boolean> {
  const row = await queryOne<{ is_parent: boolean }>(
    "SELECT is_parent FROM family_members WHERE family_id = $1 AND user_id = $2",
    [familyId, userId]
  );
  return !!row?.is_parent;
}

/** Today's override (if a parent has set one) or the age-based default. */
async function resolveToday(familyId: string, baby: BabyRow | undefined, today: string) {
  const override = await queryOne<{ recipe_text: string }>(
    "SELECT recipe_text FROM recipe_plans WHERE family_id = $1 AND plan_date = $2",
    [familyId, today]
  );
  const def = defaultRecipeFor(baby?.birthday ?? null, today);
  return {
    recipe: override?.recipe_text ?? def.recipe,
    isCustom: !!override,
    ageMonths: def.ageMonths,
    ageLabel: def.ageLabel,
  };
}

export default async function recipeRoutes(app: FastifyInstance) {
  app.get("/api/recipes/today", { preHandler: [requireAuth, requireFamily] }, async (request, reply) => {
    const today = localDateStr(new Date());
    const baby = await getBaby(request.familyId);
    const resolved = await resolveToday(request.familyId, baby, today);
    return reply.send({
      date: today,
      age_months: resolved.ageMonths,
      age_label: resolved.ageLabel,
      recipe: resolved.recipe,
      is_custom: resolved.isCustom,
      is_parent: await isParent(request.familyId, request.authUser.id),
    });
  });

  app.put<{ Body: { recipe_text?: string } }>(
    "/api/recipes/today",
    { preHandler: [requireAuth, requireFamily] },
    async (request, reply) => {
      if (!(await isParent(request.familyId, request.authUser.id))) {
        return reply.code(403).send({ error: "forbidden", message: "只有家长可以修改今日推荐" });
      }
      const text = (request.body?.recipe_text || "").trim();
      if (!text) {
        return reply.code(400).send({ error: "invalid_input", message: "请填写推荐内容" });
      }
      const today = localDateStr(new Date());
      const existing = await queryOne<{ id: string }>(
        "SELECT id FROM recipe_plans WHERE family_id = $1 AND plan_date = $2",
        [request.familyId, today]
      );
      if (existing) {
        await query("UPDATE recipe_plans SET recipe_text = $1, updated_by = $2, updated_at = now() WHERE id = $3", [
          text,
          request.authUser.id,
          existing.id,
        ]);
      } else {
        await query(
          "INSERT INTO recipe_plans (id, family_id, plan_date, recipe_text, updated_by) VALUES ($1, $2, $3, $4, $5)",
          [nanoid(), request.familyId, today, text, request.authUser.id]
        );
      }
      return reply.send({ ok: true });
    }
  );

  // Resets today's custom override back to the computed age-based default.
  app.delete("/api/recipes/today", { preHandler: [requireAuth, requireFamily] }, async (request, reply) => {
    if (!(await isParent(request.familyId, request.authUser.id))) {
      return reply.code(403).send({ error: "forbidden", message: "只有家长可以修改今日推荐" });
    }
    const today = localDateStr(new Date());
    await query("DELETE FROM recipe_plans WHERE family_id = $1 AND plan_date = $2", [request.familyId, today]);
    return reply.send({ ok: true });
  });

  // "今天宝宝吃了推荐的辅食" — any family member can confirm (not just
  // parents): it just logs a 辅食 feeding entry using today's current
  // recommendation text, same as typing it into 记录 by hand.
  app.post("/api/recipes/today/confirm", { preHandler: [requireAuth, requireFamily] }, async (request, reply) => {
    const baby = await getBaby(request.familyId);
    if (!baby) return reply.code(409).send({ error: "no_baby", message: "请先在设置页填写宝宝信息" });
    const today = localDateStr(new Date());
    const resolved = await resolveToday(request.familyId, baby, today);
    const id = nanoid();
    await query(
      `INSERT INTO daily_logs (id, family_id, baby_id, type, occurred_at, value_text, created_by)
       VALUES ($1, $2, $3, 'feeding', now(), $4, $5)`,
      [id, request.familyId, baby.id, resolved.recipe, request.authUser.id]
    );
    return reply.send({ ok: true, recipe: resolved.recipe });
  });
}
