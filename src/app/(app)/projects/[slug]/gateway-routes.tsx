'use client';

import { useState, type FormEvent } from 'react';
import { Plus } from 'lucide-react';
import { Button, Badge, Empty, Table } from '@/components/ui/primitives';
import { Confirm, Dialog } from '@/components/ui/dialog';
import { Code } from '@/components/ui/code';
import { docs, gatewayExample } from '@/components/examples';
import { useRouter } from 'next/navigation';
import { deleteGatewayRoute, saveGatewayRoute } from '@/lib/actions';
import { gatewayMethods } from '@/lib/gateway/methods';

interface SavedRoute {
  id: string;
  name: string;
  method: string;
  upstreamUrl: string;
  requiredScopes: string;
  timeoutMs: number;
  maxRequestBytes: number;
  maxResponseBytes: number;
}

function scopeText(value: string) {
  try {
    const scopes: unknown = JSON.parse(value);
    return Array.isArray(scopes) ? scopes.join(', ') : '';
  } catch {
    return '';
  }
}

export default function GatewayRoutes({ projectId, projectSlug, routes }: {
  projectId: string; projectSlug: string; routes: SavedRoute[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [editing, setEditing] = useState<SavedRoute | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const exampleRoute = routes[0];
  const example = exampleRoute
    ? gatewayExample.replace('example-project', projectSlug).replace('/widgets?locale=en', `/${exampleRoute.name}`)
      .replace('curl ', `curl --request ${exampleRoute.method} `)
    : gatewayExample;
  const inputStyle = 'block w-full rounded border px-2 py-1 text-sm';

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    setError('');
    try {
      const method = gatewayMethods.find((item) => item === (editing?.method ?? data.get('method')));
      if (!method) throw new Error('Invalid method');
      await saveGatewayRoute(projectId, {
        name: String(data.get('name')),
        method,
        upstreamUrl: String(data.get('upstreamUrl')),
        requiredScopes: String(data.get('scopes')).split(',').map((scope) => scope.trim()).filter(Boolean),
        timeoutMs: Number(data.get('timeout')),
        maxRequestBytes: Number(data.get('requestBytes')),
        maxResponseBytes: Number(data.get('responseBytes')),
      });
      form.reset();
      setEditing(null);
      setOpen(false);
      router.refresh();
    } catch {
      setError('Could not save the route. Check the values and the deployment upstream allowlist.');
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    setBusy(true);
    setError('');
    try {
      await deleteGatewayRoute(id);
      if (editing?.id === id) setEditing(null);
      router.refresh();
    } catch {
      setError('Could not remove the route.');
    } finally {
      setRemoving(null);
      setBusy(false);
    }
  }

  return (
    <section className="panel">
      <div className="panel-heading">
        <h2 className="section-title">Gateway routes</h2>
        <Button onClick={() => { setEditing(null); setError(''); setOpen(true); }}><Plus size={14} aria-hidden /> Add route</Button>
      </div>
      <p className="meta px-4 py-3">Map an HTTP method and route to a fixed HTTPS URL. The deployment operator must approve the upstream hostname for this project.</p>
      {error && !open && <p role="alert" className="error mx-4">{error}</p>}
      {routes.length ? <Table label="Gateway routes" columns={['Route', 'Upstream', 'Timeout', 'Actions']}>
        {routes.map((route) => <tr key={route.id}>
          <td><Badge tone="info">{route.method}</Badge> <code className="text-xs">/{route.name}</code></td>
          <td><code className="break-all text-xs">{route.upstreamUrl}</code></td>
          <td className="metric whitespace-nowrap">{route.timeoutMs} ms</td>
          <td><div className="flex gap-2"><Button onClick={() => { setEditing(route); setError(''); setOpen(true); }}>Edit</Button>
            <Button tone="danger" onClick={() => { setRemoving(route.id); setError(''); }}>Remove</Button></div></td>
        </tr>)}
      </Table> : <Empty>No routes configured. Add a route after the operator approves an upstream for this project.</Empty>}
      <details className="border-t"><summary className="breakdown-summary">Gateway request example</summary>
        <div className="space-y-3 px-4 pb-4">
          {!exampleRoute && <p className="meta">Example request. Replace the project and route after saving a mapping.</p>}
          <Code name="Customer Bearer key" source={example} />
          <a href={`${docs}/gateway.md`} className="meta underline">Gateway and upstream allowlist guide</a>
        </div>
      </details>
      <Dialog open={open} close={() => { if (!busy) setOpen(false); }} title={editing ? 'Edit gateway route' : 'Add gateway route'}>
      <form key={editing?.id ?? 'new'} onSubmit={save} className="form-stack">
        <label>Route name
          <input name="name" className={inputStyle} defaultValue={editing?.name} maxLength={64}
            pattern={'[a-z0-9]+(?:\\x2d[a-z0-9]+)*'} readOnly={!!editing} required />
        </label>
        <label>Method
          <select name="method" defaultValue={editing?.method ?? 'GET'} disabled={!!editing} className={inputStyle}>
            {gatewayMethods.map((method) => <option key={method}>{method}</option>)}
          </select>
        </label>
        <label>Upstream HTTPS URL
          <input name="upstreamUrl" type="url" className={inputStyle} defaultValue={editing?.upstreamUrl}
            maxLength={2048} placeholder="https://api.example.com/widgets" required />
        </label>
        <label >Required scopes (comma-separated)
          <input name="scopes" className={inputStyle} maxLength={5100}
            defaultValue={editing ? scopeText(editing.requiredScopes) : ''} />
        </label>
        <label>Timeout (ms)
          <input name="timeout" type="number" className={inputStyle} defaultValue={editing?.timeoutMs ?? 5000}
            min={100} max={15000} required />
        </label>
        <label>Max request bytes
          <input name="requestBytes" type="number" className={inputStyle} defaultValue={editing?.maxRequestBytes ?? 262144}
            min={0} max={4194304} required />
        </label>
        <label>Max response bytes
          <input name="responseBytes" type="number" className={inputStyle} defaultValue={editing?.maxResponseBytes ?? 1048576}
            min={0} max={8388608} required />
        </label>
        {error && <p role="alert" className="error">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button disabled={busy} onClick={() => setOpen(false)}>Cancel</Button>
          <Button tone="primary" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save route'}</Button>
        </div>
      </form>
      </Dialog>
      <Confirm open={!!removing} cancel={() => setRemoving(null)} title="Remove gateway route" action="Remove route" busy={busy}
        confirm={() => { if (removing) void remove(removing); }}>Relay will stop forwarding requests through this method and route.</Confirm>
    </section>
  );
}
