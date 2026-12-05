import Link from 'next/link';
import { getAnalytics } from '@/lib/analytics/service';
import { ranges, type AnalyticsRange } from '@/lib/analytics/range';
import { requireUserId } from '@/lib/auth';

const labels = { '24h': '24 hours', '7d': '7 days', '30d': '30 days' };
const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });
const rate = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 1 });
const duration = (value: number | null | undefined) => value == null ? '—' : `${number.format(value)} ms`;

export function AnalyticsLoading() {
  return <p role="status" className="rounded-lg border bg-white p-4 text-sm text-gray-500">Loading gateway analytics…</p>;
}

export default async function AnalyticsPanel({ range, path, project, apiKey }: {
  range: AnalyticsRange; path: string; project?: string; apiKey?: string;
}) {
  const owner = await requireUserId();
  const report = await getAnalytics(owner, { range, project, key: apiKey }).catch(() => null);

  return (
    <section className="space-y-4 rounded-lg border bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold text-gray-900">Gateway Analytics</h2>
        <nav aria-label="Analytics date range" className="flex gap-3 text-sm">
          {ranges.map((item) => (
            <Link key={item} href={`${path}?range=${item}`} aria-current={item === range ? 'page' : undefined}
              className={item === range ? 'font-semibold text-brand-700' : 'text-gray-600 hover:text-gray-900'}>
              {labels[item]}
            </Link>
          ))}
        </nav>
      </div>
      {!report ? (
        <p role="alert" className="text-sm text-red-600">Analytics are temporarily unavailable. Reload to try again.</p>
      ) : report.total.admitted === 0 && report.total.rejected === 0 ? (
        <p className="text-sm text-gray-500">No gateway traffic was recorded in this range.</p>
      ) : (
        <>
          <dl className="grid gap-3 sm:grid-cols-4">
            {[
              ['Admitted', report.total.admitted],
              ['Completed', report.total.completed],
              ['Rate limited', report.total.rejected],
              ['Incomplete', report.incomplete],
              ['Success rate', report.successRate == null ? '—' : rate.format(report.successRate)],
              ['Error rate', report.errorRate == null ? '—' : rate.format(report.errorRate)],
              ['Upstream failures', report.total.upstreamFailures],
              ['Timeouts', report.total.timeouts],
              ['Average latency', duration(report.total.average)],
              ['p50 latency', duration(report.total.percentiles?.[0])],
              ['p95 latency', duration(report.total.percentiles?.[1])],
              ['p99 latency', duration(report.total.percentiles?.[2])],
            ].map(([label, value]) => (
              <div key={label} className="rounded border p-2">
                <dt className="text-xs text-gray-500">{label}</dt>
                <dd className="font-semibold text-gray-900">{typeof value === 'number' ? number.format(value) : value}</dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-gray-500">
            Incomplete admissions may still be in flight. Requests rejected before quota enforcement cannot be attributed here.
          </p>
          {report.total.legacyCompleted > 0 && (
            <p className="text-xs text-gray-500">
              {number.format(report.total.legacyCompleted)} legacy completions lack failure classification.
              Earlier missed events and rate-limit denials cannot be recovered.
            </p>
          )}
          {[
            ['time', `Recorded traffic by UTC ${report.bucket}`],
            ['project', 'Top projects'],
            ['key', 'Top keys'],
            ['route', 'Top routes'],
            ['method', 'HTTP methods'],
          ].map(([dimension, title]) => {
            const rows = report.breakdown.filter((row) => row.dimension === dimension);
            return rows.length > 0 && (
              <div key={dimension} className="overflow-x-auto">
                <h3 className="text-sm font-semibold">{title}</h3>
                <table className="w-full text-left text-sm">
                  <thead className="text-xs text-gray-500">
                    <tr>{['Group', 'Admitted', 'Rate limited', 'Incomplete', 'Errors', 'Average'].map((label) => (
                      <th key={label} scope="col" className="px-2 py-1">{label}</th>
                    ))}</tr>
                  </thead>
                  <tbody className="divide-y">
                    {rows.map((row) => (
                      <tr key={row.label}>
                        <th scope="row" className="break-all px-2 py-1 font-normal">{row.label}</th>
                        <td className="px-2 py-1">{number.format(row.admitted)}</td>
                        <td className="px-2 py-1">{number.format(row.rejected)}</td>
                        <td className="px-2 py-1">{number.format(row.admitted - row.completed)}</td>
                        <td className="px-2 py-1">{number.format(row.errors)}</td>
                        <td className="px-2 py-1">{duration(row.average)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          })}
        </>
      )}
    </section>
  );
}
