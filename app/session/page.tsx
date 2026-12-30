'use client'

import { useEffect, useState, useCallback, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { WordCard } from '@/components/WordCard'
import { ChoiceGrid } from '@/components/ChoiceGrid'
import { FeedbackOverlay } from '@/components/FeedbackOverlay'
import { useGuest } from '@/lib/GuestProvider'
import { LoadingScreen } from '@/components/LoadingScreen'
import { speakJapanese, romajiToKana } from '@/lib/speech'

interface SessionItem {
    content_id: number
    japanese: string
    reading: string
    english: string
    category: string
    anime_tag: string | null
    example_jp?: string | null
    example_en?: string | null
    isReview: boolean
    srsLevel: number
}


export default function SessionPage() {
    const { guestId, refreshProfile } = useGuest()
    const router = useRouter()

    const [items, setItems] = useState<SessionItem[]>([])
    const [distractors, setDistractors] = useState<Record<number, string[]>>({})
    const [index, setIndex] = useState(0)
    const [feedback, setFeedback] = useState<{ isCorrect: boolean; dontKnow?: boolean } | null>(null)
    const [autoPlay, setAutoPlay] = useState(true)
    const [showReading, setShowReading] = useState(true)
    const [speaking, setSpeaking] = useState(false)
    const [results, setResults] = useState<{ correct: number; total: number }>({ correct: 0, total: 0 })
    const [done, setDone] = useState(false)
    const [loading, setLoading] = useState(true)
    const [sessionStart] = useState<number>(() => Date.now())
    const [shuffledChoices, setShuffledChoices] = useState<string[]>([])
    const [selectedChoice, setSelectedChoice] = useState<string | null>(null)
    const [isPremium, setIsPremium] = useState(true)
    const [limitReached, setLimitReached] = useState(false)
    const [loadError, setLoadError] = useState(false)
    const [saveError, setSaveError] = useState(false)
    // Guards against double-answering the same card (e.g. tapping a choice
    // after "I don't know", or fast double taps) before state updates land.
    const answeredRef = useRef(false)
    const autoPlayRef = useRef(true)
    useEffect(() => { autoPlayRef.current = autoPlay }, [autoPlay])

    // Restore audio/reading preferences
    useEffect(() => {
        try {
            setAutoPlay(localStorage.getItem('anijp_autoplay') !== 'off')
            setShowReading(localStorage.getItem('anijp_show_reading') !== 'off')
        } catch { /* private mode etc. */ }
    }, [])

    function toggleAutoPlay() {
        setAutoPlay(v => {
            try { localStorage.setItem('anijp_autoplay', v ? 'off' : 'on') } catch { }
            return !v
        })
    }
    function toggleReading() {
        setShowReading(v => {
            try { localStorage.setItem('anijp_show_reading', v ? 'off' : 'on') } catch { }
            return !v
        })
    }
    function playAudio() {
        if (!currentItem) return
        setSpeaking(true)
        speakJapanese(currentItem.japanese, currentItem.reading, () => setSpeaking(false))
    }

    // Load session — free users get the API-enforced daily limit (5 new words/day)
    useEffect(() => {
        if (!guestId) return
        let cancelled = false
        async function init() {
            let items: SessionItem[] | undefined, distractors: Record<number, string[]> | undefined, premium: boolean | undefined
            try {
                const sessionRes = await fetch(`/api/session?userId=${guestId}&new=10`)
                if (!sessionRes.ok) throw new Error(`session ${sessionRes.status}`)
                ;({ items, distractors, isPremium: premium } = await sessionRes.json())
            } catch (err) {
                console.error('Session load error:', err)
                if (!cancelled) { setLoadError(true); setLoading(false) }
                return
            }
            if (cancelled) return
            setIsPremium(premium ?? false)
            if (!items?.length) {
                if (premium) { router.push('/'); return }
                setLimitReached(true)
                setLoading(false)
                return
            }
            setItems(items)
            setDistractors(distractors ?? {})
            setLoading(false)
        }
        init()
        return () => { cancelled = true }
    }, [guestId, router])

    const currentItem = items[index]

    // Shuffle choices exactly once per item (when content_id changes)
    useEffect(() => {
        if (!currentItem) return
        const pool = [...(distractors[currentItem.content_id] ?? []), currentItem.english]
        // Fisher-Yates shuffle
        for (let i = pool.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [pool[i], pool[j]] = [pool[j], pool[i]]
        }
        setShuffledChoices(pool)
        setSelectedChoice(null)
        answeredRef.current = false
        if (autoPlayRef.current) {
            setSpeaking(true)
            speakJapanese(currentItem.japanese, currentItem.reading, () => setSpeaking(false))
        }
    }, [currentItem?.content_id]) // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => {
        if (feedback) {
            window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' })
        }
    }, [feedback])

    function handleSelect(choice: string) {
        if (selectedChoice || feedback || answeredRef.current || !currentItem) return
        setSelectedChoice(choice)
        handleAnswer(choice === currentItem.english)
    }

    function handleDontKnow() {
        if (selectedChoice || feedback || answeredRef.current || !currentItem) return
        // Mark as answered so ChoiceGrid disables and highlights the correct
        // answer; the sentinel never matches a real choice.
        setSelectedChoice('__dont_know__')
        handleAnswer(false, true)
    }

    const handleAnswer = useCallback(async (isCorrect: boolean, dontKnow = false) => {
        if (answeredRef.current) return
        answeredRef.current = true
        setFeedback({ isCorrect, dontKnow })
        // Count the result locally right away so the score never depends on
        // network timing or success.
        setResults(r => ({
            correct: r.correct + (isCorrect ? 1 : 0),
            total: r.total + 1,
        }))
        if (!guestId || !currentItem) return

        try {
            const res = await fetch('/api/answer', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    userId: guestId,
                    contentId: currentItem.content_id,
                    isCorrect,
                    isReview: currentItem.isReview,
                    srsLevel: currentItem.srsLevel,
                }),
            })
            if (!res.ok) throw new Error(`answer ${res.status}`)
        } catch (err) {
            console.error('Answer save error:', err)
            setSaveError(true)
        }
    }, [guestId, currentItem])

    const handleNext = useCallback(async () => {
        setFeedback(null)
        if (index + 1 >= items.length) {
            // Show the completion screen immediately; record the streak in
            // the background so a slow network doesn't delay it.
            setDone(true)
            if (guestId) {
                const durationSeconds = Math.round((Date.now() - sessionStart) / 1000)
                fetch('/api/streak', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        userId: guestId,
                        questionsAnswered: results.total,
                        durationSeconds,
                    }),
                })
                    .then(() => refreshProfile())
                    .catch(err => console.error('Streak save error:', err))
            }
        } else {
            setIndex(i => i + 1)
        }
    }, [index, items.length, guestId, results, feedback, refreshProfile, sessionStart])

    // Keyboard shortcuts: 1-4 to pick, Space/Enter to continue
    useEffect(() => {
        function onKey(e: KeyboardEvent) {
            if (e.key === ' ' || e.key === 'Enter') {
                if (feedback) { e.preventDefault(); handleNext() }
                return
            }
            const num = parseInt(e.key)
            if (num >= 1 && num <= shuffledChoices.length && !feedback && !selectedChoice) {
                handleSelect(shuffledChoices[num - 1])
            }
        }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
    }, [feedback, shuffledChoices, selectedChoice, handleNext]) // eslint-disable-line react-hooks/exhaustive-deps


    if (loading) {
        return <LoadingScreen message="Building your session..." />
    }

    if (loadError) {
        return (
            <div style={{ minHeight: '100dvh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
                <div style={{ maxWidth: '400px', width: '100%', textAlign: 'center' }}>
                    <div style={{ fontSize: '1.8rem', fontWeight: 700, marginBottom: '8px' }}>
                        Couldn&apos;t load your session
                    </div>
                    <div style={{ color: 'rgba(235,235,245,0.6)', marginBottom: '24px', lineHeight: 1.6 }}>
                        Something went wrong on our side. Your daily words are still there — please try again in a moment.
                    </div>
                    <button
                        onClick={() => window.location.reload()}
                        style={{
                            width: '100%', padding: '16px', marginBottom: '10px',
                            background: '#0A84FF',
                            border: 'none', borderRadius: '14px',
                            color: 'white', fontFamily: 'inherit',
                            fontSize: '1rem', fontWeight: 600, cursor: 'pointer',
                        }}
                    >
                        Try again
                    </button>
                    <button
                        onClick={() => router.push('/')}
                        style={{
                            width: '100%', padding: '14px',
                            background: 'transparent', border: '1.5px solid rgba(84,84,88,0.65)',
                            borderRadius: '14px', color: 'rgba(235,235,245,0.45)',
                            fontFamily: 'inherit', fontSize: '0.9rem', fontWeight: 600, cursor: 'pointer',
                        }}
                    >
                        Back to Home
                    </button>
                </div>
            </div>
        )
    }

    if (limitReached) {
        return (
            <div style={{ minHeight: '100dvh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
                <div style={{ maxWidth: '400px', width: '100%', textAlign: 'center' }}>
                    <div style={{ fontSize: '1.8rem', fontWeight: 700, marginBottom: '8px' }}>
                        Daily limit reached
                    </div>
                    <div style={{ color: 'rgba(235,235,245,0.6)', marginBottom: '24px', lineHeight: 1.6 }}>
                        You finished today&apos;s 5 free new words. Come back tomorrow — or go unlimited now.
                    </div>
                    <button
                        onClick={() => router.push('/upgrade')}
                        style={{
                            width: '100%', padding: '16px', marginBottom: '10px',
                            background: '#0A84FF',
                            border: 'none', borderRadius: '14px',
                            color: 'white', fontFamily: 'inherit',
                            fontSize: '1rem', fontWeight: 600, cursor: 'pointer',
                        }}
                    >
                        Unlock unlimited words →
                    </button>
                    <button
                        onClick={() => router.push('/')}
                        style={{
                            width: '100%', padding: '14px',
                            background: 'transparent', border: '1.5px solid rgba(84,84,88,0.65)',
                            borderRadius: '14px', color: 'rgba(235,235,245,0.45)',
                            fontFamily: 'inherit', fontSize: '0.9rem', fontWeight: 600, cursor: 'pointer',
                        }}
                    >
                        Back to Home
                    </button>
                </div>
            </div>
        )
    }

    if (done) {
        const acc = Math.round((results.correct / results.total) * 100)
        return (
            <div style={{ minHeight: '100dvh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
                <div style={{ maxWidth: '400px', width: '100%', textAlign: 'center' }}>
                    <div style={{ fontSize: '2rem', fontWeight: 700, marginBottom: '8px' }}>
                        Session Complete!
                    </div>
                    <div style={{ color: 'rgba(235,235,245,0.6)', marginBottom: '24px' }}>
                        {results.correct}/{results.total} correct · {acc}% accuracy
                    </div>
                    <div style={{
                        display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '24px',
                    }}>
                        <div style={{
                            background: 'rgba(48,209,88,0.1)', border: '1px solid rgba(48,209,88,0.2)',
                            borderRadius: '14px', padding: '16px',
                        }}>
                            <div style={{ fontSize: '1.8rem', fontWeight: 600, color: '#30D158' }}>{results.correct}</div>
                            <div style={{ fontSize: '0.75rem', color: 'rgba(235,235,245,0.6)' }}>Correct</div>
                        </div>
                        <div style={{
                            background: 'rgba(255,69,58,0.1)', border: '1px solid rgba(255,69,58,0.2)',
                            borderRadius: '14px', padding: '16px',
                        }}>
                            <div style={{ fontSize: '1.8rem', fontWeight: 600, color: '#FF453A' }}>{results.total - results.correct}</div>
                            <div style={{ fontSize: '0.75rem', color: 'rgba(235,235,245,0.6)' }}>Incorrect</div>
                        </div>
                    </div>
                    {isPremium && (
                        <button
                            onClick={() => { window.location.href = '/session' }}
                            style={{
                                width: '100%', padding: '16px', marginBottom: '10px',
                                background: '#0A84FF',
                                border: 'none', borderRadius: '14px',
                                color: 'white', fontFamily: 'inherit',
                                fontSize: '1rem', fontWeight: 600, cursor: 'pointer',
                            }}
                        >
                            Keep going — 10 more →
                        </button>
                    )}
                    <button
                        onClick={() => router.push('/')}
                        style={{
                            width: '100%', padding: '16px',
                            background: isPremium ? 'transparent' : '#0A84FF',
                            border: isPremium ? '1.5px solid rgba(84,84,88,0.65)' : 'none', borderRadius: '14px',
                            color: isPremium ? 'rgba(235,235,245,0.6)' : 'white', fontFamily: 'inherit',
                            fontSize: '1rem', fontWeight: 600, cursor: 'pointer',
                        }}
                    >
                        Back to Home
                    </button>
                    {!isPremium && (
                        <button
                            onClick={() => router.push('/upgrade')}
                            style={{
                                width: '100%', padding: '14px', marginTop: '10px',
                                background: 'rgba(10,132,255,0.12)',
                                border: '1px solid rgba(10,132,255,0.3)',
                                borderRadius: '14px', color: '#409CFF',
                                fontFamily: 'inherit', fontSize: '0.9rem', fontWeight: 700, cursor: 'pointer',
                            }}
                        >
                            Free plan: 5 new words/day — go unlimited →
                        </button>
                    )}
                </div>
            </div>
        )
    }

    if (!currentItem) return null



    return (
        <div style={{ minHeight: '100dvh', padding: '20px', maxWidth: '480px', margin: '0 auto', paddingBottom: feedback ? '260px' : '20px' }}>
            {/* Progress bar */}
            <div style={{ marginBottom: '20px' }}>
                <div style={{
                    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                    marginBottom: '8px',
                }}>
                    <button
                        onClick={() => router.push('/')}
                        style={{ background: 'none', border: 'none', color: 'rgba(235,235,245,0.45)', cursor: 'pointer', fontSize: '1.2rem' }}
                    >
                        ✕
                    </button>
                    <div style={{ fontSize: '0.85rem', color: 'rgba(235,235,245,0.45)', fontWeight: 600 }}>
                        {index + 1} / {items.length}
                    </div>
                    <div style={{ display: 'flex', gap: '6px' }}>
                        <button
                            onClick={toggleAutoPlay}
                            title={autoPlay ? 'Auto-play audio: on' : 'Auto-play audio: off'}
                            style={{
                                background: autoPlay ? 'rgba(10,132,255,0.15)' : 'transparent',
                                border: '1px solid rgba(84,84,88,0.65)', borderRadius: '99px',
                                color: autoPlay ? '#409CFF' : 'rgba(235,235,245,0.45)',
                                fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer',
                                fontFamily: 'inherit', padding: '4px 10px',
                            }}
                        >
                            {autoPlay ? '🔊 Auto' : '🔇 Auto'}
                        </button>
                        <button
                            onClick={toggleReading}
                            title={showReading ? 'Reading: shown' : 'Reading: hidden (recall practice)'}
                            style={{
                                background: showReading ? 'rgba(10,132,255,0.15)' : 'transparent',
                                border: '1px solid rgba(84,84,88,0.65)', borderRadius: '99px',
                                color: showReading ? '#409CFF' : 'rgba(235,235,245,0.45)',
                                fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer',
                                fontFamily: 'inherit', padding: '4px 10px',
                            }}
                        >
                            {showReading ? 'Reading on' : 'Reading off'}
                        </button>
                    </div>
                </div>
                <div style={{ height: '4px', background: 'rgba(84,84,88,0.5)', borderRadius: '99px' }}>
                    <div style={{
                        height: '100%', borderRadius: '99px',
                        background: '#0A84FF',
                        width: `${((index) / items.length) * 100}%`,
                        transition: 'width 0.3s ease',
                    }} />
                </div>
            </div>

            {/* Word card — key forces remount + fade on each new word */}
            <div key={currentItem.content_id} style={{ marginBottom: '16px', animation: 'fadeIn 0.25s ease both' }}>
                <style>{`@keyframes fadeIn { from{opacity:0;transform:translateY(6px)} to{opacity:1;transform:none} }`}</style>
                <WordCard
                    word={currentItem.japanese}
                    reading={currentItem.reading}
                    category={currentItem.category}
                    isReview={currentItem.isReview}
                    animeTag={currentItem.anime_tag}
                    hideReading={!showReading && !feedback}
                />
            </div>

            {/* Audio replay button */}
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '20px' }}>
                <button
                    onClick={playAudio}
                    style={{
                        background: speaking ? 'rgba(10,132,255,0.25)' : 'rgba(84,84,88,0.4)',
                        border: '1px solid rgba(84,84,88,0.65)',
                        borderRadius: '99px',
                        color: 'rgba(235,235,245,0.6)',
                        fontSize: '0.82rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                        fontFamily: 'inherit',
                        padding: '7px 18px',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                    }}
                >
                    {speaking ? '♪ Playing…' : 'Play audio again'}
                </button>
            </div>

            {/* Question */}
            <div style={{ textAlign: 'center', marginBottom: '16px', color: 'rgba(235,235,245,0.6)', fontSize: '0.9rem', fontWeight: 600 }}>
                What does this mean in English?
            </div>

            {/* Choices */}
            <ChoiceGrid
                choices={shuffledChoices}
                correctAnswer={currentItem.english}
                selected={selectedChoice}
                onSelect={handleSelect}
            />

            {/* Don't know button */}
            {!feedback && (
                <button
                    onClick={handleDontKnow}
                    style={{
                        marginTop: '16px',
                        width: '100%',
                        padding: '14px',
                        background: 'transparent',
                        border: '1.5px solid rgba(84,84,88,0.65)',
                        borderRadius: '14px',
                        color: 'rgba(235,235,245,0.45)',
                        fontFamily: 'inherit',
                        fontSize: '0.9rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                    }}
                >
                    I don't know
                </button>
            )}

            {saveError && (
                <div style={{
                    marginTop: '16px', padding: '12px 14px', borderRadius: '12px',
                    background: 'rgba(255,159,10,0.12)', border: '1px solid rgba(255,159,10,0.4)',
                    color: '#FF9F0A', fontSize: '0.85rem', fontWeight: 600, textAlign: 'center',
                }}>
                    Couldn&apos;t save that answer — check your connection. Your score here is still counted.
                </div>
            )}

            {/* Feedback overlay */}
            {feedback && (
                <FeedbackOverlay
                    isCorrect={feedback.isCorrect}
                    dontKnow={feedback.dontKnow}
                    word={currentItem.japanese}
                    reading={currentItem.reading}
                    kana={romajiToKana(currentItem.reading)}
                    animeTag={currentItem.anime_tag}
                    exampleJp={currentItem.example_jp}
                    exampleEn={currentItem.example_en}
                    correctAnswer={currentItem.english}
                    onNext={handleNext}
                />
            )}
        </div>
    )
}
