import type { Metadata, Viewport } from 'next'
import './globals.css'
import { GuestProvider } from '@/lib/GuestProvider'

export const metadata: Metadata = {
    title: 'AniJapanese — Learn Japanese Through Anime',
    description: 'Master anime vocabulary with spaced repetition. No textbooks, just words you\'ll actually hear.',
    keywords: ['japanese', 'anime', 'vocabulary', 'SRS', 'learning'],
}

export const viewport: Viewport = {
    width: 'device-width',
    initialScale: 1,
    themeColor: '#000000',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
    return (
        <html lang="en">
            <body style={{ background: '#000000', color: '#FFFFFF', minHeight: '100dvh' }}>
                <GuestProvider>{children}</GuestProvider>
                <script defer src="/_vercel/insights/script.js"></script>
            </body>
        </html>
    )
}
