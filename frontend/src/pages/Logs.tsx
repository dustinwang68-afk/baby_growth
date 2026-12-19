import { useCallback, useEffect, useState } from "react";
import { api, ApiError } from "../api/client";
import { todayStr } from "../utils/date";
import Loading, { ErrorBanner } from "../components/Loading";
import EmptyState from "../components/EmptyState";

type LogType = "feeding" | "sleep" | "diaper" | "vaccine" | "medical" | "other";

interface LogEntry {
  id: string;
  type: LogType;
  occurred_at: string;
  ended_at: string | null;
  value_number: number | null;
  value_text: string | null;
  note: string | null;
  creator_name: string;
}

const TYPE_LABEL: Record<LogType, string> = {
  feeding: "喂养",
  sleep: "睡眠",
  diaper: "换尿布",
  vaccine: "疫苗",
  medical: "体温/用药",
  other: "其他",
};
const TYPE_ORDER: LogType[] = ["feeding", "sleep", "diaper", "vaccine", "medical", "other"];

function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}


function emptyForm(type: LogType) {
  const now = toLocalInput(new Date().toISOString());
  return {
    type,
    occurred_at: now,
    ended_at: "",
    value_number: "",
    value_text: "",
    note: "",
    feedMethod: "bottle" as "bottle" | "breast" | "solid",
  };
}

// Mirrors the detail-formatting rule in backend/src/routes/timeline.ts:
// value_text === "奶瓶" is bottle, an end time means breastfeeding
// (duration = ended_at - occurred_at), anything else is 辅食/solid food.
function feedMethodOf(log: LogEntry): "bottle" | "breast" | "solid" {
  if (log.value_text === "奶瓶") return "bottle";
  if (log.ended_at) return "breast";
  return "solid";
}

export default function Logs() {
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filterType, setFilterType] = useState<LogType | "all">("all");
  const [filterDate, setFilterDate] = useState<string>(todayStr());
  const [showAllDates, setShowAllDates] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm("feeding"));
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (!showAllDates) params.set("date", filterDate);
      if (filterType !== "all") params.set("type", filterType);
      const res = await api.get<{ logs: LogEntry[] }>(`/api/logs?${params.toString()}`);
      setLogs(res.logs);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "加载失败，请重试");
    } finally {
      setLoading(false);
    }
  }, [filterDate, filterType, showAllDates]);

  useEffect(() => {
    load();
  }, [load]);

  function openCreate(type: LogType = "feeding") {
    setEditingId(null);
    setForm(emptyForm(type));
    setFormError(null);
    setModalOpen(true);
  }

  function openEdit(log: LogEntry) {
    setEditingId(log.id);
    setForm({
      type: log.type,
      occurred_at: toLocalInput(log.occurred_at),
      ended_at: toLocalInput(log.ended_at),
      value_number: log.value_number?.toString() || "",
      value_text: log.value_text || "",
      note: log.note || "",
      feedMethod: log.type === "feeding" ? feedMethodOf(log) : "bottle",
    });
    setFormError(null);
    setModalOpen(true);
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    try {
      // Always send every field explicitly (null when not applicable to the
      // chosen type) so editing an existing log and switching its type
      // clears out stale values from the previous type instead of leaving
      // them in the database.
      const body: any = {
        type: form.type,
        occurred_at: new Date(form.occurred_at).toISOString(),
        note: form.note.trim() || null,
        ended_at: null,
        value_number: null,
        value_text: null,
      };
      if (form.type === "feeding") {
        if (form.feedMethod === "bottle") {
          body.value_number = form.value_number ? Number(form.value_number) : null;
          body.value_text = "奶瓶";
        } else if (form.feedMethod === "breast") {
          body.ended_at = form.ended_at ? new Date(form.ended_at).toISOString() : null;
          body.value_text = "母乳";
        } else {
          body.value_text = form.value_text.trim() || "辅食";
        }
      } else if (form.type === "sleep") {
        body.ended_at = form.ended_at ? new Date(form.ended_at).toISOString() : null;
      } else if (form.type === "medical") {
        body.value_number = form.value_number ? Number(form.value_number) : null;
        body.value_text = form.value_text.trim() || null;
      } else {
        body.value_text = form.value_text.trim() || null;
      }

      if (editingId) {
        await api.put(`/api/logs/${editingId}`, body);
      } else {
        await api.post("/api/logs", body);
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "保存失败，请重试");
    } finally {
      setSaving(false);
    }
  }

  async function onDelete(id: string) {
    if (!confirm("确定要删除这条记录吗？")) return;
    try {
      await api.delete(`/api/logs/${id}`);
      await load();
    } catch (err) {
      alert(err instanceof ApiError ? err.message : "删除失败");
    }
  }

  function summary(log: LogEntry): string {
    if (log.type === "feeding") {
      if (log.value_text === "母乳" || log.ended_at) {
        if (log.ended_at) {
          const mins = Math.round((new Date(log.ended_at).getTime() - new Date(log.occurred_at).getTime()) / 60000);
          return `母乳喂养 约 ${mins} 分钟`;
        }
        return "母乳喂养";
      }
      if (log.value_text === "奶瓶" || log.value_text == null) {
        return log.value_number ? `奶瓶 ${log.value_number} ml` : "奶瓶喂养";
      }
      return log.value_text === "辅食" ? "辅食" : `辅食：${log.value_text}`;
    }
    if (log.type === "sleep") {
      if (log.ended_at) {
        const mins = Math.round((new Date(log.ended_at).getTime() - new Date(log.occurred_at).getTime()) / 60000);
        const h = Math.floor(mins / 60);
        const m = mins % 60;
        return `睡了 ${h > 0 ? `${h}小时` : ""}${m}分钟`;
      }
      return "入睡";
    }
    if (log.type === "diaper") return log.value_text || "换尿布";
    if (log.type === "vaccine") return log.value_text || "疫苗接种";
    if (log.type === "medical") {
      const parts = [];
      if (log.value_number) parts.push(`${log.value_number}°C`);
      if (log.value_text) parts.push(log.value_text);
      return parts.join(" · ") || "体温/用药";
    }
    return log.value_text || "其他记录";
  }

  return (
    <div className="page">
      <h1 style={{ fontSize: 20, margin: "6px 0 16px" }}>育儿日常记录</h1>

      <div className="chip-row">
        <div className={`chip${filterType === "all" ? " active" : ""}`} onClick={() => setFilterType("all")}>
          全部类型
        </div>
        {TYPE_ORDER.map((t) => (
          <div key={t} className={`chip${filterType === t ? " active" : ""}`} onClick={() => setFilterType(t)}>
            {TYPE_LABEL[t]}
          </div>
        ))}
      </div>

      <div className="row-between" style={{ marginBottom: 14 }}>
        {showAllDates ? (
          <span className="text-sm">显示全部日期</span>
        ) : (
          <input
            type="date"
            value={filterDate}
            max={todayStr()}
            onChange={(e) => setFilterDate(e.target.value)}
            style={{ border: "1.5px solid #f1e3dd", borderRadius: 12, padding: "8px 10px" }}
          />
        )}
        <button className="link-btn" onClick={() => setShowAllDates((v) => !v)}>
          {showAllDates ? "按日期筛选" : "查看全部日期"}
        </button>
      </div>

      {loading && <Loading text="正在加载记录..." />}
      {error && !loading && <ErrorBanner message={error} />}
      {!loading && !error && logs.length === 0 && (
        <EmptyState emoji="📝" title="还没有符合条件的记录" hint="点击右下角的 + 添加一条吧" />
      )}

      {!loading &&
        logs.map((log) => (
          <div className="card" key={log.id} onClick={() => openEdit(log)}>
            <div className="row-between">
              <span className={`pill pill-${log.type}`}>{TYPE_LABEL[log.type]}</span>
              <span className="text-sm">{new Date(log.occurred_at).toLocaleString("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })}</span>
            </div>
            <div style={{ marginTop: 8, fontSize: 15 }}>{summary(log)}</div>
            {log.note && <div className="text-sm" style={{ marginTop: 4 }}>备注：{log.note}</div>}
            <div className="row-between" style={{ marginTop: 10 }}>
              <span className="text-sm">记录人：{log.creator_name}</span>
              <button
                className="btn btn-danger btn-sm"
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete(log.id);
                }}
              >
                删除
              </button>
            </div>
          </div>
        ))}

      <button className="fab" onClick={() => openCreate()} aria-label="新增记录">
        +
      </button>

      {modalOpen && (
        <div className="modal-overlay" onClick={() => setModalOpen(false)}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <h2>{editingId ? "编辑记录" : "新增记录"}</h2>
            <form onSubmit={onSubmit}>
              {formError && <div className="error-banner">⚠️ {formError}</div>}
              <div className="field">
                <label>类型</label>
                <select value={form.type} onChange={(e) => setForm((f) => ({ ...f, type: e.target.value as LogType }))}>
                  {TYPE_ORDER.map((t) => (
                    <option key={t} value={t}>
                      {TYPE_LABEL[t]}
                    </option>
                  ))}
                </select>
              </div>

              {form.type === "feeding" && (
                <div className="field">
                  <label>喂养方式</label>
                  <select
                    value={form.feedMethod}
                    onChange={(e) => setForm((f) => ({ ...f, feedMethod: e.target.value as "bottle" | "breast" | "solid" }))}
                  >
                    <option value="bottle">奶瓶（填奶量）</option>
                    <option value="breast">母乳（填时长）</option>
                    <option value="solid">辅食（填食物）</option>
                  </select>
                </div>
              )}

              <div className="field">
                <label>{form.type === "sleep" ? "入睡时间" : "时间"}</label>
                <input type="datetime-local" required value={form.occurred_at} onChange={(e) => setForm((f) => ({ ...f, occurred_at: e.target.value }))} />
              </div>

              {(form.type === "sleep" || (form.type === "feeding" && form.feedMethod === "breast")) && (
                <div className="field">
                  <label>{form.type === "sleep" ? "醒来时间（可选）" : "结束时间（可选）"}</label>
                  <input type="datetime-local" value={form.ended_at} onChange={(e) => setForm((f) => ({ ...f, ended_at: e.target.value }))} />
                </div>
              )}

              {form.type === "feeding" && form.feedMethod === "bottle" && (
                <div className="field">
                  <label>奶量（ml）</label>
                  <input type="number" min="0" value={form.value_number} onChange={(e) => setForm((f) => ({ ...f, value_number: e.target.value }))} placeholder="例如 120" />
                </div>
              )}

              {form.type === "feeding" && form.feedMethod === "solid" && (
                <div className="field">
                  <label>食物（可选）</label>
                  <input value={form.value_text} onChange={(e) => setForm((f) => ({ ...f, value_text: e.target.value }))} placeholder="例如 米糊、香蕉泥" />
                </div>
              )}

              {form.type === "diaper" && (
                <div className="field">
                  <label>类型</label>
                  <select value={form.value_text} onChange={(e) => setForm((f) => ({ ...f, value_text: e.target.value }))}>
                    <option value="">请选择</option>
                    <option value="尿">尿</option>
                    <option value="便">便</option>
                    <option value="混合">混合</option>
                  </select>
                </div>
              )}

              {form.type === "vaccine" && (
                <div className="field">
                  <label>疫苗名称</label>
                  <input value={form.value_text} onChange={(e) => setForm((f) => ({ ...f, value_text: e.target.value }))} placeholder="例如 乙肝疫苗第2剂" />
                </div>
              )}

              {form.type === "medical" && (
                <>
                  <div className="field">
                    <label>体温（°C，可选）</label>
                    <input type="number" step="0.1" value={form.value_number} onChange={(e) => setForm((f) => ({ ...f, value_number: e.target.value }))} placeholder="例如 37.2" />
                  </div>
                  <div className="field">
                    <label>用药（可选）</label>
                    <input value={form.value_text} onChange={(e) => setForm((f) => ({ ...f, value_text: e.target.value }))} placeholder="药品名称及剂量" />
                  </div>
                </>
              )}

              {form.type === "other" && (
                <div className="field">
                  <label>内容</label>
                  <input value={form.value_text} onChange={(e) => setForm((f) => ({ ...f, value_text: e.target.value }))} placeholder="记录点什么" />
                </div>
              )}

              <div className="field">
                <label>备注（可选）</label>
                <textarea value={form.note} onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))} />
              </div>

              <button className="btn btn-primary" type="submit" disabled={saving}>
                {saving ? "保存中..." : "保存"}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
