'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/primitives';
import { useRouter } from 'next/navigation';
import { createProject } from '@/lib/actions';

export default function NewProjectPage() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setError(null);
    setSaving(true);
    try {
      const project = await createProject({ name, description });
      router.push(`/projects/${project.slug}`);
    } catch {
      setError('Failed to create project. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  return <div className="max-w-[590px] space-y-5">
    <div><h1 className="page-title">New project</h1>
      <p className="meta mt-2">Group the credentials, routes, and monitoring for one API.</p></div>
    <form onSubmit={handleSubmit} className="panel form-stack">
      <label>Project name<input type="text" value={name} onChange={(event) => setName(event.target.value)}
        maxLength={100} placeholder="Production API" required /></label>
      <label>Description <span className="meta">(optional)</span><textarea value={description}
        onChange={(event) => setDescription(event.target.value)} rows={3} maxLength={1000} /></label>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="flex gap-2">
        <Button tone="primary" type="submit" disabled={saving || !name.trim()}>{saving ? 'Creating…' : 'Create project'}</Button>
        <Link href="/dashboard" className="btn">Cancel</Link>
      </div>
    </form>
  </div>;
}
