'use client'

import { Suspense, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

function LoginForm() {
    const router = useRouter()
    const searchParams = useSearchParams()
    const rawNext = searchParams.get('next') ?? '/'
    const next = rawNext.startsWith('/') && !rawNext.startsWith('//') ? rawNext : '/'
    const authError = searchParams.get('error')

    const [email, setEmail] = useState('')
    const [busy, setBusy] = useState<'google' | 'email' | null>(null)
    const [message, setMessage] = useState<string | null>(
        authError ? 'Sign-in did not complete. Please try again.' : null
    )

    function callbackUrl() {
        return `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`
    }

    async function signInWithGoogle() {
        setBusy('google')
        setMessage(null)
        const supabase = createClient()
        const { error } = await supabase.auth.signInWithOAuth({
            provider: 'google',
            options: { redirectTo: callbackUrl() },
        })
        if (error) {
            setMessage('Google sign-in is not available right now. Please try again in a moment.')
            setBusy(null)
        }
        // On success the browser redirects to Google
    }

    async function signInWithEmail(e: React.FormEvent) {
        e.preventDefault()
        if (!email.trim()) return
        setBusy('email')
        setMessage(null)
        const supabase = createClient()
        const { error } = await supabase.auth.signInWithOtp({
            email: email.trim(),
            options: { emailRedirectTo: callbackUrl() },
        })
        setBusy(null)
        if (error) {
            setMessage('Could not send the sign-in link. Google sign-in above is the fastest way in.')
        } else {
            setMessage('Check your email for a sign-in link.')
        }
    }

    return (
        <div style={{ minHeight: '100dvh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
            <div style={{ textAlign: 'center', marginBottom: '32px' }}>
                <div style={{ fontSize: '1.5rem', fontWeight: 700, marginBottom: '6px' }}>
                    Save your progress
                </div>
                <div style={{ color: 'rgba(235,235,245,0.6)', fontSize: '0.9rem' }}>
                    Your streak won&apos;t be lost
                </div>
            </div>

            <div style={{
                width: '100%', maxWidth: '360px',
                background: '#1C1C1E', border: '1px solid rgba(84,84,88,0.6)',
                borderRadius: '16px', padding: '24px',
            }}>
                <button
                    onClick={signInWithGoogle}
                    disabled={busy !== null}
                    style={{
                        display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px',
                        width: '100%', padding: '14px',
                        background: '#FFFFFF', border: 'none', borderRadius: '12px',
                        color: '#1C1C1E', fontFamily: 'inherit',
                        fontSize: '0.95rem', fontWeight: 600,
                        cursor: busy !== null ? 'default' : 'pointer',
                        opacity: busy !== null && busy !== 'google' ? 0.6 : 1,
                    }}
                >
                    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
                        <path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 8 3l5.7-5.7C34.3 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.6-.4-3.9z"/>
                        <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 8 3l5.7-5.7C34.3 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/>
                        <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/>
                        <path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C36.9 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z"/>
                    </svg>
                    {busy === 'google' ? 'Redirecting...' : 'Continue with Google'}
                </button>

                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', margin: '20px 0' }}>
                    <div style={{ flex: 1, height: '1px', background: 'rgba(84,84,88,0.6)' }} />
                    <span style={{ fontSize: '0.78rem', color: 'rgba(235,235,245,0.45)' }}>or</span>
                    <div style={{ flex: 1, height: '1px', background: 'rgba(84,84,88,0.6)' }} />
                </div>

                <form onSubmit={signInWithEmail}>
                    <input
                        type="email"
                        value={email}
                        onChange={e => setEmail(e.target.value)}
                        placeholder="Email address"
                        autoComplete="email"
                        style={{
                            width: '100%', padding: '13px 14px', boxSizing: 'border-box',
                            background: '#2C2C2E', border: '1px solid rgba(84,84,88,0.65)',
                            borderRadius: '12px', color: '#FFFFFF',
                            fontFamily: 'inherit', fontSize: '0.92rem', outline: 'none',
                            marginBottom: '10px',
                        }}
                    />
                    <button
                        type="submit"
                        disabled={busy !== null || !email.trim()}
                        style={{
                            width: '100%', padding: '13px',
                            background: 'rgba(10,132,255,0.15)', border: '1px solid rgba(10,132,255,0.3)',
                            borderRadius: '12px', color: '#409CFF',
                            fontFamily: 'inherit', fontSize: '0.92rem', fontWeight: 600,
                            cursor: busy !== null || !email.trim() ? 'default' : 'pointer',
                            opacity: !email.trim() ? 0.6 : 1,
                        }}
                    >
                        {busy === 'email' ? 'Sending...' : 'Email me a sign-in link'}
                    </button>
                </form>

                {message && (
                    <p style={{ margin: '16px 0 0', fontSize: '0.85rem', lineHeight: 1.5, color: 'rgba(235,235,245,0.75)', textAlign: 'center' }}>
                        {message}
                    </p>
                )}
            </div>

            <button
                onClick={() => router.push('/')}
                style={{
                    marginTop: '20px',
                    padding: '12px 20px',
                    background: 'none',
                    border: 'none',
                    color: 'rgba(235,235,245,0.45)',
                    fontFamily: 'inherit',
                    fontSize: '0.9rem',
                    cursor: 'pointer',
                    textDecoration: 'underline',
                }}
            >
                Continue as guest
            </button>
        </div>
    )
}

export default function LoginPage() {
    return (
        <Suspense fallback={null}>
            <LoginForm />
        </Suspense>
    )
}
