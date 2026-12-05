'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { deleteProject, updateProjectProfile } from '@/lib/actions';
import { Button, Toast } from '@/components/ui/primitives';
import { Confirm } from '@/components/ui/dialog';

export default function ProjectSettings({ projectId, name, description }: {
  projectId: string; name: string; description: string | null;
}) {
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  return <section className="panel" id="settings">
    <div className="panel-heading"><h2 className="section-title">Project settings</h2></div>
    <form className="form-stack" onSubmit={async (event) => {
      event.preventDefault();
      const fields = new FormData(event.currentTarget);
      setBusy(true);
      setMessage('');
      try {
        await updateProjectProfile(projectId, {
          name: String(fields.get('name') ?? ''), description: String(fields.get('description') ?? ''),
        });
        setMessage('Project settings saved.');
        router.refresh();
      } catch { setMessage('Could not save project settings.'); }
      finally { setBusy(false); }
    }}>
      <div className="form-grid">
        <label>Name<input name="name" required maxLength={100} defaultValue={name} /></label>
        <label>Description<textarea name="description" maxLength={1000} rows={2} defaultValue={description ?? ''} /></label>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" tone="primary" disabled={busy}>Save settings</Button>
        <Button tone="danger" disabled={busy} onClick={() => { setMessage(''); setConfirm(true); }}>Delete project</Button>

      </div>
    </form>
    <Toast message={message} dismiss={() => setMessage('')} />
    <Confirm open={confirm} cancel={() => setConfirm(false)} title="Delete project" action="Delete project" busy={busy}
      confirm={async () => {
        setBusy(true);
        try { await deleteProject(projectId); router.push('/dashboard'); }
        catch { setMessage('Could not delete this project.'); }
        finally { setBusy(false); setConfirm(false); }
      }}>This permanently removes the project, its API keys, routes, and recorded activity.</Confirm>
  </section>;
}
