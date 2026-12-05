import type { Metadata } from 'next';
import localFont from 'next/font/local';
import './globals.css';

const geist = localFont({ src: './fonts/geist.woff2', variable: '--font-geist', weight: '100 900', display: 'swap' });
const mono = localFont({ src: './fonts/geist-mono.woff2', variable: '--font-geist-mono', weight: '100 900', display: 'swap', preload: false });

export const metadata: Metadata = {
  title: { default: 'Relay | Infrastructure, simplified', template: '%s | Relay' },
  description: 'Manage, secure, and monitor your APIs from a single workspace.',
};

const restoreTheme = `try{const t=localStorage.getItem('relay-theme');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch{}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: restoreTheme }} /></head>
      <body className={`${geist.variable} ${mono.variable}`}>
        <a className="skip-link" href="#main">Skip to content</a>
        {children}
      </body>
    </html>
  );
}
