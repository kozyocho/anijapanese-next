import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'
import { getAuthUserId } from '@/lib/auth-server'
import { getExampleSentence } from '@/lib/example-sentences'

const GRADUATED_LEVEL = 7 // level 7 = graduated, never due again

interface VocabDetail {
    content_id: number
    japanese: string
    reading: string
    english: string
    category: string
    anime_tag: string | null
    frequency_score: number
}

interface SrsRow {
    content_id: number
    level: number
}

interface SessionItem {
    content_id: number
    japanese: string
    reading: string
    english: string
    category: string
    anime_tag: string | null
    frequency_score: number
    example_jp: string | null
    example_en: string | null
    isReview: boolean
    srsLevel: number
}

const adminClient = createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
)

const FREE_DAILY_NEW_LIMIT = 5

// Merge static example sentence / genre tag (lib/example-sentences.ts).
// DB anime_tag wins when present; the static tag fills the (common) nulls.
function enrich(detail: VocabDetail): Omit<SessionItem, 'isReview' | 'srsLevel'> {
    const ex = getExampleSentence(detail.japanese)
    return {
        ...detail,
        anime_tag: detail.anime_tag ?? ex?.anime_tag ?? null,
        example_jp: ex?.example_jp ?? null,
        example_en: ex?.example_en ?? null,
    }
}

export async function GET(req: NextRequest) {
    const { searchParams } = new URL(req.url)
    const authUserId = await getAuthUserId()
    const userId = authUserId ?? searchParams.get('userId')

    if (!userId) return NextResponse.json({ error: 'userId required' }, { status: 400 })

    // Fetch profile: premium status, JLPT level, study time
    const { data: profileRow, error: profileError } = await adminClient
        .from('profiles')
        .select('is_premium, jlpt_level, minutes_per_day')
        .eq('id', userId)
        .single()

    if (profileError && profileError.code !== 'PGRST116') {
        console.error('Session profile error:', profileError)
        return NextResponse.json({ error: 'session_unavailable', code: profileError.code }, { status: 503 })
    }
    const isPremium = profileRow?.is_premium ?? false
    // jlpt_level: 5=N5(easiest)→1=N1(hardest). Default N5 for new users.
    const userJlptLevel = profileRow?.jlpt_level ?? 5
    // Word count based on daily study time
    const minutesPerDay = profileRow?.minutes_per_day ?? 10
    const maxNewByTime = minutesPerDay <= 5 ? 5
        : minutesPerDay <= 10 ? 10
        : minutesPerDay <= 20 ? 15
        : 20

    // Count new words attempted today (for free-tier limit). A new word
    // counts once attempted, right or wrong: correct/incorrect attempts are
    // both registered in user_learned_contents by /api/answer. The SRS
    // check below also covers attempts recorded before that registration
    // existed (SRS row created today, word never registered as learned).
    const todayStart = new Date()
    todayStart.setHours(0, 0, 0, 0)
    const { data: learnedRowsAll } = await adminClient
        .from('user_learned_contents')
        .select('content_id, learned_at')
        .eq('user_id', userId)
    const learnedIds = new Set<number>((learnedRowsAll ?? []).map(r => r.content_id))
    const learnedToday = (learnedRowsAll ?? []).filter(
        r => new Date(r.learned_at) >= todayStart
    ).length

    const { data: srsRowsAll } = await adminClient
        .from('user_srs_progress')
        .select('content_id, created_at')
        .eq('user_id', userId)
    const srsIds = new Set<number>((srsRowsAll ?? []).map(r => r.content_id))
    const attemptedIncorrectToday = (srsRowsAll ?? []).filter(
        r => new Date(r.created_at) >= todayStart && !learnedIds.has(r.content_id)
    ).length

    const dailyNewUsed = learnedToday + attemptedIncorrectToday
    const dailyNewRemaining = isPremium ? 999 : Math.max(0, FREE_DAILY_NEW_LIMIT - dailyNewUsed)

    const requestedNew = parseInt(searchParams.get('new') ?? String(maxNewByTime))
    const newCount = Math.min(requestedNew, isPremium ? maxNewByTime : Math.min(dailyNewRemaining, maxNewByTime))

    const items: SessionItem[] = []
    const usedIds = new Set<number>()

    // ── 1. Due SRS reviews (up to 10) ─────────────────────────────
    const { data: dueRows } = await adminClient
        .from('user_srs_progress')
        .select('content_id, level')
        .eq('user_id', userId)
        .lt('level', GRADUATED_LEVEL)
        .lte('next_review_at', new Date().toISOString())
        .order('next_review_at', { ascending: true })
        .limit(10)

    const dueSrs: SrsRow[] = dueRows ?? []

    // Total reviews due (may exceed the 10 served per session) so the
    // dashboard can show the real backlog instead of a capped number.
    const { count: reviewDueTotal } = await adminClient
        .from('user_srs_progress')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', userId)
        .lt('level', GRADUATED_LEVEL)
        .lte('next_review_at', new Date().toISOString())
    const reviewDueCount = reviewDueTotal ?? dueSrs.length

    if (dueSrs.length > 0) {
        const ids = dueSrs.map(r => r.content_id)
        const { data: dueVocab } = await adminClient
            .from('content_vocabulary_details')
            .select('content_id, japanese, reading, english, category, anime_tag, frequency_score')
            .in('content_id', ids)

        const vocabMap = new Map<number, VocabDetail>()
        for (const v of dueVocab ?? []) vocabMap.set(v.content_id, v as VocabDetail)

        for (const srs of dueSrs) {
            const detail = vocabMap.get(srs.content_id)
            if (!detail) continue
            items.push({ ...enrich(detail), isReview: true, srsLevel: srs.level })
            usedIds.add(srs.content_id)
        }
    }

    // ── 2. New words (not in user_learned_contents) ───────────────
    const slotsNeeded = newCount
    if (slotsNeeded > 0) {
        // Exclude anything already introduced: learned words and every word
        // with an SRS row (attempted before, incl. answered wrong). Those
        // come back as reviews, never again as "new".
        const excludeIds = [...learnedIds, ...srsIds, ...Array.from(usedIds)]

        // Fetch new vocab: filter by user's JLPT level, ordered by frequency
        // jlpt_level >= userJlptLevel means: show words at user's level and easier
        // (5=N5/easiest, 1=N1/hardest — higher number = easier)
        // NOTE: jlpt_level lives on `contents`, not on
        // `content_vocabulary_details` — selecting/filtering it there fails
        // with 42703 (column does not exist) and breaks every session.
        const vocabColumns = 'content_id, japanese, reading, english, category, anime_tag, frequency_score'
        const vocabLimit = slotsNeeded + excludeIds.length + 10

        let allVocab: VocabDetail[] = []
        const filtered = await adminClient
            .from('content_vocabulary_details')
            .select(`${vocabColumns}, contents!inner(jlpt_level)`)
            .gte('contents.jlpt_level', userJlptLevel)
            .order('frequency_score', { ascending: false })
            .limit(vocabLimit)

        if (filtered.error) {
            console.warn('Session vocab JLPT filter unavailable, falling back:', filtered.error.code)
        } else {
            allVocab = (filtered.data ?? []) as unknown as VocabDetail[]
        }

        // Top up without the JLPT filter if it is unavailable or too narrow,
        // so a session never fails just because level data is missing.
        if (allVocab.length < slotsNeeded) {
            const fallback = await adminClient
                .from('content_vocabulary_details')
                .select(vocabColumns)
                .order('frequency_score', { ascending: false })
                .limit(vocabLimit)

            if (fallback.error) {
                if (allVocab.length === 0) {
                    console.error('Session vocab error:', fallback.error)
                    return NextResponse.json({ error: 'session_unavailable', code: fallback.error.code }, { status: 503 })
                }
            } else {
                const seen = new Set(allVocab.map(v => v.content_id))
                for (const v of fallback.data ?? []) {
                    if (!seen.has(v.content_id)) allVocab.push(v as unknown as VocabDetail)
                }
            }
        }
        let added = 0
        for (const v of allVocab ?? []) {
            if (added >= slotsNeeded) break
            if (excludeIds.includes(v.content_id)) continue

            const { contents: _contents, ...detail } = v as VocabDetail & { contents?: unknown }
            items.push({ ...enrich(detail), isReview: false, srsLevel: 0 })
            usedIds.add(v.content_id)
            added++
        }
    }

    if (items.length === 0) {
        return NextResponse.json({
            items: [],
            distractors: {},
            isPremium,
            dailyNewUsed,
            dailyNewLimit: isPremium ? null : FREE_DAILY_NEW_LIMIT,
            dailyNewRemaining: isPremium ? null : dailyNewRemaining,
            reviewDueCount,
        })
    }

    // ── 3. Distractors: 3 wrong english answers per item ──────────
    // Prefer same-category words (harder, more educational), fall back to global pool
    const { data: distPool } = await adminClient
        .from('content_vocabulary_details')
        .select('content_id, english, category')
        .not('content_id', 'in', `(${Array.from(usedIds).join(',')})`)
        .limit(300)

    const pool = distPool ?? []
    const distractors: Record<number, string[]> = {}

    for (const item of items) {
        const sameCategory = pool.filter(v => v.category === item.category && v.english !== item.english)
        const others = pool.filter(v => v.category !== item.category && v.english !== item.english)
        const shuffle = <T,>(arr: T[]) => [...arr].sort(() => Math.random() - 0.5)

        const picked: string[] = []
        for (const v of [...shuffle(sameCategory), ...shuffle(others)]) {
            if (picked.length >= 3) break
            if (!picked.includes(v.english)) picked.push(v.english)
        }
        distractors[item.content_id] = picked
    }

    // Shuffle session order (reviews interleaved with new words)
    const shuffled = items.sort(() => Math.random() - 0.5)

    return NextResponse.json({
        items: shuffled,
        distractors,
        isPremium,
        dailyNewUsed,
        dailyNewLimit: isPremium ? null : FREE_DAILY_NEW_LIMIT,
        dailyNewRemaining: isPremium ? null : dailyNewRemaining,
        reviewDueCount,
    })
}
