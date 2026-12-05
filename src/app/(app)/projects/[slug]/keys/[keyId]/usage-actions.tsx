'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { MoreHorizontal } from 'lucide-react';
import { deleteApiKey, revokeApiKey, rotateApiKey } from '@/lib/actions';
import { Confirm, Credential } from '@/components/ui/dialog';

const actions = {
  rotate: ['Rotate key', 'The current secret will stop working immediately. The key ID, settings, and usage history will be preserved.'],
  revoke: ['Revoke key', 'Requests using this key will be denied immediately. Its usage history will remain available.'],
  delete: ['Delete key', 'This permanently deletes this key and its usage history.'],
} as const;

export default function UsageActions({ apiKeyId, projectSlug, revoked, canRotate }: {
  apiKeyId: string; projectSlug: string; revoked: boolean; canRotate: boolean;
}) {
  const router = useRouter();
  const [selection, setSelection] = useState<keyof typeof actions | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [secret, setSecret] = useState<string | null>(null);

  async function execute() {
    if (!selection) return;
    setBusy(true);
    setError('');
    try {
      if (selection === 'rotate') {
        const result = await rotateApiKey(apiKeyId);
        setSecret(result.fullKey);
        router.refresh();
      } else if (selection === 'revoke') {
        await revokeApiKey(apiKeyId);
        router.refresh();
      } else {
        await deleteApiKey(apiKeyId);
        router.push(`/projects/${projectSlug}#keys`);
      }
    } catch {
      setError('Could not complete the key operation. Refresh and try again.');
    } finally {
      setBusy(false);
      setSelection(null);
    }
  }

  return <div>
    <details className="disclosure">
      <summary className="btn" aria-label="Key actions"><MoreHorizontal size={16} aria-hidden /> Key actions</summary>
      <div className="popup">
        {(Object.keys(actions) as (keyof typeof actions)[]).map((action) => {
          if ((action === 'rotate' && !canRotate) || (action === 'revoke' && revoked)) return null;
          return <button type="button" key={action} onClick={(event) => {
            event.currentTarget.closest('details')?.removeAttribute('open');
            setSelection(action);
          }}>{actions[action][0]}</button>;
        })}
      </div>
    </details>
    {error && <p className="error mt-2" role="alert">{error}</p>}
    {selection && <Confirm open cancel={() => setSelection(null)} title={actions[selection][0]} action={actions[selection][0]}
      busy={busy} confirm={() => void execute()}>{actions[selection][1]}</Confirm>}
    {secret && <Credential secret={secret} label="Replacement API key" done={() => setSecret(null)} />}
  </div>;
}
