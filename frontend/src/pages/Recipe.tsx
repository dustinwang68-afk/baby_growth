import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, ApiError } from "../api/client";
import Loading, { ErrorBanner } from "../components/Loading";

interface RecipeInfo {
  date: string;
  age_months: number | null;
  age_label: string;
  recipe: string;
  is_custom: boolean;
  is_parent: boolean;
}

export default function Recipe() {
  const [info, setInfo] = useState<RecipeInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [confirming, setConfirming] = useState(false);
  const [confirmMsg, setConfirmMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<RecipeInfo>("/api/recipes/today");
      setInfo(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "加载失败，请重试");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  function openEdit() {
    if (!info) return;
    setDraft(info.recipe);
    setFormError(null);
    setEditing(true);
  }

  async function onSave(e: React.FormEvent) {
    e.preventDefault();
    if (!draft.trim()) {
      setFormError("请填写推荐内容");
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      await api.put("/api/recipes/today", { recipe_text: draft.trim() });
      setEditing(false);
      await load();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "保存失败，请重试");
    } finally {
      setSaving(false);
    }
  }

  async function onResetDefault() {
    if (!confirm("确定要恢复为系统默认推荐吗？")) return;
    setSaving(true);
    try {
      await api.delete("/api/recipes/today");
      setEditing(false);
      await load();
    } catch (err) {
      alert(err instanceof ApiError ? err.message : "操作失败");
    } finally {
      setSaving(false);
    }
  }

  async function onConfirm() {
    setConfirming(true);
    setConfirmMsg(null);
    try {
      const res = await api.post<{ recipe: string }>("/api/recipes/today/confirm");
      setConfirmMsg(`已添加一条辅食记录：${res.recipe}`);
    } catch (err) {
      setConfirmMsg(err instanceof ApiError ? err.message : "添加失败，请重试");
    } finally {
      setConfirming(false);
      setTimeout(() => setConfirmMsg(null), 4000);
    }
  }

  return (
    <div className="page">
      <Link to="/more" className="link-btn">← 返回</Link>
      <h1 style={{ fontSize: 20, margin: "10px 0 16px" }}>辅食推荐</h1>

      {loading && <Loading text="正在加载..." />}
      {error && !loading && <ErrorBanner message={error} />}

      {!loading && info && (
        <>
          <div className="card">
            <div className="section-title" style={{ marginTop: 0 }}>{info.age_label}</div>

            {!editing ? (
              <>
                <div style={{ fontSize: 18, fontWeight: 600, margin: "6px 0 4px" }}>{info.recipe}</div>
                {info.is_custom && <div className="text-sm">（家长自定义了今天的推荐）</div>}
              </>
            ) : (
              <form onSubmit={onSave}>
                {formError && <div className="error-banner">⚠️ {formError}</div>}
                <div className="field">
                  <label>今天推荐吃什么</label>
                  <textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={3} />
                </div>
                <div className="row-between" style={{ gap: 10 }}>
                  <button className="btn btn-primary" type="submit" disabled={saving}>
                    {saving ? "保存中..." : "保存"}
                  </button>
                  <button className="btn btn-ghost" type="button" onClick={() => setEditing(false)} disabled={saving}>
                    取消
                  </button>
                </div>
              </form>
            )}

            {info.is_parent && !editing && (
              <div className="row-between" style={{ marginTop: 14, gap: 10 }}>
                <button className="btn btn-ghost btn-sm" onClick={openEdit}>
                  修改今日推荐
                </button>
                {info.is_custom && (
                  <button className="btn btn-ghost btn-sm" onClick={onResetDefault} disabled={saving}>
                    恢复默认推荐
                  </button>
                )}
              </div>
            )}

            <div className="text-sm" style={{ marginTop: 14 }}>
              以上为按月龄给出的通用参考建议，不是医嘱，请结合宝宝实际情况调整，新食物建议逐一添加并观察是否过敏。
            </div>
          </div>

          <div className="card">
            {confirmMsg && <div className="text-sm" style={{ marginBottom: 10 }}>{confirmMsg}</div>}
            <button className="btn btn-primary" onClick={onConfirm} disabled={confirming || info.age_months === null}>
              {confirming ? "添加中..." : "✓ 今天宝宝吃了推荐的辅食"}
            </button>
            <div className="text-sm" style={{ marginTop: 10 }}>
              点击后会在「记录」里自动添加一条辅食记录，内容就是上面当前显示的推荐。
            </div>
          </div>
        </>
      )}
    </div>
  );
}
