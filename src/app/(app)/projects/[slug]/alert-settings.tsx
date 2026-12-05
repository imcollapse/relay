'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { saveAlertPolicy } from '@/lib/actions';
import type { AlertPolicyInput } from '@/lib/monitoring/alerts';

const fields = [
  ['upstreamFailures', 'Upstream failures'],
  ['timeouts', 'Timeouts'],
  ['rateLimited', 'Rate-limit rejections'],
  ['cooldownMinutes', 'Cooldown (minutes)'],
] as const;

export default function AlertSettings({ projectId, policy }: { projectId: string; policy: AlertPolicyInput }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setMessage('');
    try {
      await saveAlertPolicy(projectId, {
        upstreamFailures: Number(data.get('upstreamFailures')),
        timeouts: Number(data.get('timeouts')),
        rateLimited: Number(data.get('rateLimited')),
        cooldownMinutes: Number(data.get('cooldownMinutes')),
      });
      setMessage('Alert settings saved.');
      router.refresh();
    } catch {
      setMessage('Could not save alert settings.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="space-y-3">
      <p className="text-xs text-gray-500">Thresholds count events in the current UTC hour. Set a threshold to 0 to disable it.</p>
      <div className="grid gap-2 sm:grid-cols-4">
        {fields.map(([name, label]) => (
          <label key={name} className="text-xs text-gray-700">
            {label}
            <input type="number" name={name} defaultValue={policy[name]} required
              min={name === 'cooldownMinutes' ? 1 : 0} max={name === 'cooldownMinutes' ? 1440 : 1000000}
              className="mt-1 block w-full rounded border px-2 py-1 text-sm" />
          </label>
        ))}
      </div>
      <button type="submit" disabled={busy} className="rounded bg-brand-600 px-3 py-2 text-sm text-white disabled:opacity-50">
        {busy ? 'Saving…' : 'Save thresholds'}
      </button>
      {message && <p role="status" className="text-sm text-gray-600">{message}</p>}
    </form>
  );
}
