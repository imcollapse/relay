import { useId } from 'react';

export interface Point { label: string; value: number | null }

export function Chart({ label, points, unit = '', zeroBaseline = false }: {
  label: string; points: Point[]; unit?: string; zeroBaseline?: boolean;
}) {
  const id = useId();
  const values = points.flatMap((point) => point.value == null ? [] : [point.value]);
  if (!values.length) return <p className="empty">No measurements in this range.</p>;

  const width = 640;
  const height = 168;
  const left = 45;
  const right = 616;
  const top = 13;
  const bottom = 135;
  const lower = zeroBaseline ? 0 : Math.max(0, Math.floor(Math.min(...values) * .8));
  const upper = Math.max(lower + 1, Math.ceil(Math.max(...values) * 1.1));
  const coord = (index: number, value: number) => [
    left + (right - left) * (points.length === 1 ? .5 : index / (points.length - 1)),
    bottom - (bottom - top) * (value - lower) / (upper - lower),
  ];
  const path = points.map((point, index) => {
    if (point.value == null) return '';
    const command = index > 0 && points[index - 1].value != null ? 'L' : 'M';
    return command + coord(index, point.value).join(' ');
  }).join(' ');

  return <figure className="min-w-0">
    <figcaption className="mb-2 text-xs font-medium text-gray-700">{label}</figcaption>
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-labelledby={id} className="relay-chart">
      <title id={id}>{`${label}. Recorded values range from ${Math.min(...values)} to ${Math.max(...values)}${unit}.`}</title>
      {[0, 1, 2, 3].map((index) => {
        const y = top + (bottom - top) * index / 3;
        return <g key={index}>
          <path d={`M${left} ${y}H${right}`} stroke="var(--line)" />
          <text x={left - 8} y={y + 4} textAnchor="end">{Math.round(upper - (upper - lower) * index / 3)}</text>
        </g>;
      })}
      {values.length === points.length && points.length > 1 && (
        <path d={path + ` L${right} ${bottom} H${left}Z`} fill="var(--chart)" opacity=".07" />
      )}
      <path d={path} stroke="var(--chart)" strokeWidth="2" fill="none" vectorEffect="non-scaling-stroke" />
      {points.map(({ label: point, value }, index) => {
        if (value == null) return null;
        const [x, y] = coord(index, value);
        return <circle key={point} cx={x} cy={y} r={points.length > 32 ? 1.5 : 2.6} fill="var(--chart)">
          <title>{`${point} · ${value.toLocaleString('en-US')}${unit}`}</title>
        </circle>;
      })}
      <text x={left} y={158}>{points[0].label}</text>
      {points.length > 1 && <text x={right} y={158} textAnchor="end">{points[points.length - 1].label}</text>}
    </svg>
  </figure>;
}
