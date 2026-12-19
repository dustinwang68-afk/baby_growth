import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { getToken, apiUrl } from "../api/client";
import { api, ApiError } from "../api/client";
import { todayStr } from "../utils/date";

export default function Backup() {
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function onExport() {
    setExporting(true);
    setError(null);
    setMessage(null);
    try {
      const token = getToken();
      const res = await fetch(apiUrl("/api/backup/export"), {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error("导出失败，请重试");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `baby-backup-${todayStr()}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setMessage("已导出备份文件");
    } catch (err) {
      setError(err instanceof Error ? err.message : "导出失败");
    } finally {
      setExporting(false);
    }
  }

  async function onImportFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setImporting(true);
    setError(null);
    setMessage(null);
    try {
      const text = await file.text();
      const json = JSON.parse(text);
      const res = await api.post<{ ok: boolean; imported: Record<string, number> }>(
        "/api/backup/import",
        json
      );
      setMessage(
        `导入成功：日常记录 ${res.imported.daily_logs} 条，日记 ${res.imported.diaries} 篇，留言 ${res.imported.comments} 条`
      );
    } catch (err) {
      if (err instanceof SyntaxError) {
        setError("文件不是有效的 JSON 备份");
      } else {
        setError(err instanceof ApiError ? err.message : "导入失败，请重试");
      }
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className="page">
      <Link to="/more" className="link-btn">← 返回</Link>
      <h1 style={{ fontSize: 20, margin: "10px 0 16px" }}>数据备份与恢复</h1>

      {message && <div className="card" style={{ color: "var(--success)" }}>✅ {message}</div>}
      {error && <div className="error-banner">⚠️ {error}</div>}

      <div className="card">
        <div className="section-title" style={{ marginTop: 0 }}>导出备份</div>
        <div className="text-sm" style={{ marginBottom: 14 }}>
          一键导出当前家庭的全部日常记录、日记与留言为 JSON 文件，可用于备份或迁移。
        </div>
        <button className="btn btn-secondary" onClick={onExport} disabled={exporting}>
          {exporting ? "导出中..." : "导出 JSON 备份"}
        </button>
      </div>

      <div className="card">
        <div className="section-title" style={{ marginTop: 0 }}>导入恢复</div>
        <div className="text-sm" style={{ marginBottom: 14 }}>
          选择之前导出的 JSON 备份文件，数据会合并追加到当前家庭（不会覆盖宝宝姓名之外的信息）。
        </div>
        <input ref={fileRef} type="file" accept="application/json" onChange={onImportFile} disabled={importing} />
        {importing && <div className="text-sm" style={{ marginTop: 8 }}>导入中...</div>}
      </div>
    </div>
  );
}
