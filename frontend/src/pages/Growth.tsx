import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, ApiError } from "../api/client";
import Loading, { ErrorBanner } from "../components/Loading";
import EmptyState from "../components/EmptyState";
import LineChart, { type LineChartPoint } from "../components/LineChart";

interface GrowthLog {
  id: string;
  type: "growth_weight" | "growth_height";
  occurred_at: string;
  value_number: number | null;
  note: string | null;
  creator_name: string;
}

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

function dateLabel(iso: string) {
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

function emptyForm() {
  return { occurred_at: todayStr(), weight: "", height: "", note: "" };
}

export default function Growth() {
  const [logs, setLogs] = useState<GrowthLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(emptyForm());
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [editing, setEditing] = useState<GrowthLog | null>(null);
  const [editValue, setEditValue] = useState("");
  const [editNote, setEditNote] = useState("");
  const [editDate, setEditDate] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [weightRes, heightRes] = await Promise.all([
        api.get<{ logs: GrowthLog[] }>("/api/logs?type=growth_weight"),
        api.get<{ logs: GrowthLog[] }>("/api/logs?type=growth_height"),
      ]);
      const merged = [...weightRes.logs, ...heightRes.logs].sort((a, b) =>
        a.occurred_at < b.occurred_at ? 1 : -1
      );
      setLogs(merged);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "加载失败，请重试");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  function openCreate() {
    setForm(emptyForm());
    setFormError(null);
    setModalOpen(true);
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    const weight = form.weight.trim();
    const height = form.height.trim();
    if (!weight && !height) {
      setFormError("请至少填写体重或身高其中一项");
      return;
    }
    setSaving(true);
    try {
      const occurredAt = new Date(`${form.occurred_at}T12:00:00`).toISOString();
      const note = form.note.trim() || null;
      if (weight) {
        await api.post("/api/logs", {
          type: "growth_weight",
          occurred_at: occurredAt,
          value_number: Number(weight),
          note,
        });
      }
      if (height) {
        await api.post("/api/logs", {
          type: "growth_height",
          occurred_at: occurredAt,
          value_number: Number(height),
          note,
        });
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "保存失败，请重试");
    } finally {
      setSaving(false);
    }
  }

  function openEdit(log: GrowthLog) {
    setEditing(log);
    setEditValue(log.value_number != null ? String(log.value_number) : "");
    setEditNote(log.note || "");
    setEditDate(log.occurred_at.slice(0, 10));
    setFormError(null);
  }

  async function onSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setFormError(null);
    setSaving(true);
    try {
      await api.put(`/api/logs/${editing.id}`, {
        type: editing.type,
        occurred_at: new Date(`${editDate}T12:00:00`).toISOString(),
        value_number: editValue ? Number(editValue) : null,
        note: editNote.trim() || null,
      });
      setEditing(null);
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
      setEditing(null);
      await load();
    } catch (err) {
      alert(err instanceof ApiError ? err.message : "删除失败");
    }
  }

  const weightPoints: LineChartPoint[] = logs
    .filter((l) => l.type === "growth_weight" && l.value_number != null)
    .map((l) => ({ x: new Date(l.occurred_at).getTime(), y: l.value_number as number, label: dateLabel(l.occurred_at) }));
  const heightPoints: LineChartPoint[] = logs
    .filter((l) => l.type === "growth_height" && l.value_number != null)
    .map((l) => ({ x: new Date(l.occurred_at).getTime(), y: l.value_number as number, label: dateLabel(l.occurred_at) }));

  return (
    <div className="page">
      <Link to="/more" className="link-btn">← 返回</Link>
      <h1 style={{ fontSize: 20, margin: "6px 0 16px" }}>生长曲线</h1>

      {loading && <Loading text="正在加载..." />}
      {error && !loading && <ErrorBanner message={error} />}

      {!loading && !error && (
        <>
          <div className="card">
            <div className="row-between">
              <span style={{ fontSize: 15, fontWeight: 700 }}>⚖️ 体重 (kg)</span>
            </div>
            {weightPoints.length > 0 ? (
              <LineChart points={weightPoints} color="#ff9fb3" unit="kg" />
            ) : (
              <EmptyState emoji="⚖️" title="还没有体重记录" />
            )}
          </div>

          <div className="card">
            <div className="row-between">
              <span style={{ fontSize: 15, fontWeight: 700 }}>📏 身高 (cm)</span>
            </div>
            {heightPoints.length > 0 ? (
              <LineChart points={heightPoints} color="#8fc3ec" unit="cm" />
            ) : (
              <EmptyState emoji="📏" title="还没有身高记录" />
            )}
          </div>

          <div className="section-title">历史记录</div>
          {logs.length === 0 && <EmptyState emoji="📈" title="还没有生长记录" hint="点击右下角的 + 添加一条吧" />}
          {logs.map((log) => (
            <div className="card" key={log.id} onClick={() => openEdit(log)}>
              <div className="row-between">
                <span className={`pill pill-${log.type === "growth_weight" ? "feeding" : "sleep"}`}>
                  {log.type === "growth_weight" ? "体重" : "身高"}
                </span>
                <span className="text-sm">{new Date(log.occurred_at).toLocaleDateString("zh-CN")}</span>
              </div>
              <div style={{ marginTop: 8, fontSize: 15 }}>
                {log.value_number}
                {log.type === "growth_weight" ? " kg" : " cm"}
              </div>
              {log.note && (
                <div className="text-sm" style={{ marginTop: 4 }}>
                  备注：{log.note}
                </div>
              )}
              <div className="text-sm" style={{ marginTop: 10 }}>记录人：{log.creator_name}</div>
            </div>
          ))}
        </>
      )}

      <button className="fab" onClick={openCreate} aria-label="新增记录">
        +
      </button>

      {modalOpen && (
        <div className="modal-overlay" onClick={() => setModalOpen(false)}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <h2>新增生长记录</h2>
            <form onSubmit={onSubmit}>
              {formError && <div className="error-banner">⚠️ {formError}</div>}
              <div className="field">
                <label>日期</label>
                <input type="date" required max={todayStr()} value={form.occurred_at} onChange={(e) => setForm((f) => ({ ...f, occurred_at: e.target.value }))} />
              </div>
              <div className="field">
                <label>体重（kg，可选）</label>
                <input type="number" step="0.01" min="0" value={form.weight} onChange={(e) => setForm((f) => ({ ...f, weight: e.target.value }))} placeholder="例如 5.2" />
              </div>
              <div className="field">
                <label>身高（cm，可选）</label>
                <input type="number" step="0.1" min="0" value={form.height} onChange={(e) => setForm((f) => ({ ...f, height: e.target.value }))} placeholder="例如 58.5" />
              </div>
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

      {editing && (
        <div className="modal-overlay" onClick={() => setEditing(null)}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <h2>编辑{editing.type === "growth_weight" ? "体重" : "身高"}记录</h2>
            <form onSubmit={onSaveEdit}>
              {formError && <div className="error-banner">⚠️ {formError}</div>}
              <div className="field">
                <label>日期</label>
                <input type="date" required max={todayStr()} value={editDate} onChange={(e) => setEditDate(e.target.value)} />
              </div>
              <div className="field">
                <label>{editing.type === "growth_weight" ? "体重（kg）" : "身高（cm）"}</label>
                <input type="number" step="0.01" min="0" value={editValue} onChange={(e) => setEditValue(e.target.value)} />
              </div>
              <div className="field">
                <label>备注（可选）</label>
                <textarea value={editNote} onChange={(e) => setEditNote(e.target.value)} />
              </div>
              <button className="btn btn-primary" type="submit" disabled={saving}>
                {saving ? "保存中..." : "保存"}
              </button>
              <button
                className="btn btn-danger btn-sm"
                type="button"
                style={{ marginTop: 10 }}
                onClick={() => onDelete(editing.id)}
              >
                删除这条记录
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
