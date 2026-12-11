export default function Loading({ text = "加载中..." }: { text?: string }) {
  return <div className="loading-dots">{text}</div>;
}

export function ErrorBanner({ message }: { message: string }) {
  return <div className="error-banner">⚠️ {message}</div>;
}
