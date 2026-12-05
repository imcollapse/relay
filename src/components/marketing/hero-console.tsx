'use client';

import * as Tabs from '@radix-ui/react-tabs';
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Activity, Box, ChevronDown, GitBranch, KeyRound, PanelTop, Pause, Play, Radio, Terminal } from 'lucide-react';
import { Badge } from '@/components/ui/primitives';
import { demoProjects, demoRanges, sampleTraffic, type DemoRange } from './demo-model';

function DemoPlot({ points, metric }: { points: ReturnType<typeof sampleTraffic>; metric: 'volume' | 'latency' }) {
  const [active, setActive] = useState<number | null>(null);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const values = points.map((item) => item[metric]);
  const maximum = Math.ceil(Math.max(...values) / 50) * 50;
  const coordinate = (index: number) => [index * 100 / (points.length - 1), 100 - values[index] * 100 / maximum];
  const line = values.map((_, index) => coordinate(index).join(',')).join(' ');
  const unit = metric === 'volume' ? ' requests' : ' ms';

  return <div className="demo-plot">
    <div className="demo-plot-axis" aria-hidden>{[maximum, Math.round(maximum / 2), 0].map((value) => <span key={value}>{value}</span>)}</div>
    <div className="demo-plot-area" role="group" aria-label={metric === 'volume' ? 'Sample request volume' : 'Sample average latency'}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
        <path d="M0 0H100 M0 50H100 M0 100H100" className="demo-plot-grid" vectorEffect="non-scaling-stroke" />
        <polygon points={`0,100 ${line} 100,100`} className="demo-plot-fill" />
        <polyline points={line} className="demo-plot-line" vectorEffect="non-scaling-stroke" />
      </svg>
      {points.map(({ label }, index) => {
        const [x, y] = coordinate(index);
        return <button key={index} type="button" className="demo-point" style={{ left: `${x}%`, top: `${y}%` }}
          aria-label={`${label}, ${values[index]}${unit}`} tabIndex={index === (active ?? 0) ? 0 : -1}
          ref={(node) => { buttons.current[index] = node; }}
          onPointerEnter={() => setActive(index)} onPointerLeave={() => {
            const focused = buttons.current.findIndex((button) => button === document.activeElement);
            setActive((current) => current === index ? (focused < 0 ? null : focused) : current);
          }}
          onFocus={() => setActive(index)}
          onBlur={() => setActive((current) => current === index ? null : current)}
          onClick={() => setActive(index)}
          onKeyDown={(event) => {
            if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
            event.preventDefault();
            const next = (index + (event.key === 'ArrowRight' ? 1 : -1) + points.length) % points.length;
            buttons.current[next]?.focus();
          }}>
          <span aria-hidden className="demo-point-mark" />
        </button>;
      })}
      {active !== null && <div className="demo-tooltip" role="tooltip"
        style={{ left: `clamp(46px, ${coordinate(active)[0]}%, calc(100% - 46px))`, top: `${coordinate(active)[1]}%` }}>
        {points[active].label}<strong>{values[active].toLocaleString('en-US')}{unit}</strong>
      </div>}
    </div>
    <div className="demo-plot-caption" aria-hidden><span>{points[0].label}</span><span>UTC</span><span>{points[points.length - 1].label}</span></div>
  </div>;
}

const views = [
  ['Traffic', Activity], ['Keys', KeyRound], ['Requests', Terminal],
] as const;

function ActivityRows({ project, ticks }: { project: typeof demoProjects[number]; ticks: number }) {
  const rows = [
    { status: ticks % 5 === 4 ? 429 : 200, ms: 42 + ticks * 3, method: project.method, route: project.route },
    { status: 200, ms: 58, method: 'GET', route: project.route },
    { status: 403, ms: 7, method: project.method, route: project.route },
  ];
  return <div className="console-events">
    {rows.map((row, index) => <div key={index === 0 ? `latest-${ticks}` : index} className="console-event" data-latest={index === 0 && ticks > 0 ? ticks : undefined}>
      <code>{row.method} /{row.route}</code><Badge tone={row.status === 200 ? 'success' : row.status === 429 ? 'warning' : 'error'}>{row.status}</Badge>
      <span className="meta">{row.status === 429 ? 'Quota reached' : `${row.ms} ms`}</span>
    </div>)}
  </div>;
}

export default function HeroConsole() {
  const frame = useRef<HTMLDivElement>(null);
  const [projectIndex, setProjectIndex] = useState(0);
  const [range, setRange] = useState<DemoRange>('24h');
  const [metric, setMetric] = useState<'volume' | 'latency'>('volume');
  const [stream, setStream] = useState(false);
  const [ticks, setTicks] = useState(0);
  const project = demoProjects[projectIndex];
  const points = sampleTraffic(projectIndex, range);
  const total = points.reduce((sum, point) => sum + point.volume, 0);
  const denied = (projectIndex + 1) * (demoRanges.indexOf(range) + 1) * 7;
  const successful = Math.round(total * (projectIndex === 0 ? .988 : .974));

  useEffect(() => {
    if (!stream) return;
    let played = 0;
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      setTicks((value) => value + 1);
      if (++played === 12) setStream(false);
    }, 1500);
    return () => window.clearInterval(timer);
  }, [stream]);

  function pointer(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== 'mouse' || !window.matchMedia('(min-width: 1100px) and (prefers-reduced-motion: no-preference)').matches) return;
    const box = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - box.left) / box.width - .5;
    const y = (event.clientY - box.top) / box.height - .5;
    frame.current?.style.setProperty('--demo-x', `${(x * 4).toFixed(1)}deg`);
    frame.current?.style.setProperty('--demo-y', `${(-y * 3).toFixed(1)}deg`);
  }

  return <div className="console-rig" data-stage>
    <div className="console-rear" aria-hidden />
    <div className="console-plane" ref={frame} onPointerMove={pointer} onPointerLeave={() => {
      frame.current?.style.removeProperty('--demo-x');
      frame.current?.style.removeProperty('--demo-y');
    }}>
      <section className="console-frame" aria-label="Interactive Relay console demo">
        <div className="console-title">
          <span><PanelTop size={15} aria-hidden /> Relay / Console</span>
          <span className="console-demo-label"><span aria-hidden /> Interactive demo</span>
        </div>
        <Tabs.Root defaultValue="Traffic" onValueChange={(view) => { if (view !== 'Requests') setStream(false); }} className="console-grid">
          <aside className="console-nav">
            <label className="console-select"><Box size={14} aria-hidden />
              <select aria-label="Demo project" value={projectIndex} onChange={(event) => { setProjectIndex(Number(event.target.value)); setTicks(0); }}>
                {demoProjects.map((item, index) => <option key={item.id} value={index}>{item.name}</option>)}
              </select>
              <ChevronDown size={11} aria-hidden />
            </label>
            <Tabs.List aria-label="Demo views" className="console-tabs">
              {views.map(([label, Icon]) => <Tabs.Trigger key={label} value={label}><Icon size={14} aria-hidden /><span>{label}</span></Tabs.Trigger>)}
            </Tabs.List>
            <div className="console-nav-foot"><GitBranch size={13} aria-hidden /> Sandbox</div>
          </aside>
          <div className="console-workspace">
            <Tabs.Content value="Traffic" className="console-content">
              <div className="console-section-head">
                <div><p className="eyebrow">Gateway / overview</p><h2>Request analytics</h2></div>
                <div className="demo-segment" role="group" aria-label="Demo date range">
                  {demoRanges.map((value) => <button key={value} type="button" onClick={() => setRange(value)}
                    aria-pressed={range === value}>{value}</button>)}
                </div>
              </div>
              <div className="console-metrics" key={project.id + range}>
                <div><span>Admitted</span><strong data-demo-total>{total.toLocaleString('en-US')}</strong></div>
                <div><span>Success rate</span><strong>{(successful / total * 100).toFixed(1)}%</strong></div>
                <div><span>Rate limited</span><strong>{denied}</strong></div>
              </div>
              <div className="console-chart-head">
                <span className="meta">Traffic by range</span>
                <div className="demo-segment compact" role="group" aria-label="Demo chart series">
                  <button type="button" aria-pressed={metric === 'volume'} onClick={() => setMetric('volume')}>Volume</button>
                  <button type="button" aria-pressed={metric === 'latency'} onClick={() => setMetric('latency')}>Latency</button>
                </div>
              </div>
              <DemoPlot key={project.id + range + metric} points={points} metric={metric} />
              <div className="console-log-line"><Radio size={13} aria-hidden />
                <code>{project.method} /{project.route}</code>
                <span className="ml-auto" aria-label="Sample response breakdown">
                  {successful.toLocaleString('en-US')} successful · {(total - successful).toLocaleString('en-US')} errors
                </span>
              </div>
            </Tabs.Content>
            <Tabs.Content value="Keys" className="console-content">
              <div className="console-section-head"><div><p className="eyebrow">Credentials</p><h2>Customer API keys</h2></div></div>
              <div className="mini-key"><KeyRound size={15} aria-hidden /><div><strong>{project.key}</strong><br /><code>demo_••••71a9</code></div><Badge tone="success">Active</Badge></div>
              <div className="mini-key"><KeyRound size={15} aria-hidden /><div><strong>Previous integration</strong><br /><code>demo_••••e152</code></div><Badge tone="warning">Revoked</Badge></div>
              <p className="meta mt-4">Sample keys show status and a masked identifier. Customer secrets are shown once when issued.</p>
              <a className="btn mt-4" href="#key-demo">Try key issuance</a>
            </Tabs.Content>
            <Tabs.Content value="Requests" className="console-content">
              <div className="console-section-head">
                <div><p className="eyebrow">Gateway / activity</p><h2>Request activity</h2></div>
                <button className="btn" type="button" aria-pressed={stream} onClick={() => setStream(!stream)}>
                  {stream ? <Pause size={13} aria-hidden /> : <Play size={13} aria-hidden />}{stream ? 'Pause' : 'Simulate live'}
                </button>
              </div>
              <ActivityRows project={project} ticks={ticks} />
              <p className="meta mt-4">Simulated events stay in this browser. No requests are sent to a gateway.</p>
            </Tabs.Content>
          </div>
        </Tabs.Root>
      </section>
    </div>
  </div>;
}
