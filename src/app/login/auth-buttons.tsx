'use client';

import { signIn, signOut } from 'next-auth/react';

export function SignInButton() {
  return (
    <button
      type="button"
      onClick={() => void signIn('github', { callbackUrl: '/dashboard' })}
      className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700"
    >
      Sign in with GitHub
    </button>
  );
}

export function SignOutButton() {
  return (
    <button
      type="button"
      onClick={() => void signOut({ callbackUrl: '/login' })}
      className="text-sm text-gray-500 hover:text-gray-900"
    >
      Sign out
    </button>
  );
}
