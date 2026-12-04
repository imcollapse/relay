'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { createValidationService, revokeValidationService } from '@/lib/actions';

interface Props {
  projectId: string;
  services: { id: string; name: string }[];
}

export default function ValidationServices({ projectId, services }: Props) {
  const router = useRouter();
  const [name, setName] = useState('');
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const result = await createValidationService({ projectId, name });
      setToken(result.token);
      setName('');
      router.refresh();
    } catch {
      setError('Could not create a validation service.');
    } finally {
      setBusy(false);
    }
  }

  async function revoke(id: string) {
    if (!confirm('Revoke this validation service? Its token will stop working immediately.')) return;
    setBusy(true);
    setError('');
    try {
      await revokeValidationService(id);
      router.refresh();
    } catch {
      setError('Could not revoke the validation service.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-3 rounded-lg border bg-white p-4">
      <h2 className="font-semibold text-gray-900">Validation Services</h2>
      <p className="text-sm text-gray-600">Issue a token for an application server that validates keys in this project.</p>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      {token ? (
        <div className="space-y-2 rounded-lg border border-brand-200 bg-brand-50 p-3">
          <p className="text-sm font-medium">Copy this service token now. It is shown once.</p>
          <code className="block break-all text-xs">{token}</code>
          <button type="button" onClick={() => setToken(null)} className="text-sm text-brand-700">Done</button>
        </div>
      ) : (
        <>
          <form onSubmit={create} className="flex flex-wrap items-end gap-2">
            <label className="text-xs font-medium text-gray-500">
              Service name
              <input
                required
                maxLength={100}
                value={name}
                onChange={(event) => setName(event.target.value)}
                className="mt-1 block rounded-lg border px-3 py-1.5 text-sm"
              />
            </label>
            <button type="submit" disabled={busy || !name.trim()}
              className="rounded-lg bg-brand-600 px-4 py-1.5 text-sm font-medium text-white disabled:opacity-50">
              Create Service
            </button>
          </form>
          {services.length > 0 && (
            <ul className="divide-y border-t">
              {services.map((service) => (
                <li key={service.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                  <span className="break-all">{service.name}</span>
                  <button type="button" onClick={() => void revoke(service.id)} disabled={busy}
                    className="rounded border border-red-200 px-3 py-1 text-red-600 disabled:opacity-50">
                    Revoke
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
