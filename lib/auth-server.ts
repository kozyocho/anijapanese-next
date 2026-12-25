import { createClient } from '@/lib/supabase/server'

// Returns the Supabase Auth user id for the current request, or null
// when there is no signed-in user (guest mode). Never throws: API
// routes fall back to the guest id or return 401 based on null.
export async function getAuthUserId(): Promise<string | null> {
    try {
        const supabase = await createClient()
        const { data: { user } } = await supabase.auth.getUser()
        return user?.id ?? null
    } catch {
        return null
    }
}
