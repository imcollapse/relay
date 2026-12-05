import Link from 'next/link';
import { requireUserId } from '@/lib/auth';
import { getProjectAlerts } from '@/lib/monitoring/alerts';
import type { AnalyticsRange } from '@/lib/analytics/range';
import AlertSettings from './alert-settings';

const labels: Record<string, string> = {
  upstreamFailures: 'Upstream failures', timeouts: 'Timeouts', rateLimited: 'Rate-limit rejections',
};

export default async function ProjectAlerts({ projectId, slug, page, range }: {
  projectId: string; slug: string; page: number; range: AnalyticsRange;
}) {
  const owner = await requireUserId();
  const result = await getProjectAlerts(owner, slug, page).catch(() => null);
  const url = `/projects/${slug}?range=${range}`;
  return (
    <section className="space-y-3 rounded-lg border bg-white p-4">
      <h2 className="font-semibold text-gray-900">Gateway Alerts</h2>
      {!result ? <p role="alert" className="text-sm text-red-600">Alerts are temporarily unavailable.</p> : (
        <>
          <AlertSettings projectId={projectId} policy={result.policy} />
          <h3 className="text-sm font-semibold">Alert history</h3>
          {result.alerts.length === 0 ? <p className="text-sm text-gray-500">No alerts on this page.</p> : (
            <ul className="divide-y text-sm">
              {result.alerts.map((alert) => (
                <li key={`${alert.kind}-${alert.createdAt.toISOString()}`} className="py-2">
                  <span className="font-medium">{labels[alert.kind] ?? 'Gateway event'}</span>
                  {': '}{alert.observed} observed · threshold {alert.threshold} ·{' '}
                  <time dateTime={alert.createdAt.toISOString()}>{alert.createdAt.toISOString().slice(0, 16).replace('T', ' ')} UTC</time>
                </li>
              ))}
            </ul>
          )}
          {(page > 1 || result.hasNext) && (
            <nav aria-label="Alert history pages" className="flex gap-3 text-sm text-brand-700">
              {page > 1 && <Link href={`${url}&alertPage=${page - 1}`}>Previous</Link>}
              {result.hasNext && <Link href={`${url}&alertPage=${page + 1}`}>Next</Link>}
            </nav>
          )}
        </>
      )}
    </section>
  );
}
