'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useGuest } from '@/lib/GuestProvider'
import { useSale } from '@/lib/useSale'

type PlanType = 'monthly' | 'annual' | 'lifetime'

const PLANS = [
    {
        id: 'monthly' as PlanType,
        label: 'Monthly',
        price: '$4.99',
        per: '/month',
        badge: null as string | null,
        features: ['No daily cap on new words', 'All 1,149 words', 'Unlimited scene quiz sessions', 'SRS reviews included'],
    },
    {
        id: 'annual' as PlanType,
        label: 'Annual',
        price: '$29.99',
        per: '/year',
        badge: 'Most Popular',
        monthlyEquiv: '$2.50/mo',
        features: ['Everything in Monthly', 'About 50% cheaper than paying monthly'],
    },
    {
        id: 'lifetime' as PlanType,
        label: 'Lifetime',
        price: '$59.99',
        salePriceRaw: '$39.99',
        per: ' one-time',
        badge: null as string | null,
        features: ['Everything in Annual', 'Pay once, own forever', 'No subscription ever'],
    },
]

export default function UpgradePage() {
    const { guestId, profile, isSignedIn } = useGuest()
    const [buying, setBuying] = useState<PlanType | null>(null)
    const [loading, setLoading] = useState(false)
    const [errorMsg, setErrorMsg] = useState<string | null>(null)

    const isPremium = profile?.is_premium ?? false
    const planType = profile?.plan_type ?? null
    const sale = useSale()

    async function buy(planType: PlanType) {
        if (!guestId) return
        setErrorMsg(null)
        setBuying(planType)
        try {
            const res = await fetch('/api/stripe/checkout', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    planType,
                    useWelcomeOffer: sale.isActive && planType === 'lifetime',
                }),
            })
            const data = await res.json()
            if (data.url) { window.location.href = data.url; return }
            setErrorMsg(data.error ?? 'Something went wrong. Please try again.')
        } catch {
            setErrorMsg('Network error. Please check your connection and try again.')
        } finally {
            setBuying(null)
        }
    }

    async function handlePortal() {
        if (!guestId) return
        setErrorMsg(null)
        setLoading(true)
        try {
            const res = await fetch('/api/stripe/portal', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ userId: guestId }),
            })
            const data = await res.json()
            if (data.url) { window.location.href = data.url; return }
            setErrorMsg(data.error ?? 'Something went wrong. Please try again.')
        } catch {
            setErrorMsg('Network error. Please check your connection and try again.')
        } finally {
            setLoading(false)
        }
    }

    return (
        <div style={{ minHeight: '100dvh', padding: '0 20px 48px', maxWidth: '480px', margin: '0 auto' }}>
            {/* Header */}
            <div style={{ padding: '24px 0 0', display: 'flex', alignItems: 'center', gap: '12px' }}>
                <Link href="/" style={{ color: 'rgba(235,235,245,0.45)', textDecoration: 'none', fontSize: '0.9rem' }}>← Back</Link>
            </div>

            {/* Sale countdown banner */}
            {sale.isActive && !isPremium && (
                <div style={{
                    background: '#FF375F',
                    borderRadius: '14px', padding: '14px 18px',
                    margin: '16px 0 0', textAlign: 'center',
                }}>
                    <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'rgba(255,255,255,0.8)', marginBottom: '6px', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                        Welcome offer — Lifetime $39.99 expires in
                    </div>
                    <div style={{ fontFamily: 'monospace', fontSize: '2rem', fontWeight: 700, letterSpacing: '0.04em' }}>
                        {sale.hours}:{sale.minutes}:{sale.seconds}
                    </div>
                </div>
            )}

            <div style={{ textAlign: 'center', padding: '24px 0 24px' }}>
                <h1 style={{ fontSize: '1.8rem', fontWeight: 700, letterSpacing: '-0.02em', margin: '0 0 8px' }}>
                    AniJapanese Premium
                </h1>
                <p style={{ color: 'rgba(235,235,245,0.6)', fontSize: '0.95rem', margin: 0 }}>
                    Remove the daily limits on new words and scene quizzes.
                </p>
            </div>


            {/* Free vs Premium comparison */}
            <div style={{
                background: '#1C1C1E', border: '1px solid rgba(84,84,88,0.5)',
                borderRadius: '18px', padding: '20px', marginBottom: '12px',
            }}>
                <div style={{ fontWeight: 600, fontSize: '1rem', marginBottom: '4px' }}>Free vs Premium</div>
                <p style={{ color: 'rgba(235,235,245,0.6)', fontSize: '0.83rem', margin: '0 0 14px', lineHeight: 1.6 }}>
                    The Free plan needs no account and no credit card. Premium removes the daily limits below.
                </p>
                <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr 1fr', gap: '8px 10px', fontSize: '0.8rem' }}>
                    <div />
                    <div style={{ fontWeight: 700, color: 'rgba(235,235,245,0.6)' }}>Free</div>
                    <div style={{ fontWeight: 700, color: '#409CFF' }}>Premium</div>
                    {[
                        ['New words', '5 per day', 'No daily cap'],
                        ['Scene quizzes', '3 per day', 'Unlimited sessions (10 per session)'],
                        ['Example sentences & genre tags', 'Included', 'Included'],
                        ['SRS reviews', 'Included', 'Included'],
                        ['Account needed to start', 'No', 'Sign in to purchase'],
                    ].map(([label, free, premium]) => (
                        <div key={label} style={{ display: 'contents' }}>
                            <div style={{ color: 'rgba(235,235,245,0.85)', fontWeight: 600 }}>{label}</div>
                            <div style={{ color: 'rgba(235,235,245,0.6)' }}>{free}</div>
                            <div style={{ color: 'rgba(235,235,245,0.85)' }}>{premium}</div>
                        </div>
                    ))}
                </div>
            </div>

            {errorMsg && (
                <div style={{
                    padding: '12px 16px', margin: '0 0 16px', textAlign: 'center',
                    background: 'rgba(255,69,58,0.12)', border: '1px solid rgba(255,69,58,0.35)',
                    borderRadius: '12px', color: '#FF6961', fontSize: '0.85rem',
                }}>
                    {errorMsg}
                </div>
            )}

            {isPremium ? (
                <div>
                    <div style={{
                        padding: '20px', textAlign: 'center',
                        background: 'rgba(48,209,88,0.1)', border: '1px solid rgba(48,209,88,0.2)',
                        borderRadius: '14px', marginBottom: '12px',
                    }}>
                        <div style={{ color: '#30D158', fontWeight: 700, marginBottom: '4px' }}>
                            {planType === 'lifetime' ? 'Lifetime plan active'
                                : planType === 'annual' ? 'Annual plan active'
                                : planType === 'monthly' ? 'Monthly plan active'
                                : 'Premium active'}
                        </div>
                        <div style={{ fontSize: '0.8rem', color: 'rgba(235,235,245,0.6)' }}>
                            {planType === 'lifetime'
                                ? 'Paid once — yours forever. No subscription, nothing to cancel.'
                                : 'All premium features unlocked.'}
                        </div>
                    </div>
                    {planType !== 'lifetime' && (
                        <>
                            <button
                                onClick={handlePortal}
                                disabled={loading}
                                style={{
                                    display: 'block', width: '100%', padding: '16px',
                                    background: 'rgba(10,132,255,0.15)', border: '1px solid rgba(10,132,255,0.3)',
                                    borderRadius: '14px', color: '#409CFF',
                                    fontFamily: 'inherit', fontSize: '0.95rem', fontWeight: 600, cursor: 'pointer',
                                }}
                            >
                                {loading ? 'Opening…' : 'Manage subscription →'}
                            </button>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', margin: '14px 4px 0' }}>
                                {['Switch between Monthly / Annual', 'Update payment method', 'Cancel anytime — access lasts until the end of the paid period'].map((t, i) => (
                                    <div key={i} style={{ display: 'flex', gap: '8px', fontSize: '0.8rem', color: 'rgba(235,235,245,0.6)' }}>
                                        <span style={{ color: '#0A84FF', fontWeight: 600, flexShrink: 0 }}>✓</span>
                                        {t}
                                    </div>
                                ))}
                            </div>
                            <p style={{ textAlign: 'center', fontSize: '0.75rem', color: 'rgba(235,235,245,0.3)', margin: '16px 0 0' }}>
                                Handled securely by Stripe
                            </p>
                        </>
                    )}
                </div>
            ) : (
                <>
                    {PLANS.map(plan => {
                        const isAnnual = plan.id === 'annual'
                        const isLifetime = plan.id === 'lifetime'
                        const displayPrice = isLifetime && sale.isActive ? plan.salePriceRaw! : plan.price
                        const isBuying = buying === plan.id
                        const btnStyle: React.CSSProperties = {
                            display: 'block', width: '100%', padding: '14px',
                            background: isAnnual ? '#0A84FF' : 'rgba(10,132,255,0.15)',
                            boxShadow: isAnnual ? 'none' : 'none',
                            color: isAnnual ? 'white' : '#409CFF',
                            border: isAnnual ? 'none' : '1px solid rgba(10,132,255,0.3)',
                            borderRadius: '14px', fontFamily: 'inherit',
                            fontSize: '0.9rem', fontWeight: 600, cursor: 'pointer',
                            opacity: buying !== null && !isBuying ? 0.6 : 1,
                        }

                        return (
                            <div key={plan.id} style={{
                                background: isAnnual ? 'rgba(10,132,255,0.12)' : '#1C1C1E',
                                border: isAnnual ? '1.5px solid rgba(10,132,255,0.5)' : '1px solid rgba(84,84,88,0.5)',
                                borderRadius: '18px', padding: '22px 20px', marginBottom: '12px',
                            }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '14px' }}>
                                    <div>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '2px' }}>
                                            <span style={{ fontWeight: 600, fontSize: '1rem' }}>{plan.label}</span>
                                            {plan.badge && (
                                                <span style={{
                                                    fontSize: '0.65rem', fontWeight: 600,
                                                    background: '#0A84FF', color: 'white',
                                                    padding: '2px 8px', borderRadius: '99px',
                                                    textTransform: 'uppercase', letterSpacing: '0.04em',
                                                }}>{plan.badge}</span>
                                            )}
                                            {isLifetime && sale.isActive && (
                                                <span style={{
                                                    fontSize: '0.65rem', fontWeight: 600,
                                                    background: '#FF375F', color: 'white',
                                                    padding: '2px 8px', borderRadius: '99px',
                                                }}>Sale</span>
                                            )}
                                        </div>
                                        {'monthlyEquiv' in plan && (
                                            <div style={{ fontSize: '0.75rem', color: '#0A84FF', fontWeight: 600 }}>{plan.monthlyEquiv}</div>
                                        )}
                                    </div>
                                    <div style={{ textAlign: 'right' }}>
                                        {isLifetime && sale.isActive && (
                                            <div style={{ fontSize: '0.78rem', color: 'rgba(235,235,245,0.45)', textDecoration: 'line-through' }}>{plan.price}</div>
                                        )}
                                        <div style={{ display: 'flex', alignItems: 'baseline', gap: '2px' }}>
                                            <span style={{ fontSize: '1.6rem', fontWeight: 700 }}>{displayPrice}</span>
                                            <span style={{ fontSize: '0.75rem', color: 'rgba(235,235,245,0.45)' }}>{plan.per}</span>
                                        </div>
                                    </div>
                                </div>

                                <div style={{ display: 'flex', flexDirection: 'column', gap: '7px', marginBottom: '16px' }}>
                                    {plan.features.map((f, i) => (
                                        <div key={i} style={{ display: 'flex', gap: '8px', fontSize: '0.83rem', color: 'rgba(235,235,245,0.6)' }}>
                                            <span style={{ color: '#0A84FF', fontWeight: 600, flexShrink: 0 }}>✓</span>
                                            {f}
                                        </div>
                                    ))}
                                </div>

                                {isSignedIn ? (
                                    <button onClick={() => buy(plan.id)} disabled={buying !== null} style={btnStyle}>
                                        {isBuying ? 'Redirecting...' : `Get ${plan.label}`}
                                    </button>
                                ) : (
                                    <Link
                                        href="/login?next=%2Fupgrade"
                                        style={{ ...btnStyle, display: 'block', textDecoration: 'none', textAlign: 'center', boxSizing: 'border-box' }}
                                    >
                                        Get {plan.label}
                                    </Link>
                                )}
                            </div>
                        )
                    })}
                    <p style={{ textAlign: 'center', fontSize: '0.78rem', color: 'rgba(235,235,245,0.45)', margin: '8px 0 0', lineHeight: 1.7 }}>
                        Secure payment via Stripe. Monthly and Annual are subscriptions that renew
                        automatically; you can cancel anytime and keep access until the end of the
                        paid period. Lifetime is a one-time payment — no subscription, nothing to cancel.
                    </p>
                    <p style={{ textAlign: 'center', fontSize: '0.78rem', color: 'rgba(235,235,245,0.45)', margin: '8px 0 0', lineHeight: 1.7 }}>
                        Because this is a digital service, payments already made are in principle
                        non-refundable. If a technical issue prevents you from using the service,
                        please contact us — see the Terms for details.
                    </p>
                </>
            )}

            {/* Legal links */}
            <div style={{
                display: 'flex', justifyContent: 'center', gap: '18px', flexWrap: 'wrap',
                margin: '24px 0 0', fontSize: '0.78rem',
            }}>
                <Link href="/terms" style={{ color: 'rgba(235,235,245,0.45)', textDecoration: 'underline' }}>Terms of Service</Link>
                <Link href="/privacy" style={{ color: 'rgba(235,235,245,0.45)', textDecoration: 'underline' }}>Privacy Policy</Link>
                <Link href="/tokushoho" style={{ color: 'rgba(235,235,245,0.45)', textDecoration: 'underline' }}>Specified Commercial Transactions Act</Link>
            </div>
        </div>
    )
}
