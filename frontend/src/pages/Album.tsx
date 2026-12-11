import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api, ApiError } from "../api/client";
import Loading, { ErrorBanner } from "../components/Loading";
import EmptyState from "../components/EmptyState";

interface MediaItem {
  id: string;
  url: string;
  thumb_url: string;
  created_at: string;
}

export default function Album() {
  const [media, setMedia] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [viewing, setViewing] = useState<MediaItem | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<{ media: MediaItem[] }>("/api/media");
      setMedia(res.media);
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
    setError(null);
    try {
      for (const file of files) {
        await api.upload("/api/media/upload", file);
      }
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "图片上传失败");
    } finally {
      setUploading(false);
    }
  }

  async function onDelete(item: MediaItem) {
    if (!confirm("确定要删除这张照片吗？")) return;
    try {
      await api.delete(`/api/media/${item.id}`);
      setViewing(null);
      await load();
    } catch (err) {
      alert(err instanceof ApiError ? err.message : "删除失败");
    }
  }

  return (
    <div className="page">
      <Link to="/more" className="link-btn">← 返回</Link>
      <div className="row-between" style={{ margin: "6px 0 16px" }}>
        <h1 style={{ fontSize: 20, margin: 0 }}>相册</h1>
        <button className="btn btn-ghost btn-sm" disabled={uploading} onClick={() => fileInputRef.current?.click()}>
          {uploading ? "上传中..." : "📷 添加照片"}
        </button>
        <input ref={fileInputRef} type="file" accept="image/*" multiple hidden onChange={onPickFiles} />
      </div>

      {loading && <Loading text="正在加载相册..." />}
      {error && !loading && <ErrorBanner message={error} />}
      {!loading && !error && media.length === 0 && (
        <EmptyState emoji="📷" title="相册还是空的" hint="点击右上角添加第一张照片吧" />
      )}

      {!loading && media.length > 0 && (
        <div className="album-grid">
          {media.map((m) => (
            <img key={m.id} src={m.thumb_url} alt="" loading="lazy" onClick={() => setViewing(m)} />
          ))}
        </div>
      )}

      {viewing && (
        <div className="modal-overlay" style={{ alignItems: "center" }} onClick={() => setViewing(null)}>
          <div style={{ maxWidth: "92vw", maxHeight: "80vh" }} onClick={(e) => e.stopPropagation()}>
            <img src={viewing.url} alt="" style={{ maxWidth: "100%", maxHeight: "70vh", borderRadius: "var(--radius-md)", display: "block" }} />
            <div className="row-between" style={{ marginTop: 12 }}>
              <span className="text-sm" style={{ color: "#fff" }}>
                {new Date(viewing.created_at).toLocaleDateString("zh-CN")}
              </span>
              <button className="btn btn-danger btn-sm" onClick={() => onDelete(viewing)}>
                删除照片
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
