'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowUpRight, BookOpen, Box, ChevronRight, Command, LayoutDashboard, Menu, PanelLeft, Plus, Search, User } from 'lucide-react';
import { docs } from '@/components/examples';
import { ThemeSwitcher } from '@/components/ui/theme';
import { Dialog } from '@/components/ui/dialog';
import { Button, Tooltip } from '@/components/ui/primitives';
import { SignOutButton } from '../login/auth-buttons';

type ProjectLink = { slug: string; name: string };

export default function Shell({ children, projects }: { projects: ProjectLink[]; children: ReactNode }) {
  const path = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [command, setCommand] = useState(false);
  const [query, setQuery] = useState('');
  const search = useRef<HTMLInputElement>(null);
  const accountMenu = useRef<HTMLDetailsElement>(null);
  const project = projects.find(({ slug }) => path === `/projects/${slug}` || path.startsWith(`/projects/${slug}/`));
  const closeCommand = () => { setCommand(false); setQuery(''); };

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setCommand((open) => !open);
      }
      if (event.key === 'Escape') setMobile(false);
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, []);

  const commands = [
    { label: 'Overview', href: '/dashboard' },
    { label: 'Create project', href: '/projects/new' },
    ...(project ? [
      { label: 'API keys', href: `/projects/${project.slug}#keys` },
      { label: 'Gateway routes', href: `/projects/${project.slug}#gateway` },
      { label: 'Analytics and monitoring', href: `/projects/${project.slug}#analytics` },
    ] : []),
    ...projects.map(({ slug, name }) => ({ label: name, href: `/projects/${slug}` })),
  ].filter(({ label }) => !query.trim() || label.toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <div className={`shell ${collapsed ? 'shell-collapsed' : ''}`}>
      <aside id="workspace-sidebar" className={`sidebar ${mobile ? 'sidebar-open' : ''}`}>
        <div className="sidebar-head">
          <Link href="/" className="wordmark">Relay</Link>
          <Button className="btn-icon desktop-toggle" title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} onClick={() => setCollapsed(!collapsed)}>
            <PanelLeft size={16} aria-hidden />
          </Button>
        </div>
        <div className="sidebar-body">
          <p className="eyebrow sidebar-label">Workspace</p>
          <nav aria-label="Workspace navigation">
            <Link onClick={() => setMobile(false)} href="/dashboard" aria-current={path === '/dashboard' ? 'page' : undefined} title="Overview">
              <LayoutDashboard size={16} aria-hidden /><span>Overview</span>
            </Link>
            <button type="button" title="Search workspace" onClick={() => { setMobile(false); setCommand(true); }}>
              <Search size={16} aria-hidden /><span>Search workspace</span><kbd>⌘ K</kbd>
            </button>
          </nav>
          <div className="sidebar-projects">
            <p className="eyebrow sidebar-label">Projects</p>
            <Link href="/projects/new" aria-label="New project" title="New project" onClick={() => setMobile(false)}><Plus size={15} aria-hidden /></Link>
          </div>
          <nav aria-label="Projects">
            {projects.slice(0, 30).map(({ slug, name }) => (
              <Link key={slug} href={`/projects/${slug}`} title={name} onClick={() => setMobile(false)}
                aria-current={project?.slug === slug ? 'page' : undefined}>
                <Box size={15} aria-hidden /><span>{name}</span>
              </Link>
            ))}
            {projects.length === 0 && <Link href="/projects/new" onClick={() => setMobile(false)} title="Create a project"><Plus size={15} aria-hidden /><span>Create a project</span></Link>}
          </nav>
        </div>
        <a href={docs} className="sidebar-footer" title="Documentation"><BookOpen size={15} aria-hidden /><span>Documentation</span><ArrowUpRight size={13} aria-hidden /></a>
      </aside>

      <div className="shell-body">
        <header className="workspace-bar">
          <Button className="btn-icon mobile-toggle" aria-label="Workspace menu" aria-expanded={mobile}
            aria-controls="workspace-sidebar" onClick={() => setMobile(!mobile)}><Menu size={18} aria-hidden /></Button>
          <nav className="breadcrumbs" aria-label="Breadcrumb">
            <Link href="/dashboard">Workspace</Link><ChevronRight size={13} aria-hidden />
            {project ? <Link href={`/projects/${project.slug}`} title={project.name}>{project.name}</Link>
              : <span>{path === '/projects/new' ? 'New project' : 'Overview'}</span>}
            {project && path.includes('/keys/') && <><ChevronRight size={13} aria-hidden /><span>API key</span></>}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <Tooltip text="Search · Ctrl/⌘ K">
              <Button className="btn-icon" aria-label="Open command palette"
                onClick={() => setCommand(true)}><Command size={16} aria-hidden /></Button>
            </Tooltip>
            <ThemeSwitcher />
            <details ref={accountMenu} className="disclosure" onKeyDown={(event) => {
              if (event.key === 'Escape' && accountMenu.current?.open) {
                accountMenu.current.open = false;
                accountMenu.current.querySelector('summary')?.focus();
              }
            }}>
              <summary className="btn btn-icon" aria-label="Account menu" title="Account"><User size={16} aria-hidden /></summary>
              <div className="popup"><SignOutButton /></div>
            </details>
          </div>
        </header>
        <main id="main" className="app-main">{children}</main>
      </div>
      <Dialog open={command} close={closeCommand} title="Search workspace">
        <div className="p-3">
          <label className="sr-only" htmlFor="command-search">Search projects and actions</label>
          <input id="command-search" ref={search} data-initial-focus placeholder="Search projects and actions…" value={query}
            onChange={(event) => setQuery(event.target.value)} className="w-full"
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown') { event.preventDefault(); search.current?.parentElement?.querySelector('a')?.focus(); }
              if (event.key === 'Enter') { event.preventDefault(); search.current?.parentElement?.querySelector('a')?.click(); }
            }} />
          <ul className="command-results" aria-label="Search results" onKeyDown={(event) => {
            if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
            event.preventDefault();
            const links = Array.from(event.currentTarget.querySelectorAll('a'));
            const index = links.indexOf(document.activeElement as HTMLAnchorElement);
            if (index === 0 && event.key === 'ArrowUp') search.current?.focus();
            else links[index + (event.key === 'ArrowDown' ? 1 : -1)]?.focus();
          }}>
            {commands.map(({ label, href }) => <li key={href}>
              <Link href={href} onClick={closeCommand}>{label}<ArrowUpRight size={14} aria-hidden /></Link>
            </li>)}
          </ul>
          {commands.length === 0 && <p role="status" className="empty">No matching projects or actions.</p>}
        </div>
      </Dialog>
    </div>
  );
}
