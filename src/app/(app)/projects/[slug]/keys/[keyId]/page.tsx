import { notFound } from 'next/navigation';
import { Pagination } from '@/components/ui/pagination';
import { Suspense } from 'react';
import { requestedAnalyticsRange, requestedPage } from '@/lib/analytics/range';
import AnalyticsPanel, { AnalyticsLoading } from '../../../../analytics/panel';
import { getApiKeyUsage } from '@/lib/actions';
import { Badge, Empty, Table } from '@/components/ui/primitives';
import { scopeListSchema } from '@/lib/api-engine/scopes';
import { maskKey } from '@/lib/keys';
import UsageActions from './usage-actions';

export const dynamic = 'force-dynamic';

interface Props {
  params: { slug: string; keyId: string };
  searchParams: { page?: string; range?: string };
}

function storedScopes(value: string) {
  try {
    const result = scopeListSchema.safeParse(JSON.parse(value || '[]'));
    return result.success ? result.data : null;
  } catch { return null; }
}

export default async function KeyUsagePage({ params, searchParams }: Props) {
  const range = requestedAnalyticsRange(searchParams.range);
  const page = requestedPage(searchParams.page);
  const usage = await getApiKeyUsage(params.slug, params.keyId, page, range);
  if (!usage) notFound();

  const { apiKey, logs, hasNext } = usage;
  const path = `/projects/${params.slug}/keys/${params.keyId}`;
  const status = apiKey.revokedAt ? 'Revoked' : apiKey.expiresAt && apiKey.expiresAt <= new Date() ? 'Expired' : 'Active';

  const scopes = storedScopes(apiKey.scopes);

  return <div className="space-y-5">
    <div className="workbench-head">
      <div><div className="mb-2 flex flex-wrap items-center gap-2">
        <h1 className="page-title">{apiKey.name}</h1>
        <Badge tone={status === 'Active' ? 'success' : status === 'Expired' ? 'warning' : 'error'}>{status}</Badge>
      </div><code className="meta">{maskKey(apiKey.prefix)}</code></div>
      <UsageActions apiKeyId={apiKey.id} projectSlug={params.slug} revoked={!!apiKey.revokedAt}
        canRotate={status === 'Active'} />
    </div>
    <dl className="overview-summary">
      <div><dt>Hourly quota</dt><dd className="metric">{apiKey.rateLimit.toLocaleString('en-US')}</dd></div>
      <div><dt>Last used</dt><dd>{apiKey.lastUsedAt ? apiKey.lastUsedAt.toISOString().slice(0, 10) + ' UTC' : 'Never'}</dd></div>
      <div><dt>Expires</dt><dd>{apiKey.expiresAt ? apiKey.expiresAt.toISOString().slice(0, 10) + ' UTC' : 'Never'}</dd></div>
      <div className="min-w-0"><dt>Scopes</dt><dd className="min-w-0 break-all">{scopes ? scopes.join(', ') || 'None' : 'Unavailable'}</dd></div>
    </dl>
    <Suspense key={range} fallback={<AnalyticsLoading />}>
      <AnalyticsPanel range={range} path={path} project={params.slug} apiKey={params.keyId} />
    </Suspense>
    <section className="panel">
      <div className="panel-heading"><h2 className="section-title">Gateway request history</h2><span className="meta">UTC</span></div>
      {logs.length === 0 ? <Empty>No requests were recorded for this key in the selected range.</Empty>
        : <Table label="Gateway request history" columns={['Method', 'Route', 'Status', 'Latency', 'Recorded time']}>
          {logs.map((log) => <tr key={log.id}>
            <td><Badge>{log.method}</Badge></td>
            <td><code className="break-words text-xs">{log.endpoint}</code></td>
            <td><Badge tone={!log.status ? 'warning' : log.status < 400 ? 'success' : 'error'}>{log.status || 'Incomplete'}</Badge></td>
            <td className="metric whitespace-nowrap">{log.status ? `${log.latency} ms` : '—'}</td>
            <td className="meta whitespace-nowrap">{log.createdAt.toISOString().slice(0, 19).replace('T', ' ')}</td>
          </tr>)}
        </Table>}
      <Pagination label="Request history pages" page={page}
        previous={page > 1 ? `${path}?range=${range}&page=${page - 1}` : null}
        next={hasNext ? `${path}?range=${range}&page=${page + 1}` : null} />
    </section>
  </div>;
}
