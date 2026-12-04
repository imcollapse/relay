'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { simulateUsage, revokeApiKey } from '@/lib/actions';

interface Props {
  apiKeyId: string;
  projectSlug: string;
  revoked: boolean;
  canSimulate: boolean;
}

export default function UsageActions({ apiKeyId, projectSlug, revoked, canSimulate }: Props) {
  const router = useRouter();
  const [simulating, setSimulating] = useState(false);
  const [revoking, setRevoking] = useState(false);

  const [error, setError] = useState('');

  async function handleSimulate() {
    setSimulating(true);
    setError('');
    try {
      await simulateUsage(apiKeyId);
      router.refresh();
    } catch {
      setError('Could not simulate usage.');
    } finally {
      setSimulating(false);
    }
  }

  async function handleRevoke() {
    if (!confirm('Revoke this API key? This cannot be undone.')) return;
    setRevoking(true);
    setError('');
    try {
      await revokeApiKey(apiKeyId);
      router.push(`/projects/${projectSlug}`);
    } catch {
      setError('Could not revoke this key.');
    } finally {
      setRevoking(false);
    }
  }

  return (
    <div className="flex gap-2">
      {canSimulate && !revoked && <button
        onClick={handleSimulate}
        disabled={simulating || revoked}
        className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
      >
        {simulating ? 'Simulating...' : 'Simulate Usage'}
      </button>}
      {!revoked && (
        <button
          onClick={handleRevoke}
          disabled={revoking}
          className="rounded-lg border border-red-200 px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
        >
          {revoking ? 'Revoking...' : 'Revoke Key'}
        </button>
      )}
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    </div>
  );
}
