export default function EmptyState({ emoji = "🍼", title, hint }: { emoji?: string; title: string; hint?: string }) {
  return (
    <div className="empty-state">
      <span className="emoji">{emoji}</span>
      <div>{title}</div>
      {hint && <div className="text-sm" style={{ marginTop: 6 }}>{hint}</div>}
    </div>
  );
}
