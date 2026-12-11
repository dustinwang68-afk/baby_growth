import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, ApiError } from "../api/client";
import { useAuth } from "../context/AuthContext";

export default function FamilySetup() {
  const [mode, setMode] = useState<"create" | "join">("create");
  const [familyName, setFamilyName] = useState("");
  const [babyName, setBabyName] = useState("");
  const [birthday, setBirthday] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const { setHasFamily } = useAuth();
  const navigate = useNavigate();

  async function onCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await api.post("/api/families", {
        name: familyName.trim() || undefined,
        baby_name: babyName.trim() || undefined,
        birthday: birthday || undefined,
      });
      setHasFamily(true);
      navigate("/", { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "创建失败，请重试");
    } finally {
      setSubmitting(false);
    }
  }

  async function onJoin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await api.post("/api/families/join", { invite_code: inviteCode.trim() });
      setHasFamily(true);
      navigate("/", { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "加入失败，请检查邀请码");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="centered-page">
      <div style={{ textAlign: "center", marginBottom: 20 }}>
        <div style={{ fontSize: 40 }}>🏠</div>
        <h1 style={{ margin: "8px 0 4px" }}>加入一个家庭</h1>
        <div className="text-sm">创建新家庭，或用邀请码加入家人已创建的家庭</div>
      </div>

      <div className="chip-row" style={{ justifyContent: "center" }}>
        <div className={`chip${mode === "create" ? " active" : ""}`} onClick={() => setMode("create")}>
          创建家庭
        </div>
        <div className={`chip${mode === "join" ? " active" : ""}`} onClick={() => setMode("join")}>
          加入家庭
        </div>
      </div>

      {error && <div className="error-banner">⚠️ {error}</div>}

      {mode === "create" ? (
        <form className="card" onSubmit={onCreate}>
          <div className="field">
            <label>家庭名称（可选）</label>
            <input value={familyName} onChange={(e) => setFamilyName(e.target.value)} placeholder="例如：王家小窝" />
          </div>
          <div className="field">
            <label>宝宝姓名（可选，之后可在设置里修改）</label>
            <input value={babyName} onChange={(e) => setBabyName(e.target.value)} placeholder="宝宝的名字" />
          </div>
          <div className="field">
            <label>宝宝生日（可选）</label>
            <input type="date" value={birthday} onChange={(e) => setBirthday(e.target.value)} />
          </div>
          <button className="btn btn-primary" disabled={submitting} type="submit">
            {submitting ? "创建中..." : "创建家庭"}
          </button>
        </form>
      ) : (
        <form className="card" onSubmit={onJoin}>
          <div className="field">
            <label>家人分享的邀请码</label>
            <input
              required
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
              placeholder="例如 AB12CD"
              style={{ letterSpacing: 3, fontWeight: 700, textAlign: "center" }}
            />
          </div>
          <button className="btn btn-primary" disabled={submitting} type="submit">
            {submitting ? "加入中..." : "加入家庭"}
          </button>
        </form>
      )}
    </div>
  );
}
