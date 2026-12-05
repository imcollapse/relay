import Link from 'next/link';
import { Activity, ChevronDown } from 'lucide-react';
import { getAnalytics } from '@/lib/analytics/service';
import { ranges, type AnalyticsRange } from '@/lib/analytics/range';
import { requireUserId } from '@/lib/auth';
import { Chart } from '@/components/ui/chart';
import { Empty, Skeleton, Table } from '@/components/ui/primitives';

const labels = { '24h': '24 hours', '7d': '7 days', '30d': '30 days' };
const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });
const rate = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 1 });
const duration = (value: number | null | undefined) => value == null ? '—' : `${number.format(value)} ms`;

export function AnalyticsLoading() {
  return <Skeleton label="Loading gateway analytics" />;
}

export default async function AnalyticsPanel({ range, path, project, apiKey }: {
  range: AnalyticsRange; path: string; project?: string; apiKey?: string;
}) {
  const owner = await requireUserId();
  const report = await getAnalytics(owner, { range, project, key: apiKey }).catch(() => null);
  const time = report?.breakdown.filter(({ dimension }) => dimension === 'time') ?? [];
  const points: { label: string; volume: number; latency: number | null }[] = [];
  if (report && time.length) {
    const step = report.bucket === 'hour' ? 3_600_000 : 86_400_000;
    const series = new Map(time.map((row) => [row.label, row]));
    for (let bucket = Math.floor(+report.start / step) * step; bucket < +report.end; bucket += step) {
      const label = new Date(bucket).toISOString().slice(0, 16) + 'Z';
      const row = series.get(label);
      points.push({
        label: report.bucket === 'hour' ? label.slice(11, 16) : label.slice(5, 10),
        volume: row?.admitted ?? 0,
        latency: row?.average ?? null,
      });
    }
  }

  return <section className="panel" aria-label="Gateway analytics">
    <div className="panel-heading">
      <h2 className="section-title inline-flex items-center gap-2"><Activity size={16} aria-hidden /> Gateway analytics</h2>
      <nav className="segment" aria-label="Analytics date range">
        {ranges.map((item) => <Link key={item} href={`${path}?range=${item}${project && !apiKey ? '#analytics' : ''}`}
          aria-current={item === range ? 'page' : undefined}>{labels[item]}</Link>)}
      </nav>
    </div>
    {!report ? <p role="alert" className="error m-4">Analytics are unavailable. Reload to try again.</p>
      : report.total.admitted === 0 && report.total.rejected === 0 ? <Empty>No gateway traffic was recorded in this range.</Empty>
      : <>
        <dl className="analytics-metrics">
          {[
            ['Admitted', number.format(report.total.admitted)],
            ['Success rate', report.successRate == null ? '—' : rate.format(report.successRate)],
            ['Error rate', report.errorRate == null ? '—' : rate.format(report.errorRate)],
            ['Average latency', duration(report.total.average)],
            ['p95 latency', duration(report.total.percentiles?.[1])],
            ['Rate limited', number.format(report.total.rejected)],
          ].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>
        <div className="analytics-charts">
          <Chart label={`Admitted requests · UTC ${report.bucket}`} points={points.map(({ label, volume }) => ({ label, value: volume }))} zeroBaseline />
          <Chart label={`Average latency · UTC ${report.bucket}`} points={points.map(({ label, latency }) => ({ label, value: latency }))} unit=" ms" />
        </div>
        <div className="analytics-detail">
          {[
            ['Completed', number.format(report.total.completed)], ['Incomplete', number.format(report.incomplete)],
            ['Upstream failures', number.format(report.total.upstreamFailures)], ['Timeouts', number.format(report.total.timeouts)],
            ['p50 latency', duration(report.total.percentiles?.[0])], ['p99 latency', duration(report.total.percentiles?.[2])],
          ].map(([label, value]) => <span key={label}>{label} <strong>{value}</strong></span>)}
        </div>
        <p className="meta border-t px-4 py-3">Rates and latency use completed requests. Incomplete admissions may still be in flight.
          {report.total.legacyCompleted > 0 && ` ${number.format(report.total.legacyCompleted)} legacy completions lack outcome classification. Earlier missing events and denials cannot be recovered.`}</p>
        {[
          ['project', 'Project breakdown'], ['key', 'Key breakdown'], ['route', 'Route breakdown'],
          ['method', 'HTTP method breakdown'], ['time', 'UTC time series'],
        ].map(([dimension, title]) => {
          const rows = report.breakdown.filter((row) => row.dimension === dimension);
          return rows.length > 0 && <details key={dimension} className="border-t" open={dimension === (project ? 'route' : 'project') || undefined}>
            <summary className="breakdown-summary">{title}<ChevronDown size={15} aria-hidden /></summary>
            <Table label={title} columns={['Group', 'Admitted', 'Rate limited', 'Incomplete', 'Errors', 'Average']}>
              {rows.map((row) => <tr key={row.label}>
                <th scope="row" className="min-w-[140px] break-words">{row.label}</th>
                <td className="metric">{number.format(row.admitted)}</td>
                <td className="metric">{number.format(row.rejected)}</td>
                <td className="metric">{number.format(row.admitted - row.completed)}</td>
                <td className="metric">{number.format(row.errors)}</td>
                <td className="metric whitespace-nowrap">{duration(row.average)}</td>
              </tr>)}
            </Table>
          </details>;
        })}
      </>}
  </section>;
}
