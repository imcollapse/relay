import { Pagination } from '@/components/ui/pagination';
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
      <h2 className="section-title">Gateway alerts</h2>
      <p className="meta">Traffic-driven signals. Alert history is retained for up to 30 days.</p>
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
          <Pagination label="Alert history pages" page={page}
            previous={page > 1 ? `${url}&alertPage=${page - 1}#monitoring` : null}
            next={result.hasNext ? `${url}&alertPage=${page + 1}#monitoring` : null} />
        </>
      )}
    </section>
  );
}
