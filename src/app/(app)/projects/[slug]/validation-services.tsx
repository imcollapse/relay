'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Plus } from 'lucide-react';
import { createValidationService, revokeValidationService } from '@/lib/actions';
import { docs, validateExample } from '@/components/examples';
import { Code } from '@/components/ui/code';
import { Confirm, Credential, Dialog } from '@/components/ui/dialog';
import { Button, Empty, Table } from '@/components/ui/primitives';

export default function ValidationServices({ projectId, services }: {
  projectId: string; services: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get('name') ?? '').trim();
    if (!name) { setError('Enter a service name.'); return; }
    setBusy(true);
    setError('');
    try {
      const result = await createValidationService({ projectId, name });
      setOpen(false);
      setToken(result.token);
      router.refresh();
    } catch { setError('Could not create a validation token.'); }
    finally { setBusy(false); }
  }

  return <section className="panel">
    <div className="panel-heading"><h2 className="section-title">Validation service tokens</h2>
      <Button onClick={() => { setError(''); setOpen(true); }}><Plus size={14} aria-hidden /> Create service token</Button></div>
    <p className="meta px-4 py-3">Application servers use these project-scoped tokens to validate customer API keys. Store them in server-side configuration.</p>
    {error && !open && <p role="alert" className="error mx-4">{error}</p>}
    {services.length > 0 ? <Table label="Validation service tokens" columns={['Service', 'Permission', 'Action']}>
      {services.map((service) => <tr key={service.id}>
        <td className="break-words font-medium">{service.name}</td>
        <td className="meta">Validate keys in this project</td>
        <td><Button tone="danger" onClick={() => { setError(''); setRevoking(service.id); }}>Revoke</Button></td>
      </tr>)}
    </Table> : <Empty>No service tokens issued.</Empty>}
    <details className="border-t">
      <summary className="breakdown-summary">Validation API example</summary>
      <div className="space-y-3 px-4 pb-4"><Code name="POST /api/v1/validate" source={validateExample} />
        <a href={`${docs}/api-validation.md`} className="meta underline">Service authentication guide</a></div>
    </details>

    <Dialog open={open} close={() => { if (!busy) setOpen(false); }} title="Create validation service token">
      <form onSubmit={create} className="form-stack">
        <label>Service name<input name="name" required maxLength={100} placeholder="Production validator" /></label>
        {error && <p role="alert" className="error">{error}</p>}
        <div className="flex justify-end"><Button type="submit" tone="primary" disabled={busy}>{busy ? 'Creating…' : 'Generate token'}</Button></div>
      </form>
    </Dialog>
    <Confirm open={!!revoking} cancel={() => setRevoking(null)} title="Revoke service token" action="Revoke token" busy={busy}
      confirm={async () => {
        if (!revoking) return;
        setBusy(true);
        try { await revokeValidationService(revoking); router.refresh(); }
        catch { setError('Could not revoke the service token.'); }
        finally { setBusy(false); setRevoking(null); }
      }}>The application using this token will immediately lose access to Relay’s validation endpoint.</Confirm>
    {token && <Credential secret={token} label="Validation service token" done={() => setToken(null)} />}
  </section>;
}
