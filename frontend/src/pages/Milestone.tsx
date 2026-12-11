import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api, ApiError } from "../api/client";
import Loading, { ErrorBanner } from "../components/Loading";
import EmptyState from "../components/EmptyState";

interface MediaRef {
  id: string;
  url: string;
  thumb_url: string;
}
interface MilestoneEntry {
  id: string;
  title: string;
  note: string | null;
  occurred_at: string;
  creator_name: string;
  media: MediaRef | null;
}

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

function emptyForm() {
  return { title: "", occurred_at: todayStr(), note: "" };
}

export default function Milestone() {
  const [milestones, setMilestones] = useState<MilestoneEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm());
  const [pendingMedia, setPendingMedia] = useState<MediaRef | null>(null);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<{ milestones: MilestoneEntry[] }>("/api/milestones");
      setMilestones(res.milestones);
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
    setEditingId(null);
    setForm(emptyForm());
    setPendingMedia(null);
    setFormError(null);
    setModalOpen(true);
  }

  function openEdit(m: MilestoneEntry) {
    setEditingId(m.id);
    setForm({ title: m.title, occurred_at: m.occurred_at.slice(0, 10), note: m.note || "" });
    setPendingMedia(m.media);
    setFormError(null);
    setModalOpen(true);
  }

  async function onPickFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploading(true);
    setFormError(null);
    try {
      const res = await api.upload<{ media: MediaRef }>("/api/media/upload", file);
      setPendingMedia(res.media);
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "图片上传失败");
    } finally {
      setUploading(false);
    }
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (!form.title.trim()) {
      setFormError("请填写里程碑标题");
      return;
    }
    setSaving(true);
    try {
      const body = {
        title: form.title.trim(),
        occurred_at: new Date(`${form.occurred_at}T12:00:00`).toISOString(),
        note: form.note.trim() || null,
        media_id: pendingMedia?.id ?? null,
      };
      if (editingId) {
        await api.put(`/api/milestones/${editingId}`, body);
      } else {
        await api.post("/api/milestones", body);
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
    if (!confirm("确定要删除这个里程碑吗？")) return;
    try {
      await api.delete(`/api/milestones/${id}`);
      await load();
    } catch (err) {
      alert(err instanceof ApiError ? err.message : "删除失败");
    }
  }

  return (
    <div className="page">
      <Link to="/more" className="link-btn">← 返回</Link>
      <h1 style={{ fontSize: 20, margin: "6px 0 16px" }}>里程碑</h1>

      {loading && <Loading text="正在加载..." />}
      {error && !loading && <ErrorBanner message={error} />}
      {!loading && !error && milestones.length === 0 && (
        <EmptyState emoji="🏆" title="还没有记录里程碑" hint="点击右下角的 + 记录第一个“第一次”吧" />
      )}

      {!loading &&
        milestones.map((m) => (
          <div className="card" key={m.id} onClick={() => openEdit(m)}>
            {m.media && (
              <img
                src={m.media.thumb_url}
                alt=""
                style={{ width: "100%", aspectRatio: "16/10", objectFit: "cover", borderRadius: "var(--radius-md)", marginBottom: 10 }}
              />
            )}
            <div className="row-between">
              <span style={{ fontSize: 16, fontWeight: 700 }}>🏆 {m.title}</span>
              <span className="text-sm">{new Date(m.occurred_at).toLocaleDateString("zh-CN")}</span>
            </div>
            {m.note && <div className="text-sm" style={{ marginTop: 6 }}>{m.note}</div>}
            <div className="row-between" style={{ marginTop: 10 }}>
              <span className="text-sm">记录人：{m.creator_name}</span>
              <button
                className="btn btn-danger btn-sm"
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete(m.id);
                }}
              >
                删除
              </button>
            </div>
          </div>
        ))}

      <button className="fab" onClick={openCreate} aria-label="新增里程碑">
        +
      </button>

      {modalOpen && (
        <div className="modal-overlay" onClick={() => setModalOpen(false)}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <h2>{editingId ? "编辑里程碑" : "新增里程碑"}</h2>
            <form onSubmit={onSubmit}>
              {formError && <div className="error-banner">⚠️ {formError}</div>}

              <div className="field">
                <label>标题</label>
                <input value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} placeholder="例如 第一次微笑 / 第一次翻身 / 第一次叫妈妈" />
              </div>

              <div className="field">
                <label>日期</label>
                <input type="date" required max={todayStr()} value={form.occurred_at} onChange={(e) => setForm((f) => ({ ...f, occurred_at: e.target.value }))} />
              </div>

              <div className="field">
                <label>照片（可选）</label>
                {pendingMedia ? (
                  <div style={{ position: "relative", width: 120 }}>
                    <img src={pendingMedia.thumb_url} alt="" style={{ width: 120, height: 120, objectFit: "cover", borderRadius: "var(--radius-md)" }} />
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      style={{ marginTop: 6 }}
                      onClick={() => setPendingMedia(null)}
                    >
                      移除照片
                    </button>
                  </div>
                ) : (
                  <button type="button" className="btn btn-ghost" disabled={uploading} onClick={() => fileInputRef.current?.click()}>
                    {uploading ? "上传中..." : "📷 选择照片"}
                  </button>
                )}
                <input ref={fileInputRef} type="file" accept="image/*" hidden onChange={onPickFile} />
              </div>

              <div className="field">
                <label>备注（可选）</label>
                <textarea value={form.note} onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))} />
              </div>

              <button className="btn btn-primary" type="submit" disabled={saving || uploading}>
                {saving ? "保存中..." : "保存"}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
