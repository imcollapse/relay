'use client';

import { useState } from 'react';
import { Activity, ArrowRight, ArrowUpRight, Bell, Check, Copy, KeyRound, Lock, Radio, RotateCcw, Send, Server, Timer, Workflow } from 'lucide-react';
import { Badge, Button } from '@/components/ui/primitives';
import { docs } from '@/components/examples';
import { demoDecision, quota } from './demo-model';

const nodes = [
  ['Client', Send], ['Relay', Workflow], ['Authentication', Lock], ['Rate limit', Timer], ['Upstream API', Server],
] as const;

function GatewayLab() {
  const [used, setUsed] = useState(0);
  const [last, setLast] = useState<ReturnType<typeof demoDecision> | null>(null);
  const [sequence, setSequence] = useState(0);

  function send(authenticated: boolean) {
    const decision = demoDecision(used, authenticated);
    setUsed(decision.accepted);
    setLast(decision);
    setSequence((value) => value + 1);
  }

  return <article className="lab-card gateway-lab">
    <div className="lab-heading"><div className="lab-icon"><Workflow size={19} aria-hidden /></div><div>
      <h3>Follow a gateway request.</h3>
      <p>Relay verifies key scopes and takes quota before opening an outbound connection.</p>
    </div></div>
    <div className="pipeline-zone">
      <div className="pipeline" aria-label="Gateway request stages">
        {nodes.map(([label, Icon], index) => (
          <div className="pipeline-stage" key={label}
            data-state={!last ? 'idle' : index === last.reached && last.status !== 200 ? 'rejected' : index <= last.reached ? 'passed' : 'idle'}>
            {index > 0 && <span className="pipeline-wire" aria-hidden>
              {last && index <= last.reached && <i key={sequence} style={{ animationDelay: `${(index - 1) * 95}ms` }} />}
            </span>}
            <div className="pipeline-node"><Icon size={20} strokeWidth={1.55} aria-hidden /></div>
            <span>{label}</span>
          </div>
        ))}
      </div>
    </div>
    <div className="lab-quota">
      <div><span className="meta">Simulated hourly quota</span><strong data-demo-quota>{used} / {quota} used</strong></div>
      <div className="quota-track" role="meter" aria-label="Simulated quota consumed" aria-valuemin={0} aria-valuemax={quota} aria-valuenow={used}>
        {Array.from({ length: quota }, (_, index) => <span key={index} data-used={index < used} />)}
      </div>
    </div>
    <div className="lab-actions">
      <Button tone="primary" onClick={() => send(true)}>Send request <ArrowRight size={14} aria-hidden /></Button>
      <Button onClick={() => send(false)}>Try invalid key</Button>
      <Button className="btn-icon" aria-label="Reset demo quota" title="Reset demo quota" onClick={() => { setUsed(0); setLast(null); }}>
        <RotateCcw size={15} aria-hidden />
      </Button>
    </div>
    <div className="lab-response" role="status">
      {!last ? <span className="meta">Send three valid requests to fill the demo quota.</span> :
        <><Badge tone={last.status === 200 ? 'success' : 'warning'}>{last.status}</Badge>
          <code>{last.status === 200 ? 'OK · upstream reached' : last.status === 403 ? 'ACCESS_DENIED' : 'RATE_LIMITED · Retry-After'}</code></>}
    </div>
  </article>;
}

function KeyLab() {
  const [scope, setScope] = useState('widgets:read');
  const [issued, setIssued] = useState<{ value: string; scope: string } | null>(null);
  const [message, setMessage] = useState('');

  function issue() {
    const value = Array.from(crypto.getRandomValues(new Uint8Array(8)), (byte) => byte.toString(16).padStart(2, '0')).join('');
    setIssued({ scope: issued?.scope ?? scope, value: 'demo_' + value });
    setMessage(issued ? 'Rotated. The preceding sample key is invalid.' : 'Sample key issued.');
  }

  return <article id="key-demo" className="lab-card key-lab">
    <div className="lab-heading"><div className="lab-icon"><KeyRound size={19} aria-hidden /></div><div>
      <h3>Issue, scope, rotate.</h3>
      <p>Set permissions and replace a secret while keeping its key settings.</p>
    </div></div>
    <div className="key-lab-console">
      <label>Sample scope<select value={scope} disabled={!!issued} onChange={(event) => setScope(event.target.value)}>
        <option>widgets:read</option><option>widgets:write</option><option>events:ingest</option>
      </select></label>
      <div className="key-lab-value">
        <code>{issued?.value ?? 'demo_••••••••••••••••'}</code>
        <Button className="btn-icon" disabled={!issued} aria-label="Copy sample key" title="Copy sample key" onClick={async () => {
          if (!issued) return;
          try { await navigator.clipboard.writeText(issued.value); setMessage('Sample key copied.'); }
          catch { setMessage('Clipboard unavailable. Select the sample key to copy it.'); }
        }}>{message === 'Sample key copied.' ? <Check size={15} aria-hidden /> : <Copy size={15} aria-hidden />}</Button>
      </div>
      <div className="lab-actions"><Button tone="primary" onClick={issue}>{issued ? 'Rotate sample key' : 'Generate sample key'}</Button>
        {issued && <Button onClick={() => { setIssued(null); setMessage('Sample cleared.'); }}>Clear</Button>}
      </div>
      <p className="meta" role="status">{message || 'Sample credentials cannot authenticate with Relay.'}</p>
    </div>
  </article>;
}

function AlertLab() {
  const [threshold, setThreshold] = useState(2);
  const [timeouts, setTimeouts] = useState(0);
  return <article className="lab-card alert-lab">
    <div className="lab-heading"><div className="lab-icon"><Bell size={19} aria-hidden /></div><div>
      <h3>See a threshold turn into an alert.</h3>
      <p>Relay evaluates thresholds against recorded traffic in the current UTC hour.</p>
    </div></div>
    <div className="alert-lab-controls">
      <label>Timeout threshold<select value={threshold} onChange={(event) => setThreshold(Number(event.target.value))}>
        <option value="2">2 timeouts</option><option value="3">3 timeouts</option><option value="4">4 timeouts</option>
      </select></label>
      <Button onClick={() => setTimeouts((value) => value + 1)}>Simulate timeout</Button>
      <Button className="btn-icon" aria-label="Reset alert demo" title="Reset alert demo" onClick={() => setTimeouts(0)}>
        <RotateCcw size={14} aria-hidden />
      </Button>
    </div>
    <div className="alert-lab-result" role="status"><strong>{timeouts} observed</strong>
      {timeouts >= threshold ? <Badge tone="warning">Timeout threshold reached</Badge> : <Badge>Below threshold</Badge>}
    </div>
    <p className="meta">This demo evaluates immediately. Project alerts in Relay are traffic-driven and deduplicated.</p>
  </article>;
}

export default function DemoLab() {
  return <div className="relay-lab">
    <GatewayLab /><KeyLab /><AlertLab />
    <aside className="lab-card observability-lab">
      <div className="lab-heading"><div className="lab-icon"><Activity size={19} aria-hidden /></div><div>
        <h3>Account for every outcome.</h3>
        <p>Review real traffic by project, key, route, and HTTP method.</p>
      </div></div>
      <dl className="outcome-list">
        <div><dt><Radio size={14} aria-hidden /> Admitted</dt><dd>Passed the gateway quota check</dd></div>
        <div><dt><Check size={14} aria-hidden /> Completed</dt><dd>Response and timing recorded</dd></div>
        <div><dt><Timer size={14} aria-hidden /> Incomplete</dt><dd>Admission recorded without a completion</dd></div>
      </dl>
      <a href={`${docs}/observability.md`} className="lab-link">Read about telemetry <ArrowUpRight size={14} aria-hidden /></a>
    </aside>
  </div>;
}
