import { notFound } from 'next/navigation';
import Link from 'next/link';
import { Suspense } from 'react';
import { requestedAnalyticsRange, requestedPage } from '@/lib/analytics/range';
import AnalyticsPanel, { AnalyticsLoading } from '../../../../analytics/panel';
import { getApiKeyUsage } from '@/lib/actions';
import { maskKey } from '@/lib/keys';
import UsageActions from './usage-actions';

export const dynamic = 'force-dynamic';

interface Props {
  params: { slug: string; keyId: string };
  searchParams: { page?: string; range?: string };
}

export default async function KeyUsagePage({ params, searchParams }: Props) {
  const range = requestedAnalyticsRange(searchParams.range);
  const page = requestedPage(searchParams.page);
  const usage = await getApiKeyUsage(params.slug, params.keyId, page, range);
  if (!usage) notFound();

  const { apiKey, logs, hasNext } = usage;
  const path = `/projects/${params.slug}/keys/${params.keyId}`;
  const status = apiKey.revokedAt ? 'Revoked' : apiKey.expiresAt && apiKey.expiresAt <= new Date() ? 'Expired' : 'Active';

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{apiKey.name}</h1>
          <p className="mt-0.5 font-mono text-sm text-gray-400">{maskKey(apiKey.prefix)}</p>
        </div>
        <Link
          href={`/projects/${params.slug}`}
          className="rounded-lg border px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
        >
          Back to Project
        </Link>
      </div>

      <p className="rounded-lg border bg-white p-4 text-sm font-semibold text-gray-900">Status {status}</p>
      <Suspense key={range} fallback={<AnalyticsLoading />}>
        <AnalyticsPanel range={range} path={path} project={params.slug} apiKey={params.keyId} />
      </Suspense>

      {/* Actions */}
      <UsageActions apiKeyId={apiKey.id} projectSlug={params.slug} revoked={!!apiKey.revokedAt}
        canRotate={status === 'Active'} />

      {/* Usage logs */}
      <div className="rounded-lg border bg-white">
        <div className="border-b px-4 py-3 flex items-center justify-between">
          <h2 className="font-semibold text-gray-900">Recorded gateway requests</h2>
        </div>
        {logs.length === 0 ? (
          <div className="p-8 text-center text-sm text-gray-500">No usage recorded.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-gray-50">
                <tr>
                  <th className="px-4 py-3 font-medium text-gray-500">Method</th>
                  <th className="px-4 py-3 font-medium text-gray-500">Endpoint</th>
                  <th className="px-4 py-3 font-medium text-gray-500">Status</th>
                  <th className="px-4 py-3 font-medium text-gray-500">Latency</th>
                  <th className="px-4 py-3 font-medium text-gray-500">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {logs.map((log) => (
                  <tr key={log.id} className="hover:bg-gray-50">
                    <td className="px-4 py-2">
                      <span className="rounded bg-gray-100 px-1.5 py-0.5 text-xs font-mono font-medium text-gray-600">
                        {log.method}
                      </span>
                    </td>
                    <td className="px-4 py-2 font-mono text-xs text-gray-700">{log.endpoint}</td>
                    <td className="px-4 py-2">
                      <span className={`text-xs font-medium ${log.status < 400 ? 'text-green-600' : 'text-red-600'}`}>
                        {log.status || 'Incomplete'}
                      </span>
                    </td>
                    <td className="px-4 py-2 text-xs text-gray-500">{log.status ? `${log.latency} ms` : '—'}</td>
                    <td className="px-4 py-2 text-xs text-gray-400">
                      {log.createdAt.toISOString().replace('T', ' ').slice(0, 19) + ' UTC'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {(page > 1 || hasNext) && (
          <div className="flex items-center justify-between border-t px-4 py-3 text-sm">
            {page > 1 && <Link href={`${path}?range=${range}&page=${page - 1}`}>Previous</Link>}
            <span className="text-gray-500">Page {page}</span>
            {hasNext && <Link href={`${path}?range=${range}&page=${page + 1}`}>Next</Link>}
          </div>
        )}
      </div>
    </div>
  );
}
