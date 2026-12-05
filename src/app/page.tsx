import Link from 'next/link';
import { Activity, ArrowDown, ArrowUpRight, GitBranch, Github, KeyRound, Menu, ShieldCheck, Workflow } from 'lucide-react';
import { Chart } from '@/components/ui/chart';
import { Code } from '@/components/ui/code';
import { Badge } from '@/components/ui/primitives';
import { ThemeSwitcher } from '@/components/ui/theme';
import { docs, github, gatewayExample, typescriptExample, validateExample } from '@/components/examples';

const capabilities = [
  [KeyRound, 'API keys & scopes', 'Issue scoped customer keys. Set expiration and quotas, rotate credentials, and keep a per-key usage history.'],
  [Workflow, 'Gateway & quotas', 'Route requests to approved HTTPS origins. PostgreSQL enforces one hourly quota per key across Relay replicas.'],
  [Activity, 'Analytics & alerts', 'See request outcomes, latency percentiles, and traffic-driven alerts scoped to each project.'],
] as const;

function Preview() {
  const demonstration = [65, 61, 79, 73, 105, 94, 118, 110, 163, 115, 137, 122, 149, 141, 179, 150, 170, 159, 194, 166, 185, 172, 214, 184];
  return <section className="landing-preview panel" aria-label="Relay dashboard demonstration">
    <div className="preview-top"><span><GitBranch size={14} aria-hidden /> relay / atlas-api</span><span>Demonstration data</span></div>
    <div className="preview-body">
      <div className="flex items-center justify-between gap-2"><h2 className="section-title">Overview</h2><Badge>Last 24h</Badge></div>
      <div className="preview-metrics">
        <div><span>Admitted</span><strong>{demonstration.reduce((total, value) => total + value, 0).toLocaleString('en-US')}</strong></div>
        <div><span>Success rate</span><strong>99.4%</strong></div>
        <div><span>p95 latency</span><strong>142 <small>ms</small></strong></div>
      </div>
      <Chart label="Request volume · UTC" points={demonstration.map((value, i) => ({ label: `${String(i).padStart(2, '0')}:00`, value }))} zeroBaseline />
      <div className="preview-log"><span className="font-mono text-xs">GET /widgets</span><Badge tone="success">200</Badge><span className="meta">42 ms</span></div>
      <div className="preview-log"><span className="font-mono text-xs">POST /events</span><Badge tone="warning">429</Badge><span className="meta">Quota reached</span></div>
    </div>
  </section>;
}

export default function LandingPage() {
  return <>
    <header className="marketing-header">
      <div className="marketing-width flex min-h-16 items-center justify-between gap-4">
        <Link href="/" className="wordmark">Relay</Link>
        <nav className="marketing-nav" aria-label="Product">
          <a href="#product">Product</a><a href="#integration">Integration</a><a href={docs}>Documentation</a>
        </nav>
        <div className="flex items-center gap-2">
          <a href={github} className="btn btn-icon marketing-desktop" aria-label="Relay on GitHub" title="GitHub"><Github size={16} aria-hidden /></a>
          <ThemeSwitcher />
          <Link href="/login" className="btn marketing-desktop">Sign in</Link>
          <Link href="/dashboard" className="btn btn-primary marketing-desktop">Get started <ArrowUpRight size={14} aria-hidden /></Link>
          <details className="disclosure marketing-mobile">
            <summary className="btn btn-icon" aria-label="Open navigation"><Menu size={18} aria-hidden /></summary>
            <nav className="popup" aria-label="Mobile product navigation">
              <a href="#product">Product</a><a href="#integration">Integration</a><a href={docs}>Documentation</a>
              <a href={github}>GitHub</a><Link href="/login">Sign in</Link><Link href="/dashboard">Get started</Link>
            </nav>
          </details>
        </div>
      </div>
    </header>

    <main id="main">
      <section className="marketing-width hero">
        <div className="hero-copy">
          <p className="eyebrow hero-label"><span aria-hidden /> API infrastructure</p>
          <h1>Infrastructure,<br />simplified.</h1>
          <p className="hero-description">Manage, secure, and monitor your APIs from a single workspace.</p>
          <div className="flex flex-wrap gap-2">
            <Link href="/dashboard" className="btn btn-primary">Get started <ArrowUpRight size={15} aria-hidden /></Link>
            <a href="#integration" className="btn">Explore the API <ArrowDown size={14} aria-hidden /></a>
          </div>
        </div>
        <Preview />
      </section>

      <div className="marketing-band" id="product">
        <section className="marketing-width marketing-section">
          <p className="eyebrow">Product</p>
          <h2>One workspace for your APIs.</h2>
          <div className="capabilities">
            {capabilities.map(([Icon, title, description]) => (
              <article key={title}><Icon size={20} aria-hidden /><h3>{title}</h3><p>{description}</p></article>
            ))}
          </div>
        </section>
      </div>

      <section id="integration" className="marketing-width marketing-section">
        <div className="integration-title">
          <div><p className="eyebrow">Integration</p><h2>Start with an HTTP request.</h2></div>
          <a href={docs} className="btn">Read documentation <ArrowUpRight size={14} aria-hidden /></a>
        </div>
        <div className="integration-grid">
          <div className="space-y-3"><h3 className="section-title">Validate a customer key</h3>
            <p className="meta">Use a project-scoped service token from your application server.</p>
            <Code name="Shell · Validation API v1" source={validateExample} />
            <h3 className="section-title">Call a configured gateway route</h3>
            <p className="meta">Send the customer key in the Authorization header.</p>
            <Code name="Shell · Gateway API v1" source={gatewayExample} />
          </div>
          <div className="space-y-3"><h3 className="section-title">Integrate in TypeScript</h3>
            <p className="meta">Copy Relay’s documented fetch helper into your application server.</p>
            <Code name="TypeScript · Server integration" source={typescriptExample} />
            <a className="meta inline-flex items-center gap-2" href={`${docs}/api-validation.md`}><ShieldCheck size={15} aria-hidden /> Service authentication guide <ArrowUpRight size={13} aria-hidden /></a>
          </div>
        </div>
      </section>
    </main>

    <footer className="marketing-footer"><div className="marketing-width flex flex-wrap items-center justify-between gap-4">
      <Link href="/" className="wordmark">Relay</Link>
      <nav className="meta flex gap-5" aria-label="Footer"><a href={docs}>Documentation</a><a href={github}>GitHub</a><Link href="/login">Sign in</Link></nav>
    </div></footer>
  </>;
}
