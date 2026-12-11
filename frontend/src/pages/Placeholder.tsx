import { useParams, Link } from "react-router-dom";

const titles: Record<string, { label: string; emoji: string }> = {
  album: { label: "相册", emoji: "📷" },
  growth: { label: "生长曲线", emoji: "📈" },
  milestone: { label: "里程碑", emoji: "🏆" },
};

export default function Placeholder() {
  const { name } = useParams();
  const info = (name && titles[name]) || { label: "功能", emoji: "✨" };
  return (
    <div className="page">
      <Link to="/more" className="link-btn">← 返回</Link>
      <div className="empty-state" style={{ marginTop: 40 }}>
        <span className="emoji">{info.emoji}</span>
        <div style={{ fontSize: 17, fontWeight: 600 }}>{info.label}</div>
        <div className="text-sm" style={{ marginTop: 8 }}>即将上线，敬请期待</div>
      </div>
    </div>
  );
}
