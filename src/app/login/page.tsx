import Link from 'next/link';
import { githubEnabled } from '@/lib/auth';
import { ThemeSwitcher } from '@/components/ui/theme';
import { SignInButton } from './auth-buttons';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Sign in' };

export default function LoginPage({ searchParams }: { searchParams: { error?: string } }) {
  return <>
    <header className="marketing-header">
      <div className="marketing-width flex min-h-16 items-center justify-between">
        <Link href="/" className="wordmark">Relay</Link><ThemeSwitcher />
      </div>
    </header>
    <main id="main" className="mx-auto mt-16 w-[calc(100%-32px)] max-w-[390px]">
      <section className="panel space-y-4 p-6">
        <h1 className="page-title">Sign in to Relay</h1>
        <p className="meta">Access your projects, API keys, and gateway activity.</p>
        {searchParams.error && <p role="alert" className="error">Sign-in failed. Please try again.</p>}
        {githubEnabled ? <SignInButton /> : <p role="status" className="meta">GitHub sign-in is unavailable for this deployment.</p>}
      </section>
    </main>
  </>;
}
