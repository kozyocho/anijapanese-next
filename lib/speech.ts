// Shared Japanese text-to-speech.
//
// Word/scene data stores readings in romaji (e.g. "kuru" for 来る).
// Feeding the kanji surface form to speechSynthesis lets the browser
// guess the reading, which is sometimes wrong (来る -> "kitaru").
// So when a romaji reading is available we convert it to hiragana and
// speak that instead; the reading in the data is authoritative.

const SYLLABLES: Record<string, string> = {
    kya: 'きゃ', kyu: 'きゅ', kyo: 'きょ',
    sha: 'しゃ', shu: 'しゅ', sho: 'しょ',
    cha: 'ちゃ', chu: 'ちゅ', cho: 'ちょ',
    nya: 'にゃ', nyu: 'にゅ', nyo: 'にょ',
    hya: 'ひゃ', hyu: 'ひゅ', hyo: 'ひょ',
    mya: 'みゃ', myu: 'みゅ', myo: 'みょ',
    rya: 'りゃ', ryu: 'りゅ', ryo: 'りょ',
    gya: 'ぎゃ', gyu: 'ぎゅ', gyo: 'ぎょ',
    ja: 'じゃ', ju: 'じゅ', jo: 'じょ',
    jya: 'じゃ', jyu: 'じゅ', jyo: 'じょ',
    bya: 'びゃ', byu: 'びゅ', byo: 'びょ',
    pya: 'ぴゃ', pyu: 'ぴゅ', pyo: 'ぴょ',
    shi: 'し', chi: 'ち', tsu: 'つ',
    ka: 'か', ki: 'き', ku: 'く', ke: 'け', ko: 'こ',
    sa: 'さ', su: 'す', se: 'せ', so: 'そ',
    ta: 'た', te: 'て', to: 'と',
    na: 'な', ni: 'に', nu: 'ぬ', ne: 'ね', no: 'の',
    ha: 'は', hi: 'ひ', fu: 'ふ', he: 'へ', ho: 'ほ',
    ma: 'ま', mi: 'み', mu: 'む', me: 'め', mo: 'も',
    ya: 'や', yu: 'ゆ', yo: 'よ',
    ra: 'ら', ri: 'り', ru: 'る', re: 'れ', ro: 'ろ',
    wa: 'わ', wo: 'を',
    ga: 'が', gi: 'ぎ', gu: 'ぐ', ge: 'げ', go: 'ご',
    za: 'ざ', ji: 'じ', zu: 'ず', ze: 'ぜ', zo: 'ぞ',
    da: 'だ', de: 'で', do: 'ど',
    ba: 'ば', bi: 'び', bu: 'ぶ', be: 'べ', bo: 'ぼ',
    pa: 'ぱ', pi: 'ぴ', pu: 'ぷ', pe: 'ぺ', po: 'ぽ',
    a: 'あ', i: 'い', u: 'う', e: 'え', o: 'お',
}

const MACRONS: Record<string, string> = { ā: 'aa', ī: 'ii', ū: 'uu', ē: 'ei', ō: 'ou' }

/** Convert a romaji reading (Hepburn, macrons allowed) to hiragana. */
export function romajiToKana(romaji: string): string {
    let s = romaji.toLowerCase()
    for (const [from, to] of Object.entries(MACRONS)) s = s.split(from).join(to)
    let out = ''
    let i = 0
    while (i < s.length) {
        const c = s[i]
        if (!/[a-z]/.test(c)) { out += c; i++; continue }
        // Sokuon: doubled consonant (kk, ss, tt, pp...) or "tch".
        if (s.startsWith('tch', i)) { out += 'っ'; i++; continue }
        if (c === s[i + 1] && !'aiueon'.includes(c)) { out += 'っ'; i++; continue }
        // Syllabic n: "n" not followed by a vowel or y.
        if (c === 'n' && !/[aiueoy]/.test(s[i + 1] ?? '')) { out += 'ん'; i++; continue }
        let matched = false
        for (const len of [3, 2, 1]) {
            const kana = SYLLABLES[s.slice(i, i + len)]
            if (kana) { out += kana; i += len; matched = true; break }
        }
        if (!matched) i++ // skip stray letters rather than speak them
    }
    return out
}

function pickJapaneseVoice(synth: SpeechSynthesis): SpeechSynthesisVoice | undefined {
    const ja = synth.getVoices().filter(v => v.lang?.toLowerCase().startsWith('ja'))
    if (!ja.length) return undefined
    // Prefer known higher-quality voices over the default compact ones.
    const quality = [/natural/i, /google/i, /kyoko/i, /otoya/i, /microsoft.*(nanami|keita)/i, /enhanced|premium/i]
    for (const pattern of quality) {
        const voice = ja.find(v => pattern.test(v.name))
        if (voice) return voice
    }
    return ja.find(v => v.default) ?? ja[0]
}

let voicesPrimed = false
function primeVoices(synth: SpeechSynthesis) {
    if (voicesPrimed) return
    voicesPrimed = true
    // Voice lists load asynchronously in Chrome; touching getVoices()
    // and listening for voiceschanged makes them available by the
    // time the user actually plays audio.
    synth.getVoices()
    synth.addEventListener?.('voiceschanged', () => synth.getVoices())
}

/**
 * Speak Japanese text. Pass the romaji reading when known so kanji
 * are read the way the data intends, not the browser's guess.
 */
export function speakJapanese(text: string, reading?: string | null, onEnd?: () => void) {
    if (typeof window === 'undefined' || !window.speechSynthesis) { onEnd?.(); return }
    const synth = window.speechSynthesis
    primeVoices(synth)
    const spoken = !reading ? text
        : /[ぁ-んァ-ヶ]/.test(reading) ? reading
        : /[a-zāīūēō]/i.test(reading) ? romajiToKana(reading)
        : text
    const utterance = new SpeechSynthesisUtterance(spoken)
    if (onEnd) { utterance.onend = onEnd; utterance.onerror = onEnd }
    utterance.lang = 'ja-JP'
    utterance.rate = 0.9
    utterance.pitch = 1
    const jaVoice = pickJapaneseVoice(synth)
    if (jaVoice) utterance.voice = jaVoice
    synth.resume()
    if (synth.speaking || synth.pending) {
        // Chrome can drop an utterance queued immediately after cancel(),
        // so give it a brief moment before speaking again.
        synth.cancel()
        window.setTimeout(() => synth.speak(utterance), 60)
    } else {
        // Speak synchronously so iOS Safari keeps the user-gesture context.
        synth.speak(utterance)
    }
}

const KANA_TO_ROMAJI: Record<string, string> = {}
for (const [romaji, kana] of Object.entries(SYLLABLES)) {
    // Keep the first (canonical Hepburn) spelling per kana.
    if (!(kana in KANA_TO_ROMAJI)) KANA_TO_ROMAJI[kana] = romaji
}
Object.assign(KANA_TO_ROMAJI, {
    'ぁ': 'a', 'ぃ': 'i', 'ぅ': 'u', 'ぇ': 'e', 'ぉ': 'o',
    'ゎ': 'wa', 'を': 'o', 'ん': 'n',
    'ふぁ': 'fa', 'ふぃ': 'fi', 'ふぇ': 'fe', 'ふぉ': 'fo',
    'てぃ': 'ti', 'でぃ': 'di', 'とぅ': 'tu', 'どぅ': 'du',
    'うぃ': 'wi', 'うぇ': 'we', 'うぉ': 'wo',
    'ゔ': 'vu',
})

/** Convert kana text to Hepburn romaji for display. */
export function kanaToRomaji(kana: string): string {
    // Normalize katakana to hiragana.
    const s = kana.replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60))
    let out = ''
    let i = 0
    while (i < s.length) {
        const c = s[i]
        if (c === 'っ') {
            // Double the next syllable's initial consonant (tch for ち-row).
            const next = KANA_TO_ROMAJI[s.slice(i + 1, i + 3)] ?? KANA_TO_ROMAJI[s[i + 1]] ?? ''
            out += next.startsWith('ch') ? 't' : (next[0] ?? '')
            i++
            continue
        }
        if (c === 'ー') {
            // Long-vowel mark: repeat the previous vowel.
            const last = out[out.length - 1]
            if (last && 'aiueo'.includes(last)) out += last
            i++
            continue
        }
        if (c === 'ん') {
            out += /[bmp]/.test(KANA_TO_ROMAJI[s[i + 1]]?.[0] ?? '') ? 'm' : 'n'
            i++
            continue
        }
        let matched = false
        for (const len of [2, 1]) {
            const romaji = KANA_TO_ROMAJI[s.slice(i, i + len)]
            if (romaji) { out += romaji; i += len; matched = true; break }
        }
        if (!matched) { out += c; i++ }
    }
    return out
}

/**
 * Romaji for display: scene data stores readings in kana, word data in
 * romaji. Convert kana readings; pass romaji through unchanged.
 */
export function readingToRomaji(reading: string): string {
    return /[ぁ-んァ-ヶ]/.test(reading) ? kanaToRomaji(reading) : reading
}
