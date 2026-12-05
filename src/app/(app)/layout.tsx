import { listProjects } from '@/lib/actions';
import Shell from './shell';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const projects = await listProjects();
  return <Shell projects={projects.map(({ name, slug }) => ({ name, slug }))}>{children}</Shell>;
}
