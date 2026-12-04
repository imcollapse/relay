import { githubEnabled } from '@/lib/auth';
import { SignInButton } from './auth-buttons';

export const dynamic = 'force-dynamic';

export default function LoginPage({ searchParams }: { searchParams: { error?: string } }) {
  return (
    <main className="mx-auto max-w-sm px-4 py-16">
      <h1 className="mb-4 text-2xl font-bold">Sign in to APIVault</h1>
      {searchParams.error && (
        <p role="alert" className="mb-4 text-sm text-red-700">Sign-in failed. Please try again.</p>
      )}
      {githubEnabled
        ? <SignInButton />
        : <p className="text-sm text-gray-600">GitHub sign-in is unavailable.</p>}
    </main>
  );
}
