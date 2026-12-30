'use client'

interface Props {
    isCorrect: boolean
    word: string
    reading: string
    correctAnswer: string
    onNext: () => void
    kana?: string
    animeTag?: string | null
    dontKnow?: boolean
    exampleJp?: string | null
    exampleEn?: string | null
}

const CORRECT_MSGS = [
    "Nice! You got it!",
    "Nailed it!",
    "Perfect!",
    "That's it! Keep going!",
    "You knew that one!",
]
// Deterministic pick (by word) so the message doesn't change on re-render.
function pick<T>(arr: T[], seed: string) {
    let h = 0
    for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0
    return arr[h % arr.length]
}

export function FeedbackOverlay({ isCorrect, word, reading, correctAnswer, onNext, kana, animeTag, dontKnow, exampleJp, exampleEn }: Props) {
    const msg = isCorrect
        ? pick(CORRECT_MSGS, word)
        : dontKnow
            ? "No worries — here's the answer."
            : "Not quite — here's the answer. It'll come back for review."
    const accent = isCorrect ? '#30D158' : '#FF453A'
    const bg = isCorrect ? '#071f18' : '#1f0707'

    return (
        <>
            <style>{`
                @keyframes slide-up {
                    from { transform: translateY(100%); opacity: 0; }
                    to   { transform: translateY(0);    opacity: 1; }
                }
            `}</style>
            <div
                style={{
                    position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 100,
                    display: 'flex', flexDirection: 'column', alignItems: 'center',
                    background: bg,
                    borderTop: `2px solid ${accent}`,
                    padding: '20px 20px 40px',
                    animation: 'slide-up 0.22s cubic-bezier(0.34,1.56,0.64,1) both',
                }}
                onClick={onNext}
            >
                <div style={{ width: '100%', maxWidth: '480px' }}>
                    <div style={{ fontSize: '1.2rem', fontWeight: 600, color: accent, marginBottom: '8px' }}>
                        {msg}
                    </div>
                    <div style={{ fontSize: '0.95rem', color: 'rgba(235,235,245,0.6)', marginBottom: '6px', lineHeight: 1.6 }}>
                        <span style={{ color: '#FFFFFF', fontWeight: 700, fontSize: '1.15rem' }}>{word}</span>
                        {kana && <span style={{ color: 'rgba(235,235,245,0.75)' }}> {kana}</span>}
                        {reading && <span style={{ color: 'rgba(235,235,245,0.4)' }}> ({reading})</span>}
                        {' '}means{' '}
                        <span style={{ color: accent, fontWeight: 700 }}>{correctAnswer}</span>
                    </div>
                    {exampleJp && (
                        <div style={{
                            background: 'rgba(255,255,255,0.05)',
                            border: '1px solid rgba(255,255,255,0.1)',
                            borderRadius: '12px',
                            padding: '10px 14px',
                            marginBottom: '10px',
                        }}>
                            <div style={{ fontSize: '1rem', color: '#FFFFFF', lineHeight: 1.6 }}>{exampleJp}</div>
                            {exampleEn && (
                                <div style={{ fontSize: '0.85rem', color: 'rgba(235,235,245,0.55)', lineHeight: 1.5, marginTop: '2px' }}>{exampleEn}</div>
                            )}
                        </div>
                    )}
                    {animeTag && (
                        <div style={{ fontSize: '0.8rem', color: '#DA8FFF', marginBottom: '12px' }}>
                            You&apos;ll hear this in: {animeTag}
                        </div>
                    )}
                    <div style={{ marginBottom: '10px' }} />
                    <button
                        onClick={(e) => { e.stopPropagation(); onNext() }}
                        style={{
                            background: accent,
                            color: 'white',
                            border: 'none',
                            borderRadius: '12px',
                            padding: '13px 32px',
                            fontFamily: 'inherit',
                            fontSize: '1rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                            width: '100%',
                        }}
                    >
                        Continue
                    </button>
                    <p style={{ textAlign: 'center', fontSize: '0.72rem', color: 'rgba(235,235,245,0.3)', marginTop: '8px', marginBottom: 0 }}>
                        or press Space / Enter
                    </p>
                </div>
            </div>
        </>
    )
}
