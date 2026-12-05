import Link from 'next/link';
import { Suspense } from 'react';
import { ArrowUpRight, Box, KeyRound, Plus } from 'lucide-react';
import { listProjects, getStats } from '@/lib/actions';
import { requestedAnalyticsRange } from '@/lib/analytics/range';
import { Empty, Table } from '@/components/ui/primitives';
import { docs } from '@/components/examples';
import AnalyticsPanel, { AnalyticsLoading } from '../analytics/panel';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Overview' };

export default async function DashboardPage({ searchParams }: { searchParams: { range?: string } }) {
  const range = requestedAnalyticsRange(searchParams.range);
  const [projects, stats] = await Promise.all([listProjects(), getStats()]);

  return <div className="space-y-5">
    <div className="workbench-head">
      <div><h1 className="page-title">Overview</h1><p className="meta mt-2">API traffic and project activity across your workspace.</p></div>
      <Link href="/projects/new" className="btn btn-primary"><Plus size={15} aria-hidden /> New project</Link>
    </div>
    <div className="overview-summary">
      <span><Box size={15} aria-hidden /> <strong>{stats.projectCount}</strong> Projects</span>
      <span><KeyRound size={15} aria-hidden /> <strong>{stats.activeKeyCount}</strong> Active API keys</span>
      <span><strong>{stats.keyCount}</strong> Total API keys</span>
    </div>
    <Suspense key={range} fallback={<AnalyticsLoading />}>
      <AnalyticsPanel range={range} path="/dashboard" />
    </Suspense>
    <section className="panel">
      <div className="panel-heading"><h2 className="section-title">Projects</h2><span className="meta">Recently updated</span></div>
      {projects.length === 0 ? <div className="p-4">
        <p className="mb-2 font-medium">Create your first project</p>
        <p className="meta mb-3">Issue a scoped API key, validate it from your service, then map a gateway route to begin collecting traffic.</p>
        <div className="flex flex-wrap gap-2"><Link href="/projects/new" className="btn btn-primary">Create project</Link>
          <a href={`${docs}/api-validation.md`} className="btn">Integration guide <ArrowUpRight size={14} aria-hidden /></a></div>
      </div> : <Table label="Project activity" columns={['Project', 'API keys', 'Last updated']}>
        {projects.map((project) => <tr key={project.id}>
          <td className="min-w-[130px] break-words"><Link className="font-semibold hover:underline" href={`/projects/${project.slug}`}>{project.name}</Link>
            {project.description && <p className="meta mt-1 line-clamp-1">{project.description}</p>}</td>
          <td className="metric">{project._count.apiKeys}</td>
          <td className="meta whitespace-nowrap">{project.updatedAt.toISOString().slice(0, 10)} UTC</td>
        </tr>)}
      </Table>}
    </section>
    {projects.length > 0 && <Empty>Project alerts are evaluated as gateway traffic arrives. Open a project to manage thresholds and review history.</Empty>}
  </div>;
}
