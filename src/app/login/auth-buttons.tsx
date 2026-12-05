'use client';

import { useState } from 'react';
import { Github, LogOut } from 'lucide-react';
import { signIn, signOut } from 'next-auth/react';
import { Button } from '@/components/ui/primitives';

export function SignInButton() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  return <div className="space-y-2">
    <Button className="w-full" tone="primary" disabled={busy} onClick={async () => {
      setBusy(true);
      setError(false);
      try { await signIn('github', { callbackUrl: '/dashboard' }); }
      catch { setError(true); setBusy(false); }
    }}><Github size={16} aria-hidden />{busy ? 'Connecting to GitHub…' : 'Sign in with GitHub'}</Button>
    {error && <p className="error" role="alert">Could not connect to GitHub. Try again.</p>}
  </div>;
}

export function SignOutButton() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  return <>
    <Button disabled={busy} onClick={async () => {
      setBusy(true);
      setError(false);
      try { await signOut({ callbackUrl: '/login' }); }
      catch { setError(true); setBusy(false); }
    }}><LogOut size={15} aria-hidden /> {busy ? 'Signing out…' : 'Sign out'}</Button>
    {error && <p role="alert" className="error">Could not sign out.</p>}
  </>;
}
