import type { Metadata } from 'next';
import { Plus_Jakarta_Sans, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sans',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'GitHub MCP Vercel',
  description:
    'Server MCP GitHub siap deploy ke Vercel dengan pengelolaan token aman melalui Environment Variables dan konsol pengujian JSON-RPC.',
  openGraph: {
    title: 'GitHub MCP Vercel',
    description:
      'Server MCP GitHub siap deploy ke Vercel dengan pengelolaan token aman melalui Environment Variables dan konsol pengujian JSON-RPC.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'GitHub MCP Vercel',
    description:
      'Server MCP GitHub siap deploy ke Vercel dengan pengelolaan token aman melalui Environment Variables dan konsol pengujian JSON-RPC.',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="id"
      className={`${plusJakartaSans.variable} ${jetbrainsMono.variable}`}
    >
      <body
        className="font-sans antialiased bg-slate-50 text-slate-900 selection:bg-slate-900 selection:text-white"
        suppressHydrationWarning
      >
        {children}
      </body>
    </html>
  );
}
