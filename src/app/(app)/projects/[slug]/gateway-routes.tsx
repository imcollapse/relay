'use client';

import { useState, type FormEvent } from 'react';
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
  const [editing, setEditing] = useState<SavedRoute | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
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
      router.refresh();
    } catch {
      setError('Could not save the route. Check the values and the deployment upstream allowlist.');
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    if (!confirm('Remove this gateway route?')) return;
    setBusy(true);
    setError('');
    try {
      await deleteGatewayRoute(id);
      if (editing?.id === id) setEditing(null);
      router.refresh();
    } catch {
      setError('Could not remove the route.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-3 rounded-lg border bg-white p-4">
      <h2 className="font-semibold text-gray-900">Gateway Routes</h2>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      {routes.length > 0 && (
        <ul className="divide-y">
          {routes.map((route) => (
            <li key={route.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
              <span className="break-all">
                {route.method} /api/v1/gateway/{projectSlug}/{route.name}
              </span>
              <div className="space-x-3">
                <button type="button" className="text-brand-700" disabled={busy}
                  onClick={() => setEditing(route)}>Edit</button>
                <button type="button" className="text-red-600" disabled={busy}
                  onClick={() => void remove(route.id)}>Remove</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <form key={editing?.id ?? 'new'} onSubmit={save} className="grid gap-3 text-xs sm:grid-cols-3">
        <label>Route name
          <input name="name" className={inputStyle} defaultValue={editing?.name} maxLength={64}
            pattern="[a-z0-9]+(-[a-z0-9]+)*" readOnly={!!editing} required />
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
        <label className="sm:col-span-3">Required scopes (comma-separated)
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
        <div className="flex gap-3">
          <button type="submit" disabled={busy}
            className="rounded bg-brand-600 px-3 py-2 text-sm text-white disabled:opacity-50">
            {editing ? 'Save Changes' : 'Save Route'}
          </button>
          {editing && <button type="button" onClick={() => setEditing(null)} disabled={busy}>Cancel</button>}
        </div>
      </form>
    </section>
  );
}
