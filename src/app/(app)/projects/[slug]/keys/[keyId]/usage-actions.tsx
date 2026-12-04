'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { simulateUsage, revokeApiKey, rotateApiKey } from '@/lib/actions';

interface Props {
  apiKeyId: string;
  projectSlug: string;
  revoked: boolean;
  canSimulate: boolean;
  canRotate: boolean;
}

export default function UsageActions({ apiKeyId, projectSlug, revoked, canSimulate, canRotate }: Props) {
  const router = useRouter();
  const [simulating, setSimulating] = useState(false);
  const [revoking, setRevoking] = useState(false);

  const [error, setError] = useState('');
  const [rotating, setRotating] = useState(false);
  const [rotatedKey, setRotatedKey] = useState<string | null>(null);

  async function handleRotate() {
    if (!confirm('Rotate this key? The existing secret will stop working immediately.')) return;
    setRotating(true);
    setError('');
    try {
      const { fullKey } = await rotateApiKey(apiKeyId);
      setRotatedKey(fullKey);
      router.refresh();
    } catch {
      setError('Could not rotate this key.');
    } finally {
      setRotating(false);
    }
  }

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

  if (rotatedKey) {
    return (
      <div className="space-y-2 rounded-lg border border-brand-200 bg-brand-50 p-4">
        <p className="text-sm font-medium">Copy the replacement key now. It is shown once.</p>
        <code className="block break-all text-xs">{rotatedKey}</code>
        <button type="button" onClick={() => setRotatedKey(null)} className="text-sm text-brand-700">
          Done
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap gap-2">
      {canRotate && (
        <button
          type="button"
          onClick={handleRotate}
          disabled={rotating || revoking || simulating}
          className="rounded-lg border px-4 py-2 text-sm font-medium text-gray-700 disabled:opacity-50"
        >
          {rotating ? 'Rotating...' : 'Rotate Key'}
        </button>
      )}
      {canSimulate && !revoked && <button
        onClick={handleSimulate}
        disabled={simulating || rotating || revoking}
        className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
      >
        {simulating ? 'Simulating...' : 'Simulate Usage'}
      </button>}
      {!revoked && (
        <button
          onClick={handleRevoke}
          disabled={simulating || rotating || revoking}
          className="rounded-lg border border-red-200 px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
        >
          {revoking ? 'Revoking...' : 'Revoke Key'}
        </button>
      )}
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    </div>
  );
}
