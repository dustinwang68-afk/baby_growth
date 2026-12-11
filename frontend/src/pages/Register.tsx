import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { ApiError } from "../api/client";

export default function Register() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await register(email.trim(), password, displayName.trim());
      navigate("/family-setup", { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "注册失败，请重试");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="centered-page">
      <div style={{ textAlign: "center", marginBottom: 28 }}>
        <div style={{ fontSize: 44 }}>👶</div>
        <h1 style={{ margin: "8px 0 4px" }}>创建账号</h1>
        <div className="text-sm">和家人一起记录宝宝的成长点滴</div>
      </div>
      <form className="card" onSubmit={onSubmit}>
        {error && <div className="error-banner">⚠️ {error}</div>}
        <div className="field">
          <label>昵称</label>
          <input required value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="爸爸 / 妈妈 / 奶奶..." />
        </div>
        <div className="field">
          <label>邮箱</label>
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
        </div>
        <div className="field">
          <label>密码</label>
          <input type="password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="至少 6 位" />
        </div>
        <button className="btn btn-primary" disabled={submitting} type="submit">
          {submitting ? "创建中..." : "注册"}
        </button>
      </form>
      <div style={{ textAlign: "center", marginTop: 16 }} className="text-sm">
        已有账号？<Link to="/login" className="link-btn" style={{ display: "inline" }}>去登录</Link>
      </div>
    </div>
  );
}
