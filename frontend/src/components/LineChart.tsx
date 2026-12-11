// A small hand-rolled SVG line chart — no charting library dependency.
// Good enough for a handful of growth data points; not meant to scale to
// thousands of points.
export interface LineChartPoint {
  x: number; // typically a timestamp (ms)
  y: number;
  label: string; // shown under the axis for the first/last point and on tap
}

export default function LineChart({
  points,
  color = "#ff9fb3",
  unit = "",
  height = 160,
}: {
  points: LineChartPoint[];
  color?: string;
  unit?: string;
  height?: number;
}) {
  const width = 320;
  const padX = 28;
  const padY = 20;

  if (points.length === 0) {
    return null;
  }

  const sorted = [...points].sort((a, b) => a.x - b.x);
  const xs = sorted.map((p) => p.x);
  const ys = sorted.map((p) => p.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  // Give the y-range a little breathing room so points never sit exactly
  // on the top/bottom edge; a flat series (minY === maxY) still needs a
  // non-zero span or every point would divide by zero.
  const ySpan = maxY - minY || 1;
  const yMin = minY - ySpan * 0.15;
  const yMax = maxY + ySpan * 0.15;
  const xSpan = maxX - minX || 1;

  const toX = (x: number) => padX + ((x - minX) / xSpan) * (width - padX * 2);
  const toY = (y: number) => height - padY - ((y - yMin) / (yMax - yMin)) * (height - padY * 2);

  const pathD = sorted.map((p, i) => `${i === 0 ? "M" : "L"}${toX(p.x).toFixed(1)},${toY(p.y).toFixed(1)}`).join(" ");

  return (
    <svg viewBox={`0 0 ${width} ${height}`} width="100%" height={height} style={{ display: "block" }}>
      <line x1={padX} y1={height - padY} x2={width - padX} y2={height - padY} stroke="#f1e3dd" strokeWidth={1} />
      <path d={pathD} fill="none" stroke={color} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
      {sorted.map((p, i) => (
        <circle key={i} cx={toX(p.x)} cy={toY(p.y)} r={3.5} fill={color} />
      ))}
      <text x={padX} y={height - 4} fontSize={10} fill="#8a7d74">
        {sorted[0].label}
      </text>
      <text x={width - padX} y={height - 4} fontSize={10} fill="#8a7d74" textAnchor="end">
        {sorted[sorted.length - 1].label}
      </text>
      <text x={width / 2} y={14} fontSize={11} fill="#4a4038" textAnchor="middle" fontWeight={700}>
        {maxY}
        {unit}
      </text>
    </svg>
  );
}
