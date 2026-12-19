import { Link } from "react-router-dom";

const menu = [
  { to: "/settings", emoji: "⚙️", label: "宝宝信息与设置" },
  { to: "/backup", emoji: "💾", label: "数据备份与恢复" },
  { to: "/diary", emoji: "📔", label: "日记" },
  { to: "/recipe", emoji: "🍲", label: "辅食推荐" },
  { to: "/growth", emoji: "📈", label: "生长曲线" },
  { to: "/milestone", emoji: "🏆", label: "里程碑" },
];

export default function More() {
  return (
    <div className="page">
      <h1 style={{ fontSize: 20, margin: "6px 0 16px" }}>更多</h1>
      {menu.map((m) => (
        <Link to={m.to} key={m.to} className="card" style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <span style={{ fontSize: 26 }}>{m.emoji}</span>
          <span style={{ fontSize: 15, fontWeight: 600 }}>{m.label}</span>
          <span style={{ marginLeft: "auto", color: "var(--ink-soft)" }}>›</span>
        </Link>
      ))}
    </div>
  );
}
