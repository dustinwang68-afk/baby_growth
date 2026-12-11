import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { ApiError } from "../api/client";

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(email.trim(), password);
      navigate("/", { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "登录失败，请重试");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="centered-page">
      <div style={{ textAlign: "center", marginBottom: 28 }}>
        <div style={{ fontSize: 44 }}>👶</div>
        <h1 style={{ margin: "8px 0 4px" }}>宝宝成长档案</h1>
        <div className="text-sm">记录宝宝的每一个瞬间，全家一起分享</div>
      </div>
      <form className="card" onSubmit={onSubmit}>
        {error && <div className="error-banner">⚠️ {error}</div>}
        <div className="field">
          <label>邮箱</label>
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
        </div>
        <div className="field">
          <label>密码</label>
          <input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="至少 6 位" />
        </div>
        <button className="btn btn-primary" disabled={submitting} type="submit">
          {submitting ? "登录中..." : "登录"}
        </button>
      </form>
      <div style={{ textAlign: "center", marginTop: 16 }} className="text-sm">
        还没有账号？<Link to="/register" className="link-btn" style={{ display: "inline" }}>立即注册</Link>
      </div>
    </div>
  );
}
