import { useCallback, useEffect, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { api, ApiError } from "../api/client";
import { useAuth } from "../context/AuthContext";
import Loading, { ErrorBanner } from "../components/Loading";
import { disablePush, enablePush, getCurrentSubscription, isPushSupported } from "../push";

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
  is_parent: boolean;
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

  const [pushSupported] = useState(isPushSupported());
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushMsg, setPushMsg] = useState<string | null>(null);

  const [parentBusyId, setParentBusyId] = useState<string | null>(null);

  const refreshPushStatus = useCallback(async () => {
    if (!isPushSupported()) return;
    const sub = await getCurrentSubscription();
    setPushSubscribed(!!sub);
  }, []);

  async function onTogglePush() {
    setPushBusy(true);
    setPushMsg(null);
    try {
      if (pushSubscribed) {
        await disablePush();
        setPushSubscribed(false);
        setPushMsg("已关闭每日提醒");
      } else {
        await enablePush();
        setPushSubscribed(true);
        setPushMsg("已开启，每天18:00会提醒记录宝宝的日常");
      }
    } catch (err) {
      setPushMsg(err instanceof Error ? err.message : "操作失败，请重试");
    } finally {
      setPushBusy(false);
      setTimeout(() => setPushMsg(null), 4000);
    }
  }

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
    refreshPushStatus();
  }, [load, refreshPushStatus]);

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

  const isOwner = members.find((m) => m.id === user?.id)?.role === "owner";

  async function onToggleParent(member: Member) {
    setParentBusyId(member.id);
    try {
      await api.put(`/api/families/members/${member.id}/parent`, { is_parent: !member.is_parent });
      setMembers((prev) => prev.map((m) => (m.id === member.id ? { ...m, is_parent: !m.is_parent } : m)));
    } catch (err) {
      alert(err instanceof ApiError ? err.message : "操作失败，请重试");
    } finally {
      setParentBusyId(null);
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
          <div className="text-sm" style={{ marginBottom: 10 }}>
            标记为「家长」的成员可以修改「辅食推荐」里每天的推荐内容，其他家人只能查看和确认。
          </div>
          {members.map((m) => (
            <div key={m.id} className="row-between" style={{ marginBottom: 8 }}>
              <span>
                {m.display_name}
                {m.role === "owner" ? "（创建者）" : ""}
                {m.is_parent && <span className="pill pill-feeding" style={{ marginLeft: 6 }}>家长</span>}
              </span>
              {isOwner && m.id !== user?.id ? (
                <button
                  className="btn btn-ghost btn-sm"
                  disabled={parentBusyId === m.id}
                  onClick={() => onToggleParent(m)}
                >
                  {parentBusyId === m.id ? "处理中..." : m.is_parent ? "取消家长" : "设为家长"}
                </button>
              ) : (
                <span className="text-sm">{m.email}</span>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="card">
        <div className="section-title" style={{ marginTop: 0 }}>每日提醒</div>
        {pushSupported ? (
          <>
            <div className="text-sm">
              开启后，每天晚上18:00会收到一条推送通知，提醒记录宝宝今天的喂养、睡眠等日常。
              家里每个人都需要自己打开App并开启一次。
            </div>
            {pushMsg && <div className="text-sm" style={{ marginTop: 6 }}>{pushMsg}</div>}
            <button
              className={pushSubscribed ? "btn btn-ghost" : "btn btn-primary"}
              style={{ marginTop: 14 }}
              onClick={onTogglePush}
              disabled={pushBusy}
            >
              {pushBusy ? "处理中..." : pushSubscribed ? "关闭每日提醒" : "开启每日18:00提醒"}
            </button>
          </>
        ) : (
          <div className="text-sm">
            当前浏览器不支持推送通知。iPhone 需要先把本应用添加到主屏幕（分享 → 添加到主屏幕）后，在主屏幕图标里打开才能开启。
          </div>
        )}
      </div>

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
