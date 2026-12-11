import { useCallback, useEffect, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { api, ApiError } from "../api/client";
import { useAuth } from "../context/AuthContext";
import Loading, { ErrorBanner } from "../components/Loading";

interface Baby {
  id: string;
  name: string;
  birthday: string | null;
  gender: string;
  avatar_media_id: string | null;
}
interface FamilyInfo {
  id: string;
  name: string;
  invite_code: string;
}
interface Member {
  id: string;
  display_name: string;
  email: string;
  role: string;
}

export default function Settings() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [baby, setBaby] = useState<Baby | null>(null);
  const [family, setFamily] = useState<FamilyInfo | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [birthday, setBirthday] = useState("");
  const [gender, setGender] = useState("unknown");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [babyRes, familyRes] = await Promise.all([
        api.get<{ baby: Baby }>("/api/baby"),
        api.get<{ family: FamilyInfo; members: Member[] }>("/api/families/me"),
      ]);
      setBaby(babyRes.baby);
      setName(babyRes.baby.name || "");
      setBirthday(babyRes.baby.birthday || "");
      setGender(babyRes.baby.gender || "unknown");
      setFamily(familyRes.family);
      setMembers(familyRes.members);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "加载失败，请重试");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function onSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSaveMsg(null);
    try {
      const res = await api.put<{ baby: Baby }>("/api/baby", {
        name: name.trim(),
        birthday: birthday || null,
        gender,
      });
      setBaby(res.baby);
      setSaveMsg("已保存");
      setTimeout(() => setSaveMsg(null), 2000);
    } catch (err) {
      setSaveMsg(err instanceof ApiError ? err.message : "保存失败");
    } finally {
      setSaving(false);
    }
  }

  function onLogout() {
    logout();
    navigate("/login", { replace: true });
  }

  if (loading) return <div className="page"><Loading /></div>;

  return (
    <div className="page">
      <Link to="/more" className="link-btn">← 返回</Link>
      <h1 style={{ fontSize: 20, margin: "10px 0 16px" }}>宝宝信息与设置</h1>

      {error && <ErrorBanner message={error} />}

      <form className="card" onSubmit={onSave}>
        <div className="section-title" style={{ marginTop: 0 }}>宝宝信息</div>
        <div className="field">
          <label>姓名</label>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="宝宝的名字" />
        </div>
        <div className="field">
          <label>生日</label>
          <input type="date" value={birthday} onChange={(e) => setBirthday(e.target.value)} />
        </div>
        <div className="field">
          <label>性别</label>
          <select value={gender} onChange={(e) => setGender(e.target.value)}>
            <option value="unknown">保密</option>
            <option value="male">男宝</option>
            <option value="female">女宝</option>
          </select>
        </div>
        {saveMsg && <div className="text-sm" style={{ marginBottom: 10 }}>{saveMsg}</div>}
        <button className="btn btn-primary" type="submit" disabled={saving}>
          {saving ? "保存中..." : "保存"}
        </button>
      </form>

      {family && (
        <div className="card">
          <div className="section-title" style={{ marginTop: 0 }}>家庭邀请码</div>
          <div className="text-sm">把邀请码分享给家人，让他们一起记录</div>
          <div className="invite-code-box">{family.invite_code}</div>
          <div className="section-title">家庭成员（{members.length}）</div>
          {members.map((m) => (
            <div key={m.id} className="row-between" style={{ marginBottom: 8 }}>
              <span>{m.display_name}{m.role === "owner" ? "（创建者）" : ""}</span>
              <span className="text-sm">{m.email}</span>
            </div>
          ))}
        </div>
      )}

      <div className="card">
        <div className="section-title" style={{ marginTop: 0 }}>当前账号</div>
        <div className="text-sm">{user?.display_name} · {user?.email}</div>
        <button className="btn btn-ghost" style={{ marginTop: 14 }} onClick={onLogout}>
          退出登录
        </button>
      </div>
    </div>
  );
}
