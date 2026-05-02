import type { Metadata, Viewport } from 'next'
import { Geist, Geist_Mono } from 'next/font/google'
import { Analytics } from '@vercel/analytics/next'
import './globals.css'

const _geist = Geist({ subsets: ["latin"] })
const _geistMono = Geist_Mono({ subsets: ["latin"] })

export const metadata: Metadata = {
  title: 'NEXUS AI - Multi-Agent Support Intelligence',
  description: 'A hackathon-winning multi-agent AI system featuring reflexive self-critique, episodic memory, and predictive escalation for intelligent customer support resolution.',
  generator: 'v0.app',
  keywords: ['AI', 'multi-agent', 'support', 'hackathon', 'Vercel AI SDK', 'episodic memory', 'machine learning'],
  authors: [{ name: 'NEXUS AI Team' }],
  openGraph: {
    title: 'NEXUS AI - Multi-Agent Support Intelligence',
    description: 'Advanced AI-powered customer support with reflexive self-critique and episodic memory learning.',
    type: 'website',
  },
  icons: {
    icon: [
      {
        url: '/icon-light-32x32.png',
        media: '(prefers-color-scheme: light)',
      },
      {
        url: '/icon-dark-32x32.png',
        media: '(prefers-color-scheme: dark)',
      },
      {
        url: '/icon.svg',
        type: 'image/svg+xml',
      },
    ],
    apple: '/apple-icon.png',
  },
}

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#0f0f10' },
    { media: '(prefers-color-scheme: dark)', color: '#0f0f10' },
  ],
  width: 'device-width',
  initialScale: 1,
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" className="bg-background dark">
      <body className="font-sans antialiased min-h-screen bg-background text-foreground">
        {children}
        {process.env.NODE_ENV === 'production' && <Analytics />}
      </body>
    </html>
  )
}
