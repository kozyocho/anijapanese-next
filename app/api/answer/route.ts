import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { getAuthUserId } from '@/lib/auth-server'

// Level 1-6 intervals in days. Answering correctly at level 6 graduates
// the word (level 7): it leaves the review queue for good instead of
// coming back every 14 days forever. Existing rows are level 1-4, which
// map onto the first four intervals unchanged.
const SRS_INTERVALS = [1, 3, 7, 14, 30, 60]
const GRADUATED_LEVEL = 7

const adminClient = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
)

export async function POST(req: NextRequest) {
    const body = await req.json()
    const authUserId = await getAuthUserId()
    const userId = authUserId ?? body.userId
    const { contentId, isCorrect, isReview } = body
    if (!userId || !contentId) {
        return NextResponse.json({ error: 'userId and contentId required' }, { status: 400 })
    }

    // Validate contentId is a positive integer
    const contentIdNum = Number(contentId)
    if (!Number.isInteger(contentIdNum) || contentIdNum <= 0) {
        return NextResponse.json({ error: 'Invalid contentId' }, { status: 400 })
    }

    // Verify contentId exists in the vocabulary table
    const { data: vocabRow } = await adminClient
        .from('content_vocabulary_details')
        .select('content_id')
        .eq('content_id', contentIdNum)
        .single()
    if (!vocabRow) {
        return NextResponse.json({ error: 'Invalid contentId' }, { status: 400 })
    }

    // Read current SRS level from DB — never trust client-provided value
    const { data: existingSrs } = await adminClient
        .from('user_srs_progress')
        .select('level')
        .eq('user_id', userId)
        .eq('content_id', contentIdNum)
        .single()
    const currentLevel = existingSrs?.level ?? 0

    const now = new Date()

    if (isCorrect) {
        const newLevel = Math.min(currentLevel + 1, GRADUATED_LEVEL)
        const nextReview = new Date(now)
        if (newLevel >= GRADUATED_LEVEL) {
            // Graduated: park it far in the future; the session API also
            // excludes graduated rows from the due queue.
            nextReview.setDate(nextReview.getDate() + 3650)
        } else {
            nextReview.setDate(nextReview.getDate() + SRS_INTERVALS[newLevel - 1])
        }

        await adminClient.from('user_srs_progress').upsert({
            user_id: userId,
            content_id: contentIdNum,
            level: newLevel,
            next_review_at: nextReview.toISOString(),
            last_reviewed_at: now.toISOString(),
        }, { onConflict: 'user_id,content_id' })

    } else {
        // Drop two levels instead of resetting to 1: one slip shouldn't
        // erase months of progress. The word still comes back tomorrow
        // (or later today for a brand-new word, so it gets one same-day
        // retry while it's fresh — a new word answered correctly waits
        // until tomorrow instead).
        const newLevel = Math.max(1, currentLevel - 2)
        const nextReview = new Date(now)
        if (!isReview && currentLevel === 0) {
            nextReview.setHours(nextReview.getHours() + 4)
        } else {
            nextReview.setDate(nextReview.getDate() + 1)
        }

        await adminClient.from('user_srs_progress').upsert({
            user_id: userId,
            content_id: contentIdNum,
            level: newLevel,
            next_review_at: nextReview.toISOString(),
            last_reviewed_at: now.toISOString(),
        }, { onConflict: 'user_id,content_id' })
    }

    // A new word counts against the free daily limit once it has been
    // attempted, right or wrong. Registering it here (not only on correct
    // answers) keeps the limit honest and stops the same word reappearing
    // as "new" later the same day; it returns via SRS review instead.
    if (!isReview) {
        await adminClient.from('user_learned_contents').upsert({
            user_id: userId,
            content_id: contentIdNum,
        }, { onConflict: 'user_id,content_id' })
    }

    return NextResponse.json({ ok: true })
}
