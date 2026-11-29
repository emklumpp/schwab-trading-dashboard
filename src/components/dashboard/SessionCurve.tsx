interface SessionCurveProps {
  points: number[]; // cents, cumulative across the session
  id: string;
  height?: number;
}

/** Cumulative session P&L curve with a zero baseline. */
export function SessionCurve({ points, id, height = 140 }: SessionCurveProps) {
  if (points.length < 2) return null;
  const width = 320;
  const min = Math.min(0, ...points);
  const max = Math.max(0, ...points);
  const range = max - min || 1;
  const stepX = width / (points.length - 1);
  const yOf = (v: number) => height - 6 - ((v - min) / range) * (height - 12);
  const line = points
    .map((p, i) => `${(i * stepX).toFixed(1)},${yOf(p).toFixed(1)}`)
    .join(" ");
  const finalPositive = points[points.length - 1] >= 0;
  const color = finalPositive ? "#00E676" : "#FF5252";
  const zeroY = yOf(0);
  const gradId = `sess-${id}`;
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full"
      style={{ height }}
      preserveAspectRatio="none"
      role="img"
      aria-label="Cumulative session P&L curve"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.22" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <line
        x1="0"
        y1={zeroY}
        x2={width}
        y2={zeroY}
        stroke="#1E2636"
        strokeWidth="1"
        strokeDasharray="4 4"
      />
      <polygon points={`0,${zeroY} ${line} ${width},${zeroY}`} fill={`url(#${gradId})`} />
      <polyline
        points={line}
        fill="none"
        stroke={color}
        strokeWidth="1.75"
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
