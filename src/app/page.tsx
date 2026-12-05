import Link from 'next/link';
import { ArrowDown, ArrowUpRight, Github, Menu, ShieldCheck } from 'lucide-react';
import { Code } from '@/components/ui/code';
import { ThemeSwitcher } from '@/components/ui/theme';
import { docs, github, gatewayExample, typescriptExample, validateExample } from '@/components/examples';
import HeroConsole from '@/components/marketing/hero-console';
import { LandingMotion } from '@/components/marketing/motion';
import { LazyLab } from '@/components/marketing/lazy-lab';
import './showcase.css';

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
      <LandingMotion />
      <div className="showcase-hero">
        <section className="marketing-width hero showcase-grid">
          <div className="hero-copy">
            <p className="eyebrow hero-label" data-stage><span aria-hidden /> API infrastructure</p>
            <h1><span data-stage>Infrastructure,</span><span data-stage>simplified.</span></h1>
            <p className="hero-description" data-stage>Manage, secure, and monitor your APIs from a single workspace.</p>
            <div className="flex flex-wrap gap-2" data-stage>
              <Link href="/dashboard" className="btn btn-primary">Get started <ArrowUpRight size={15} aria-hidden /></Link>
              <a href="#product" className="btn">Try the demos <ArrowDown size={14} aria-hidden /></a>
            </div>
          </div>
          <HeroConsole />
        </section>
      </div>

      <section className="marketing-width marketing-section lab-section" id="product">
        <header className="showcase-section-title" data-reveal>
          <div><p className="eyebrow">Interactive demos</p><h2>From key to request.</h2></div>
          <p>Try Relay’s request lifecycle, credentials, and monitoring with sample data that stays in this browser.</p>
        </header>
        <LazyLab />
      </section>

      <section id="integration" className="marketing-width marketing-section integration-section" data-reveal>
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
