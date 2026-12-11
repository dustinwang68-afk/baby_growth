import type { FastifyInstance } from "fastify";
import { query } from "../db.js";
import { requireAuth, requireFamily } from "../auth.js";

const LOG_TYPE_LABEL: Record<string, string> = {
  feeding: "喂养",
  sleep: "睡眠",
  diaper: "换尿布",
  vaccine: "疫苗",
  medical: "体温/用药",
  other: "其他",
  growth_weight: "体重记录",
  growth_height: "身高记录",
};

interface TimelineQuery {
  month?: string; // YYYY-MM, defaults to current month
}

export default async function timelineRoutes(app: FastifyInstance) {
  app.get<{ Querystring: TimelineQuery }>(
    "/api/timeline",
    { preHandler: [requireAuth, requireFamily] },
    async (request, reply) => {
      const month = request.query?.month || new Date().toISOString().slice(0, 7);
      if (!/^\d{4}-\d{2}$/.test(month)) {
        return reply.code(400).send({ error: "invalid_month", message: "月份格式应为 YYYY-MM" });
      }

      const logs = await query<any>(
        `SELECT dl.id, dl.type, dl.occurred_at, dl.ended_at, dl.value_number, dl.value_text, dl.note,
                dl.created_by, u.display_name as creator_name
         FROM daily_logs dl JOIN users u ON u.id = dl.created_by
         WHERE dl.family_id = $1 AND to_char(dl.occurred_at, 'YYYY-MM') = $2
         ORDER BY dl.occurred_at DESC`,
        [request.familyId, month]
      );

      const diaries = await query<any>(
        `SELECT d.id, d.content, d.occurred_at, d.created_by, u.display_name as creator_name
         FROM diaries d JOIN users u ON u.id = d.created_by
         WHERE d.family_id = $1 AND to_char(d.occurred_at, 'YYYY-MM') = $2
         ORDER BY d.occurred_at DESC`,
        [request.familyId, month]
      );

      const diaryIds = diaries.map((d) => d.id);
      const mediaByDiary = new Map<string, any[]>();
      if (diaryIds.length) {
        const rows = await query<any>(
          `SELECT dm.diary_id, m.id, m.url, m.thumb_url FROM diary_media dm
           JOIN media m ON m.id = dm.media_id WHERE dm.diary_id = ANY($1::text[])`,
          [diaryIds]
        );
        for (const r of rows) {
          const list = mediaByDiary.get(r.diary_id) || [];
          list.push({ id: r.id, url: r.url, thumb_url: r.thumb_url });
          mediaByDiary.set(r.diary_id, list);
        }
      }

      type Item = {
        kind: "log" | "diary";
        id: string;
        occurred_at: string;
        creator_name: string;
        title: string;
        detail?: string;
        note?: string | null;
        media?: any[];
        raw: any;
      };

      const toIso = (d: any) => (d instanceof Date ? d.toISOString() : d);

      const items: Item[] = [];
      for (const l of logs) {
        const occurredIso = toIso(l.occurred_at);
        const endedIso = l.ended_at ? toIso(l.ended_at) : null;
        let detail = "";
        if (l.type === "feeding") {
          detail = l.value_number ? `${l.value_number} ml` : endedIso ? "母乳喂养" : "";
        } else if (l.type === "sleep") {
          detail = endedIso ? `${occurredIso.slice(11, 16)} - ${endedIso.slice(11, 16)}` : "入睡";
        } else if (l.type === "medical") {
          detail = l.value_number ? `${l.value_number}°C` : l.value_text || "";
        } else if (l.type === "growth_weight") {
          detail = l.value_number ? `${l.value_number} kg` : "";
        } else if (l.type === "growth_height") {
          detail = l.value_number ? `${l.value_number} cm` : "";
        } else {
          detail = l.value_text || "";
        }
        items.push({
          kind: "log",
          id: l.id,
          occurred_at: occurredIso,
          creator_name: l.creator_name,
          title: LOG_TYPE_LABEL[l.type] || l.type,
          detail,
          note: l.note,
          raw: l,
        });
      }
      for (const d of diaries) {
        items.push({
          kind: "diary",
          id: d.id,
          occurred_at: toIso(d.occurred_at),
          creator_name: d.creator_name,
          title: "家人日记",
          detail: d.content,
          media: mediaByDiary.get(d.id) || [],
          raw: d,
        });
      }

      items.sort((a, b) => (a.occurred_at < b.occurred_at ? 1 : -1));

      const dayMap = new Map<string, Item[]>();
      for (const item of items) {
        const day = item.occurred_at.slice(0, 10);
        const list = dayMap.get(day) || [];
        list.push(item);
        dayMap.set(day, list);
      }
      const days = Array.from(dayMap.entries())
        .sort((a, b) => (a[0] < b[0] ? 1 : -1))
        .map(([date, items]) => ({ date, items }));

      return reply.send({ month, days });
    }
  );
}
