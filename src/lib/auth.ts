import { PrismaAdapter } from '@auth/prisma-adapter';
import { getServerSession, type NextAuthOptions } from 'next-auth';
import type { AdapterAccount } from 'next-auth/adapters';
import GitHub from 'next-auth/providers/github';
import { redirect } from 'next/navigation';
import { prisma } from './db';
import { logger } from './logger';

export const githubEnabled = Boolean(
  process.env.GITHUB_CLIENT_ID?.trim() && process.env.GITHUB_CLIENT_SECRET?.trim(),
);

export const authOptions: NextAuthOptions = {
  adapter: {
    ...PrismaAdapter(prisma),
    async linkAccount({ userId, type, provider, providerAccountId }: AdapterAccount) {
      // GitHub is used for identity only. No provider tokens are needed after login.
      await prisma.account.create({
        data: { userId, type, provider, providerAccountId },
        select: { id: true },
      });
    },
  },
  secret: process.env.NEXTAUTH_SECRET,
  providers: githubEnabled
    ? [GitHub({
      clientId: process.env.GITHUB_CLIENT_ID!,
      clientSecret: process.env.GITHUB_CLIENT_SECRET!,
    })]
    : [],
  session: { strategy: 'database' },
  pages: { signIn: '/login', error: '/login' },
  callbacks: {
    session({ session, user }) {
      if (session.user) session.user.id = user.id;
      return session;
    },
  },
  logger: {
    error: () => logger.error('Authentication request failed'),
    warn: () => logger.warn('Authentication configuration warning'),
    debug: () => {},
  },
};

export async function requireUserId() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect('/login');
  return session.user.id;
}
