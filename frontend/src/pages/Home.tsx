import { useEffect, useState, useCallback } from "react";
import { api, ApiError } from "../api/client";
import { localTimeStr } from "../utils/date";
import Loading, { ErrorBanner } from "../components/Loading";
import EmptyState from "../components/EmptyState";

interface Baby {
  id: string;
  name: string;
  birthday: string | null;
  gender: string;
}

interface TimelineItem {
  kind: "log" | "diary";
  id: string;
  occurred_at: string;
  creator_name: string;
  title: string;
  detail?: string;
  note?: string | null;
  media?: { id: string; thumb_url: string }[];
}

interface DayGroup {
  date: string;
  items: TimelineItem[];
}

function pillClass(item: TimelineItem) {
  if (item.kind === "diary") return "pill pill-diary";
  const map: Record<string, string> = {
    喂养: "pill-feeding",
    睡眠: "pill-sleep",
    换尿布: "pill-diaper",
    疫苗: "pill-vaccine",
    "体温/用药": "pill-medical",
    其他: "pill-other",
  };
  return `pill ${map[item.title] || "pill-other"}`;
}

function daysOld(birthday: string | null): number | null {
  if (!birthday) return null;
  const b = new Date(birthday + "T00:00:00");
  if (Number.isNaN(b.getTime())) return null;
  const now = new Date();
  const ms = now.setHours(0, 0, 0, 0) - b.setHours(0, 0, 0, 0);
  return Math.floor(ms / 86400000) + 1;
}

function formatDayLabel(date: string) {
  const d = new Date(date + "T00:00:00");
  const weekday = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"][d.getDay()];
  return `${date.slice(5).replace("-", "月")}日 ${weekday}`;
}

function currentMonth() {
  return new Date().toISOString().slice(0, 7);
}

function shiftMonth(month: string, delta: number) {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export default function Home() {
  const [baby, setBaby] = useState<Baby | null>(null);
  const [month, setMonth] = useState(currentMonth());
  const [days, setDays] = useState<DayGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (m: string) => {
    setLoading(true);
    setError(null);
    try {
      const [babyRes, timelineRes] = await Promise.all([
        api.get<{ baby: Baby }>("/api/baby"),
        api.get<{ month: string; days: DayGroup[] }>(`/api/timeline?month=${m}`),
      ]);
      setBaby(babyRes.baby);
      setDays(timelineRes.days);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "加载失败，请下拉刷新重试");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(month);
  }, [month, load]);

  const age = baby ? daysOld(baby.birthday) : null;

  return (
    <div>
      <div className="top-header">
        <div className="row-between">
          <div>
            <h1>{baby?.name || "我的宝宝"}</h1>
            <div className="sub">{age !== null ? `出生第 ${age} 天` : "还未设置生日，去设置页填写吧"}</div>
          </div>
          <div style={{ fontSize: 36 }}>{baby?.gender === "female" ? "👧" : baby?.gender === "male" ? "👦" : "👶"}</div>
        </div>
      </div>

      <div className="page" style={{ paddingTop: 16 }}>
        <div className="row-between" style={{ marginBottom: 12 }}>
          <button className="btn btn-ghost btn-sm" onClick={() => setMonth((m) => shiftMonth(m, -1))}>
            ← 上月
          </button>
          <div style={{ fontWeight: 700 }}>{month}</div>
          <button className="btn btn-ghost btn-sm" onClick={() => setMonth((m) => shiftMonth(m, 1))} disabled={month >= currentMonth()}>
            下月 →
          </button>
        </div>

        {loading && <Loading text="正在加载时间轴..." />}
        {error && !loading && <ErrorBanner message={error} />}

        {!loading && !error && days.length === 0 && (
          <EmptyState emoji="🌤️" title="这个月还没有记录" hint="点击下方「记录」标签，添加第一条喂养或睡眠记录吧" />
        )}

        {!loading &&
          days.map((day) => (
            <div className="day-group" key={day.date}>
              <div className="day-label">{formatDayLabel(day.date)}</div>
              {day.items.map((item) => (
                <div className="timeline-item" key={`${item.kind}-${item.id}`}>
                  <div className="time">{localTimeStr(item.occurred_at)}</div>
                  <div className="content">
                    <div className="row-between">
                      <span className={pillClass(item)}>{item.title}</span>
                      <span className="text-sm">{item.creator_name}</span>
                    </div>
                    {item.detail && <div style={{ marginTop: 6, fontSize: 14 }}>{item.detail}</div>}
                    {item.note && <div className="text-sm" style={{ marginTop: 4 }}>备注：{item.note}</div>}
                    {item.media && item.media.length > 0 && (
                      <div className="diary-media-grid">
                        {item.media.slice(0, 6).map((m) => (
                          <img key={m.id} src={m.thumb_url} alt="" />
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ))}
      </div>
    </div>
  );
}
