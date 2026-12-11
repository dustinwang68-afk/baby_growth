import type { FastifyInstance } from "fastify";
import { nanoid } from "nanoid";
import { query, queryOne, withTransaction } from "../db.js";
import { requireAuth, requireFamily } from "../auth.js";

// Exports/imports everything scoped to the caller's family. Users and
// family membership are intentionally left out of the backup — importing
// a backup never creates or overwrites accounts, only the family's data.
// Media rows carry their Supabase Storage URLs (not the binary files), so
// an imported backup's photos keep pointing at the ORIGINAL family's
// storage objects; that's fine as long as you're restoring into the same
// Supabase project, and harmless (just broken thumbnails) otherwise.

export default async function backupRoutes(app: FastifyInstance) {
  app.get("/api/backup/export", { preHandler: [requireAuth, requireFamily] }, async (request, reply) => {
    const familyId = request.familyId;
    const family = await queryOne("SELECT id, name, invite_code, created_at FROM families WHERE id = $1", [familyId]);
    const baby = await queryOne("SELECT * FROM babies WHERE family_id = $1", [familyId]);
    const daily_logs = await query("SELECT * FROM daily_logs WHERE family_id = $1", [familyId]);
    const diaries = await query("SELECT * FROM diaries WHERE family_id = $1", [familyId]);
    const diary_media = await query(
      "SELECT dm.* FROM diary_media dm JOIN diaries d ON d.id = dm.diary_id WHERE d.family_id = $1",
      [familyId]
    );
    const comments = await query("SELECT * FROM comments WHERE family_id = $1", [familyId]);
    const media = await query("SELECT * FROM media WHERE family_id = $1", [familyId]);
    const milestones = await query("SELECT * FROM milestones WHERE family_id = $1", [familyId]);

    const payload = {
      format: "baby-growth-backup",
      version: 3,
      exported_at: new Date().toISOString(),
      family,
      baby,
      daily_logs,
      diaries,
      diary_media,
      comments,
      media,
      milestones,
    };

    reply.header("Content-Disposition", `attachment; filename="baby-backup-${Date.now()}.json"`);
    return reply.send(payload);
  });

  app.post<{ Body: any }>(
    "/api/backup/import",
    { preHandler: [requireAuth, requireFamily] },
    async (request, reply) => {
      // Annotated `any` explicitly: TypeScript's control-flow narrowing of
      // `unknown` through the truthy/format checks below would otherwise
      // collapse this to `{}`, breaking every `body.xxx` access that follows.
      const body: any = request.body;
      if (!body || body.format !== "baby-growth-backup") {
        return reply.code(400).send({ error: "invalid_backup", message: "备份文件格式不正确" });
      }
      const familyId = request.familyId;

      const idRemap = new Map<string, string>();
      const remap = (oldId: string | null | undefined) => {
        if (!oldId) return oldId;
        if (!idRemap.has(oldId)) idRemap.set(oldId, nanoid());
        return idRemap.get(oldId)!;
      };

      const imported = await withTransaction(async (run) => {
        // Baby info: overwrite the family's single baby record.
        if (body.baby) {
          const existingBabyRows = await run<{ id: string }>("SELECT id FROM babies WHERE family_id = $1", [familyId]);
          const existingBaby = existingBabyRows[0];
          if (existingBaby) {
            await run("UPDATE babies SET name = $1, birthday = $2, gender = $3 WHERE id = $4", [
              body.baby.name || "",
              body.baby.birthday || null,
              body.baby.gender || "unknown",
              existingBaby.id,
            ]);
            idRemap.set(body.baby.id, existingBaby.id);
          }
        }
        const babyRows = await run<{ id: string }>("SELECT id FROM babies WHERE family_id = $1", [familyId]);
        const babyRow = babyRows[0];

        // Media rows are metadata pointers (URLs), not the binary files
        // themselves; re-insert them with fresh ids so comments/diary_media
        // below can still reference them.
        for (const m of body.media || []) {
          const newId = remap(m.id);
          await run(
            `INSERT INTO media (id, family_id, url, thumb_url, storage_path, mime_type, created_by, created_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT (id) DO NOTHING`,
            [newId, familyId, m.url, m.thumb_url, m.storage_path, m.mime_type, request.authUser.id, m.created_at]
          );
        }

        for (const log of body.daily_logs || []) {
          await run(
            `INSERT INTO daily_logs
              (id, family_id, baby_id, type, occurred_at, ended_at, value_number, value_text, note, created_by, created_at, updated_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
            [
              remap(log.id),
              familyId,
              babyRow.id,
              log.type,
              log.occurred_at,
              log.ended_at,
              log.value_number,
              log.value_text,
              log.note,
              request.authUser.id,
              log.created_at,
              log.updated_at,
            ]
          );
        }

        for (const diary of body.diaries || []) {
          const newId = remap(diary.id);
          await run(
            `INSERT INTO diaries (id, family_id, baby_id, content, occurred_at, created_by, created_at, updated_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
            [newId, familyId, babyRow.id, diary.content, diary.occurred_at, request.authUser.id, diary.created_at, diary.updated_at]
          );
        }

        for (const dm of body.diary_media || []) {
          const newDiaryId = idRemap.get(dm.diary_id);
          const newMediaId = idRemap.get(dm.media_id);
          if (newDiaryId && newMediaId) {
            await run("INSERT INTO diary_media (diary_id, media_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", [
              newDiaryId,
              newMediaId,
            ]);
          }
        }

        for (const c of body.comments || []) {
          const newDiaryId = idRemap.get(c.diary_id);
          if (!newDiaryId) continue;
          await run(
            `INSERT INTO comments (id, family_id, diary_id, content, created_by, created_at, updated_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7)`,
            [remap(c.id), familyId, newDiaryId, c.content, request.authUser.id, c.created_at, c.updated_at]
          );
        }

        for (const ms of body.milestones || []) {
          // The milestone's cover photo, if any, was already re-inserted
          // in the media loop above under a fresh id; fall back to no
          // cover rather than failing the import if that media row was
          // missing from the backup for some reason.
          const newMediaId = ms.media_id ? idRemap.get(ms.media_id) || null : null;
          await run(
            `INSERT INTO milestones (id, family_id, baby_id, title, note, occurred_at, media_id, created_by, created_at, updated_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
            [
              remap(ms.id),
              familyId,
              babyRow.id,
              ms.title,
              ms.note,
              ms.occurred_at,
              newMediaId,
              request.authUser.id,
              ms.created_at,
              ms.updated_at,
            ]
          );
        }

        return {
          daily_logs: (body.daily_logs || []).length,
          diaries: (body.diaries || []).length,
          comments: (body.comments || []).length,
          milestones: (body.milestones || []).length,
        };
      });

      return reply.send({ ok: true, imported });
    }
  );
}
