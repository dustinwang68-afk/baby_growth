import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api, ApiError } from "../api/client";
import Loading, { ErrorBanner } from "../components/Loading";
import EmptyState from "../components/EmptyState";

interface MediaItem {
  id: string;
  url: string;
  thumb_url: string;
}
interface DiaryEntry {
  id: string;
  content: string;
  occurred_at: string;
  creator_name: string;
  media: MediaItem[];
  comment_count: number;
}
interface Comment {
  id: string;
  content: string;
  creator_name: string;
  created_at: string;
}

export default function Diary() {
  const [diaries, setDiaries] = useState<DiaryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [content, setContent] = useState("");
  const [pendingMedia, setPendingMedia] = useState<MediaItem[]>([]);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [openCommentsFor, setOpenCommentsFor] = useState<string | null>(null);
  const [comments, setComments] = useState<Record<string, Comment[]>>({});
  const [commentDraft, setCommentDraft] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<{ diaries: DiaryEntry[] }>("/api/diaries");
      setDiaries(res.diaries);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "加载失败，请重试");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function onPickFiles(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (files.length === 0) return;
    setUploading(true);
    try {
      for (const file of files.slice(0, 9 - pendingMedia.length)) {
        const res = await api.upload<{ media: MediaItem }>("/api/media/upload", file);
        setPendingMedia((prev) => [...prev, res.media]);
      }
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "图片上传失败");
    } finally {
      setUploading(false);
    }
  }

  async function onPublish(e: React.FormEvent) {
    e.preventDefault();
    if (!content.trim()) {
      setFormError("写点什么再发布吧");
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      await api.post("/api/diaries", {
        content: content.trim(),
        media_ids: pendingMedia.map((m) => m.id),
      });
      setContent("");
      setPendingMedia([]);
      setComposerOpen(false);
      await load();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "发布失败，请重试");
    } finally {
      setSaving(false);
    }
  }

  async function onDelete(id: string) {
    if (!confirm("确定要删除这篇日记吗？")) return;
    try {
      await api.delete(`/api/diaries/${id}`);
      await load();
    } catch (err) {
      alert(err instanceof ApiError ? err.message : "删除失败");
    }
  }

  async function toggleComments(diaryId: string) {
    if (openCommentsFor === diaryId) {
      setOpenCommentsFor(null);
      return;
    }
    setOpenCommentsFor(diaryId);
    if (!comments[diaryId]) {
      try {
        const res = await api.get<{ comments: Comment[] }>(`/api/diaries/${diaryId}/comments`);
        setComments((prev) => ({ ...prev, [diaryId]: res.comments }));
      } catch {
        setComments((prev) => ({ ...prev, [diaryId]: [] }));
      }
    }
  }

  async function onAddComment(diaryId: string) {
    if (!commentDraft.trim()) return;
    try {
      const res = await api.post<{ comment: Comment }>(`/api/diaries/${diaryId}/comments`, {
        content: commentDraft.trim(),
      });
      setComments((prev) => ({ ...prev, [diaryId]: [...(prev[diaryId] || []), res.comment] }));
      setCommentDraft("");
      setDiaries((prev) => prev.map((d) => (d.id === diaryId ? { ...d, comment_count: d.comment_count + 1 } : d)));
    } catch (err) {
      alert(err instanceof ApiError ? err.message : "留言失败");
    }
  }

  return (
    <div className="page">
      <Link to="/more" className="link-btn">← 返回</Link>
      <div className="row-between" style={{ margin: "6px 0 16px" }}>
        <h1 style={{ fontSize: 20, margin: 0 }}>家人日记</h1>
        <button className="btn btn-primary btn-sm" onClick={() => setComposerOpen(true)}>
          + 写日记
        </button>
      </div>

      {loading && <Loading text="正在加载日记..." />}
      {error && !loading && <ErrorBanner message={error} />}
      {!loading && !error && diaries.length === 0 && (
        <EmptyState emoji="📔" title="还没有日记" hint="记录下宝宝今天的小瞬间，家人都能看到" />
      )}

      {!loading &&
        diaries.map((d) => (
          <div className="card" key={d.id}>
            <div className="row-between">
              <span className="text-sm" style={{ fontWeight: 600, color: "var(--ink)" }}>{d.creator_name}</span>
              <span className="text-sm">{new Date(d.occurred_at).toLocaleString("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })}</span>
            </div>
            <div style={{ marginTop: 8, whiteSpace: "pre-wrap", fontSize: 15 }}>{d.content}</div>
            {d.media.length > 0 && (
              <div className="diary-media-grid">
                {d.media.map((m) => (
                  <img key={m.id} src={m.thumb_url} alt="" />
                ))}
              </div>
            )}
            <div className="row-between" style={{ marginTop: 10 }}>
              <button className="link-btn" onClick={() => toggleComments(d.id)}>
                💬 留言 {d.comment_count > 0 ? `(${d.comment_count})` : ""}
              </button>
              <button className="btn btn-danger btn-sm" onClick={() => onDelete(d.id)}>
                删除
              </button>
            </div>

            {openCommentsFor === d.id && (
              <div style={{ marginTop: 10, borderTop: "1px solid #f3e9e4", paddingTop: 10 }}>
                {(comments[d.id] || []).length === 0 && <div className="text-sm">还没有留言，来说点什么吧</div>}
                {(comments[d.id] || []).map((c) => (
                  <div key={c.id} style={{ marginBottom: 8, fontSize: 14 }}>
                    <span style={{ fontWeight: 600 }}>{c.creator_name}：</span>
                    {c.content}
                  </div>
                ))}
                <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                  <input
                    value={commentDraft}
                    onChange={(e) => setCommentDraft(e.target.value)}
                    placeholder="写留言..."
                    style={{ flex: 1, padding: "10px 12px", borderRadius: 12, border: "1.5px solid #f1e3dd" }}
                  />
                  <button className="btn btn-secondary btn-sm" onClick={() => onAddComment(d.id)}>
                    发送
                  </button>
                </div>
              </div>
            )}
          </div>
        ))}

      {composerOpen && (
        <div className="modal-overlay" onClick={() => setComposerOpen(false)}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <h2>写日记</h2>
            <form onSubmit={onPublish}>
              {formError && <div className="error-banner">⚠️ {formError}</div>}
              <div className="field">
                <textarea
                  autoFocus
                  required
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="今天宝宝有什么新变化？"
                  style={{ minHeight: 120 }}
                />
              </div>
              <div className="field">
                <label>照片（最多 9 张）</label>
                {pendingMedia.length > 0 && (
                  <div className="diary-media-grid" style={{ marginBottom: 8 }}>
                    {pendingMedia.map((m) => (
                      <div key={m.id} style={{ position: "relative" }}>
                        <img src={m.thumb_url} alt="" />
                        <button
                          type="button"
                          onClick={() => setPendingMedia((prev) => prev.filter((p) => p.id !== m.id))}
                          style={{
                            position: "absolute",
                            top: 2,
                            right: 2,
                            background: "rgba(0,0,0,0.5)",
                            color: "#fff",
                            border: "none",
                            borderRadius: "50%",
                            width: 20,
                            height: 20,
                            fontSize: 12,
                          }}
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                <input ref={fileInputRef} type="file" accept="image/*" multiple onChange={onPickFiles} />
                {uploading && <div className="text-sm">图片上传中...</div>}
              </div>
              <button className="btn btn-primary" type="submit" disabled={saving || uploading}>
                {saving ? "发布中..." : "发布"}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
