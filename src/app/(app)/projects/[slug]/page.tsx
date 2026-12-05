import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import { requestedAnalyticsRange, requestedPage } from '@/lib/analytics/range';
import { getProject } from '@/lib/actions';
import { maskKey } from '@/lib/keys';
import { Badge, Empty, Skeleton, Table } from '@/components/ui/primitives';
import AnalyticsPanel, { AnalyticsLoading } from '../../analytics/panel';
import ProjectAlerts from './project-alerts';
import KeyManager from './key-manager';
import ValidationServices from './validation-services';
import GatewayRoutes from './gateway-routes';
import ProjectSettings from './project-settings';

export const dynamic = 'force-dynamic';

export default async function ProjectDetailPage({ params, searchParams }: {
  params: { slug: string }; searchParams: { range?: string; alertPage?: string };
}) {
  const range = requestedAnalyticsRange(searchParams.range);
  const alertPage = requestedPage(searchParams.alertPage);
  const project = await getProject(params.slug);
  if (!project) notFound();
  const path = `/projects/${project.slug}`;
  const now = new Date();

  return <div className="space-y-5">
    <div className="workbench-head">
      <div><h1 className="page-title">{project.name}</h1>
        <p className="meta mt-2 break-words">{project.description || project.slug}</p></div>
      <KeyManager projectId={project.id} />
    </div>
    <nav className="project-nav" aria-label="Project sections">
      {[
        ['keys', 'API keys'], ['gateway', 'Gateway'], ['services', 'Service tokens'],
        ['analytics', 'Analytics'], ['monitoring', 'Monitoring'], ['settings', 'Settings'],
      ].map(([id, label]) => <a key={id} href={`#${id}`}>{label}</a>)}
    </nav>
    <section id="keys" className="panel">
      <div className="panel-heading"><h2 className="section-title">Customer API keys</h2><span className="meta">Authenticate requests to your APIs</span></div>
      {project.apiKeys.length === 0 ? <Empty>Create an API key to configure permissions, expiration, and hourly quota for a client.</Empty>
        : <Table label="Customer API keys" columns={['Key', 'Status', 'Hourly quota', 'Last used', 'Expires', 'Details']}>
          {project.apiKeys.map((key) => {
            const status = key.revokedAt ? 'Revoked' : key.expiresAt && key.expiresAt <= now ? 'Expired' : 'Active';
            return <tr key={key.id}>
              <td className="min-w-[145px] break-words"><strong className="font-semibold">{key.name}</strong><br />
                <code className="meta">{maskKey(key.prefix)}</code></td>
              <td><Badge tone={status === 'Active' ? 'success' : status === 'Expired' ? 'warning' : 'error'}>{status}</Badge></td>
              <td className="metric">{key.rateLimit.toLocaleString('en-US')}</td>
              <td className="meta whitespace-nowrap">{key.lastUsedAt?.toISOString().slice(0, 10) ?? 'Never'}</td>
              <td className="meta whitespace-nowrap">{key.expiresAt?.toISOString().slice(0, 10) ?? 'Never'}</td>
              <td><Link className="btn" href={`${path}/keys/${key.id}`}>Open<span className="sr-only"> {key.name}</span></Link></td>
            </tr>;
          })}
        </Table>}
    </section>
    <div id="gateway"><GatewayRoutes projectId={project.id} projectSlug={project.slug} routes={project.gatewayRoutes} /></div>
    <div id="services"><ValidationServices projectId={project.id} services={project.validationServices} /></div>
    <div id="analytics"><Suspense key={range} fallback={<AnalyticsLoading />}>
      <AnalyticsPanel range={range} path={path} project={project.slug} />
    </Suspense></div>
    <div id="monitoring"><Suspense key={alertPage} fallback={<Skeleton label="Loading alerts" />}>
      <ProjectAlerts projectId={project.id} slug={project.slug} page={alertPage} range={range} />
    </Suspense></div>
    <ProjectSettings projectId={project.id} name={project.name} description={project.description} />
  </div>;
}
