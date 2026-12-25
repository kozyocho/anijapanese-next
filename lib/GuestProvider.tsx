'use client'

import { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react'
import { createClient } from '@/lib/supabase/client'

interface GuestContextValue {
    guestId: string | null
    isLoading: boolean
    isSignedIn: boolean
    profile: { current_streak: number; is_guest: boolean; is_premium: boolean; plan_type: string; onboarding_completed_at: string | null } | null
    refreshProfile: () => Promise<void>
    signOut: () => Promise<void>
}

const GuestContext = createContext<GuestContextValue>({
    guestId: null,
    isLoading: true,
    isSignedIn: false,
    profile: null,
    refreshProfile: async () => { },
    signOut: async () => { },
})

export function useGuest() {
    return useContext(GuestContext)
}

export function GuestProvider({ children }: { children: React.ReactNode }) {
    // undefined = auth state not known yet, null = guest, string = Supabase user id
    const [authUserId, setAuthUserId] = useState<string | null | undefined>(undefined)
    const [guestId, setGuestId] = useState<string | null>(null)
    const [isLoading, setIsLoading] = useState(true)
    const [profile, setProfile] = useState<GuestContextValue['profile']>(null)
    const authUserIdRef = useRef<string | null | undefined>(undefined)
    authUserIdRef.current = authUserId

    const refreshProfile = useCallback(async () => {
        const id = authUserIdRef.current ?? (typeof window !== 'undefined' ? localStorage.getItem('anijp_guest_id') : null)
        if (!id) return
        const res = await fetch(`/api/profile?userId=${id}`)
        const { profile } = await res.json()
        if (profile) setProfile(profile)
    }, [])

    const signOut = useCallback(async () => {
        try {
            const supabase = createClient()
            await supabase.auth.signOut()
        } catch { /* ignore */ }
        // Full reload so state resets cleanly to guest mode
        window.location.href = '/'
    }, [])

    // Track Supabase Auth session
    useEffect(() => {
        const supabase = createClient()
        let cancelled = false

        supabase.auth.getSession().then(({ data }) => {
            if (!cancelled) setAuthUserId(data.session?.user?.id ?? null)
        }).catch(() => {
            if (!cancelled) setAuthUserId(null)
        })

        const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
            setAuthUserId(session?.user?.id ?? null)
        })

        return () => {
            cancelled = true
            subscription.unsubscribe()
        }
    }, [])

    useEffect(() => {
        if (authUserId === undefined) return

        async function init() {
            if (authUserId) {
                setGuestId(authUserId)
                // Ensure profile exists in DB for this Supabase Auth user
                try {
                    await fetch('/api/user/init', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ userId: authUserId }),
                    })
                } catch (e) {
                    console.error('User init error:', e)
                }
                await refreshProfile()
                setIsLoading(false)
                return
            }

            // Guest mode: get or create UUID
            let id = localStorage.getItem('anijp_guest_id')
            if (!id) {
                id = typeof crypto.randomUUID === 'function'
                    ? crypto.randomUUID()
                    : `${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`
                localStorage.setItem('anijp_guest_id', id)
            }

            // Always ensure the profile row exists (idempotent insert-if-missing).
            // Self-heals guests whose row was never created due to past failures.
            try {
                await fetch('/api/guest', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ guestId: id }),
                })
            } catch (e) {
                console.error('Guest init error:', e)
            }

            setGuestId(id)
            await refreshProfile()
            setIsLoading(false)
        }

        init()
    }, [authUserId, refreshProfile])

    return (
        <GuestContext.Provider value={{ guestId, isLoading, isSignedIn: !!authUserId, profile, refreshProfile, signOut }}>
            {children}
        </GuestContext.Provider>
    )
}
