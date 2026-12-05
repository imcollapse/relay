'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Plus } from 'lucide-react';
import { createApiKey } from '@/lib/actions';
import { Credential, Dialog } from '@/components/ui/dialog';
import { Button } from '@/components/ui/primitives';

export default function KeyManager({ projectId }: { projectId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [secret, setSecret] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const name = String(fields.get('name') ?? '').trim();
    const scopes = String(fields.get('scopes') ?? '').split(',').map((scope) => scope.trim()).filter(Boolean);
    const expiration = String(fields.get('expiration') ?? '');
    const expiresAt = expiration ? new Date(expiration) : null;
    if (!name || scopes.length > 50 || scopes.some((scope) => scope.length > 100)) {
      setError('Enter a name and up to 50 scopes of 100 characters each.');
      return;
    }
    if (expiresAt && (!Number.isFinite(+expiresAt) || +expiresAt <= Date.now())) {
      setError('Choose an expiration time in the future.');
      return;
    }

    setBusy(true);
    setError('');
    try {
      const result = await createApiKey({
        projectId, name, scopes, rateLimit: Number(fields.get('quota')), expiresAt: expiresAt?.toISOString(),
      });
      setOpen(false);
      setSecret(result.fullKey);
      router.refresh();
    } catch {
      setError('Could not create a key. Check the settings and try again.');
    } finally {
      setBusy(false);
    }
  }

  return <>
    <Button tone="primary" onClick={() => { setError(''); setOpen(true); }}><Plus size={15} aria-hidden /> Create API key</Button>
    <Dialog open={open} close={() => { if (!busy) setOpen(false); }} title="Create API key">
      <form onSubmit={submit} className="form-stack">
        <label>Key name<input name="name" required maxLength={100} placeholder="Production integration" /></label>
        <label>Scopes <span className="meta">(optional)</span><input name="scopes" maxLength={5100} placeholder="widgets:read, widgets:write" /></label>
        <div className="form-grid">
          <label>Requests per hour<input name="quota" type="number" min={1} max={2147483647} defaultValue={1000} required /></label>
          <label>Expires at <span className="meta">(local time)</span><input name="expiration" type="datetime-local" /></label>
        </div>
        {error && <p role="alert" className="error">{error}</p>}
        <div className="flex justify-end gap-2"><Button disabled={busy} onClick={() => setOpen(false)}>Cancel</Button>
          <Button type="submit" tone="primary" disabled={busy}>{busy ? 'Creating…' : 'Generate key'}</Button></div>
      </form>
    </Dialog>
    {secret && <Credential secret={secret} label="Customer API key" done={() => setSecret(null)} />}
  </>;
}
