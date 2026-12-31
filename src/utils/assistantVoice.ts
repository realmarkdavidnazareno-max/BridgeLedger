export interface MinimalVoiceInfo {
  name: string;
  lang: string;
  localService?: boolean;
  default?: boolean;
}

export type DetectedSpeechLocale = 'fil-PH' | 'en-US' | 'zh-TW';

// Strictly EXCLUDE Indian-accent voices (e.g., Rishi / en-IN / Prabhat / Ravi)
const BLOCKED_INDIAN_VOICE_KEYWORDS = [
  'rishi',
  'prabhat',
  'neerja',
  'heera',
  'ravi',
  'lekha',
  'veena',
  'indian',
  'india',
  'swara',
  'madhur',
  'kajal',
  'mitchell',
  'aditi',
  'raveena',
];

const MALE_VOICE_KEYWORDS = [
  'angelo',
  'charon',
  'andrew',
  'brian',
  'daniel',
  'oliver',
  'arthur',
  'george',
  'david',
  'mark',
  'guy',
  'ryan',
  'liam',
  'noah',
  'lucas',
  'aaron',
  'thomas',
  'james',
  'alex',
  'fred',
  'matthew',
  'nathan',
  'paul',
  'davis',
  'eric',
  'christopher',
  'benjamin',
  'evan',
  'male',
  'yunxi',
  'yunjian',
  'yunyang',
  'kangkang',
  'danny',
  'zhiwei',
];

const FEMALE_VOICE_KEYWORDS = [
  'female',
  'samantha',
  'victoria',
  'karen',
  'moira',
  'tessa',
  'zira',
  'aria',
  'jenny',
  'hazel',
  'susan',
  'catherine',
  'fiona',
  'ava',
  'allison',
  'serena',
  'emily',
  'emma',
  'olivia',
  'blessica',
  'mei',
  'ting',
  'sinji',
  'hsiaochen',
  'hsiaoyu',
  'xiaoxiao',
  'xiaoyi',
  'yaoyao',
  'huihui',
  'yating',
];

const FILIPINO_BISAYA_MARKERS = new Set([
  // Common Filipino / Tagalog words
  'kumusta', 'kamusta', 'salamat', 'maraming', 'magandang', 'maganda', 'masaya',
  'opo', 'po', 'hindi', 'oo', 'ako', 'ikaw', 'siya', 'tayo', 'kami', 'natin',
  'namin', 'mo', 'ko', 'niya', 'nila', 'kayo', 'inyo', 'atin', 'dito', 'doon',
  'yan', 'iyon', 'ito', 'pero', 'kaya', 'kasi', 'para', 'tungkol', 'talaga',
  'naman', 'lang', 'din', 'rin', 'daw', 'raw', 'ba', 'nga', 'na', 'pa', 'palang',
  'pwede', 'puede', 'gusto', 'ayaw', 'kailangan', 'dapat', 'mahal', 'mura',
  'pera', 'sweldo', 'sahod', 'ipon', 'gastos', 'bayad', 'utang', 'bili', 'bumili',
  'kain', 'kumain', 'bahay', 'trabaho', 'araw', 'ngayon', 'bukas', 'kahapon',
  'buwan', 'taon', 'magkano', 'saan', 'kailan', 'paano', 'bakit', 'sino', 'ano',
  'anong', 'nakita', 'tulong', 'tulungan', 'galing', 'ayos', 'sulit', 'huwag',
  'wag', 'tara', 'sige', 'sabihin', 'tingnan', 'tignan', 'lagay', 'ilagay',
  // Common Bisaya / Cebuano words
  'maayo', 'maayong', 'kaayo', 'unsay', 'unsa', 'unsaon', 'pila', 'asa', 'kanus',
  'ngano', 'kinsa', 'atong', 'ato', 'nako', 'nimo', 'niya', 'nila', 'namo',
  'nato', 'imong', 'imo', 'akong', 'ilaha', 'inyoha', 'kini', 'kana', 'kadto',
  'diri', 'diha', 'didto', 'dili', 'di', 'oo', 'wala', 'walay', 'wa', 'naa',
  'may', 'karon', 'ugma', 'gahapon', 'adlaw', 'bulan', 'tuig', 'ug', 'kay',
  'pero', 'unya', 'lami', 'gwapo', 'nindot', 'daghan', 'gamay', 'dako', 'taas',
  'mubo', 'barato', 'mahal', 'palit', 'kaon', 'balay', 'kwarta', 'tinigom',
  'tigom', 'galastohan', 'bayranan', 'sweldo', 'tabang', 'mutabang', 'tan-aw',
  'tan-awon', 'hapit', 'abot', 'suway', 'palihug', 'palihog', 'salig', 'amping',
  'grabe', 'gani', 'gyud', 'jud', 'ra', 'man', 'pud', 'sad', 'bitaw', 'lage',
  'lagi', 'bai', 'pre', 'dzai', 'kol', 'basta', 'ambot', 'sab', 'cge', 'sge',
]);

/**
 * Detects whether text should be voiced with a warm Filipino/Bisaya male voice,
 * Traditional Chinese voice, or warm English male voice.
 */
export function detectSpeechLocale(rawText: string, hintLang?: string | null): DetectedSpeechLocale {
  const hint = (hintLang || '').trim().toLowerCase();
  if (hint === 'zh-tw' || hint === 'zh-cn' || hint === 'zh' || /[\u4e00-\u9fff]/.test(rawText)) {
    return 'zh-TW';
  }
  if (hint === 'fil-ph' || hint === 'tl-ph' || hint === 'ceb-ph' || hint === 'fil' || hint === 'ceb' || hint === 'bis') {
    return 'fil-PH';
  }

  // Auto-detect Tagalog / Bisaya / Taglish / Bislish directly from words in the text
  const tokens = (rawText || '')
    .toLowerCase()
    .replace(/[^a-z\s'-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);

  if (tokens.length === 0) return 'en-US';

  let hits = 0;
  for (const tok of tokens) {
    if (FILIPINO_BISAYA_MARKERS.has(tok)) {
      hits += 1;
      if (hits >= 2) return 'fil-PH';
    }
  }
  // Short greeting like "Kumusta!" or "Salamat!"
  if (hits === 1 && tokens.length <= 5) {
    return 'fil-PH';
  }
  return 'en-US';
}

/**
 * Cleans assistant text so TTS sounds warm, natural, and conversational
 * (strips markdown, reads NT$ and ₱ naturally, trims excessive length).
 */
export function cleanTextForSpeech(raw: string, maxChars = 650): string {
  if (!raw || typeof raw !== 'string') return '';
  let out = raw
    .replace(/[*_`#>~]/g, '')
    .replace(/^\s*[-•]\s+/gm, '')
    .replace(/NT\$\s*([\d,]+(?:\.\d+)?)/gi, '$1 NTD')
    .replace(/₱\s*([\d,]+(?:\.\d+)?)/g, '$1 pesos')
    .replace(/[→↔]/g, ' to ')
    .replace(/[·•|]/g, ', ')
    .replace(/([!?.,])\1+/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();

  if (out.length > maxChars) {
    const sliced = out.slice(0, maxChars);
    const lastStop = Math.max(
      sliced.lastIndexOf('.'),
      sliced.lastIndexOf('!'),
      sliced.lastIndexOf('?'),
      sliced.lastIndexOf('。')
    );
    out = lastStop > maxChars * 0.45 ? sliced.slice(0, lastStop + 1) : sliced.trim();
  }

  return out;
}

function isBlockedIndianVoice(v: MinimalVoiceInfo): boolean {
  const name = v.name.toLowerCase();
  const vLang = v.lang.toLowerCase();
  if (vLang === 'en-in' || vLang.startsWith('en-in') || vLang.startsWith('hi')) return true;
  if (vLang.includes('-in') && !vLang.startsWith('id')) return true;
  return BLOCKED_INDIAN_VOICE_KEYWORDS.some((kw) => name.includes(kw));
}

/**
 * Selects a warm, gentle, handsome male browser SpeechSynthesis voice as an offline
 * fallback. Strictly refuses Indian-accent voices (e.g., Rishi / en-IN).
 */
export function pickGentleMaleVoice<T extends MinimalVoiceInfo>(
  voices: readonly T[],
  lang: string,
  text?: string
): T | null {
  if (!voices || voices.length === 0) return null;

  // Completely filter out Indian-accent voices so fallback never sounds wrong
  const eligible = voices.filter((v) => !isBlockedIndianVoice(v));
  if (eligible.length === 0) return null;

  const detectedLocale = text ? detectSpeechLocale(text, lang) : detectSpeechLocale('', lang);
  const wantFilipino = detectedLocale === 'fil-PH';
  const wantChinese = detectedLocale === 'zh-TW';

  const scoreVoice = (v: T): number => {
    const name = v.name.toLowerCase();
    const vLang = v.lang.toLowerCase();
    let score = 0;

    if (wantChinese) {
      if (vLang === 'zh-tw') score += 60;
      else if (vLang.startsWith('zh')) score += 30;
    } else if (wantFilipino) {
      if (vLang === 'fil-ph' || vLang === 'tl-ph' || vLang === 'ceb-ph') score += 85;
      else if (vLang === 'en-ph') score += 55;
      else if (vLang.startsWith('en-us') || vLang.startsWith('en-gb') || vLang.startsWith('en-au')) score += 20;
    } else {
      if (vLang === 'en-us') score += 45;
      else if (vLang === 'en-ph') score += 40;
      else if (vLang === 'en-gb' || vLang === 'en-au' || vLang === 'en-ca') score += 28;
      else if (vLang.startsWith('en')) score += 15;
    }

    if (MALE_VOICE_KEYWORDS.some((kw) => name.includes(kw))) {
      score += 55;
    }
    if (FEMALE_VOICE_KEYWORDS.some((kw) => name.includes(kw))) {
      score -= 45;
    }
    if (
      name.includes('natural') ||
      name.includes('neural') ||
      name.includes('enhanced') ||
      name.includes('premium') ||
      name.includes('siri')
    ) {
      score += 18;
    }
    if (name.includes('google') && !name.includes('india')) {
      score += 6;
    }
    if (v.localService) {
      score += 2;
    }
    return score;
  };

  let best: T | null = null;
  let bestScore = -Infinity;
  for (const voice of eligible) {
    const s = scoreVoice(voice);
    if (s > bestScore) {
      bestScore = s;
      best = voice;
    }
  }
  // If best candidate is a female-named voice with a poor score, still pick best eligible
  return bestScore > -10 ? best : null;
}

/**
 * Returns the previously locked voice when still available and non-Indian,
 * keeping voice identity consistent across consecutive responses.
 */
export function selectLockedVoice<T extends MinimalVoiceInfo>(
  voices: readonly T[],
  lang: string,
  lockedVoiceName?: string | null,
  text?: string
): T | null {
  if (!voices || voices.length === 0) return null;
  if (lockedVoiceName) {
    const pinned = voices.find((v) => v.name === lockedVoiceName);
    if (pinned && !isBlockedIndianVoice(pinned)) return pinned;
  }
  return pickGentleMaleVoice(voices, lang, text);
}

/**
 * Computes the character cutoff for live caption reveal synced to audio progress (0..1),
 * snapping cleanly to word boundaries so words never split mid-syllable.
 */
export function computeSyncedRevealLength(fullText: string, progress: number): number {
  if (!fullText) return 0;
  if (!Number.isFinite(progress) || progress <= 0) return 0;
  if (progress >= 0.995) return fullText.length;

  const target = Math.min(fullText.length, Math.max(1, Math.ceil(fullText.length * progress)));
  if (target >= fullText.length) return fullText.length;

  // CJK text has no spaces between words — reveal smoothly character-by-character
  if (/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/.test(fullText)) {
    return target;
  }

  const nextSpace = fullText.indexOf(' ', target);
  if (nextSpace === -1) return target;
  return nextSpace - target <= 16 ? nextSpace : target;
}

/** Tiny 1-sample silent WAV used to unlock HTMLAudioElement autoplay on user gesture. */
export const SILENT_WAV_DATA_URI =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

export const GENTLE_MALE_TTS_CONFIG = {
  voice: 'Charon' as const,
  style:
    'A warm, gentle, handsome young man speaking naturally like a close Filipino friend. Soft human pacing, relaxed calm cadence, genuine warmth in Tagalog, Bisaya, and English.',
  fallbackRate: 0.96,
  fallbackPitch: 0.95,
};

/** Converts a base64 audio payload returned by /api/ai/tts into a playable Blob URL. */
export function base64ToBlobUrl(base64: string, mimeType = 'audio/wav'): string {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return URL.createObjectURL(new Blob([bytes], { type: mimeType }));
}

let sharedTtsAudio: HTMLAudioElement | null = null;
let sharedAudioUnlocked = false;
const sharedVoiceCache = new Map<string, string>();
let sharedTtsRateLimitedUntil = 0;

export function getSharedTtsAudio(): HTMLAudioElement {
  if (!sharedTtsAudio) {
    const el = new Audio();
    el.preload = 'auto';
    el.setAttribute('playsinline', 'true');
    sharedTtsAudio = el;
  }
  return sharedTtsAudio;
}

export function unlockSharedAudio(): void {
  if (typeof window === 'undefined' || sharedAudioUnlocked) return;
  try {
    const el = getSharedTtsAudio();
    el.muted = true;
    el.src = SILENT_WAV_DATA_URI;
    void el
      .play()
      .then(() => {
        el.pause();
        el.muted = false;
        sharedAudioUnlocked = true;
      })
      .catch(() => {
        el.muted = false;
      });
  } catch {
    // Ignore strict autoplay restrictions
  }
}

export function getCachedVoiceUrl(cacheKey: string): string | null {
  return sharedVoiceCache.get(cacheKey) ?? null;
}

export function setCachedVoiceUrl(cacheKey: string, url: string): void {
  sharedVoiceCache.set(cacheKey, url);
}

export function markSharedTtsRateLimited(retryAfterMs = 90_000): void {
  sharedTtsRateLimitedUntil = Math.max(sharedTtsRateLimitedUntil, Date.now() + retryAfterMs);
}

export function isSharedTtsRateLimited(): boolean {
  return Date.now() < sharedTtsRateLimitedUntil;
}

export type FreeVoiceId = 'andrew' | 'angelo' | 'yunxi';

export interface FreeVoiceOption {
  id: FreeVoiceId;
  label: string;
  description: string;
  edgeVoice: string;
  rate: string;
  pitch: string;
}

export const DEFAULT_FREE_VOICE_ID: FreeVoiceId = 'andrew';
export const FREE_VOICE_STORAGE_KEY = 'budgetledger_free_voice_v1';

export const FREE_VOICE_OPTIONS: ReadonlyArray<FreeVoiceOption> = [
  {
    id: 'andrew',
    label: 'Andrew',
    description: 'Warm & gentle English',
    edgeVoice: 'en-US-AndrewNeural',
    rate: '-4%',
    pitch: '-1Hz',
  },
  {
    id: 'angelo',
    label: 'Angelo',
    description: 'Gentle Filipino & Bisaya',
    edgeVoice: 'fil-PH-AngeloNeural',
    rate: '-4%',
    pitch: '-2Hz',
  },
  {
    id: 'yunxi',
    label: 'Yunxi',
    description: 'Warm & natural Chinese male',
    edgeVoice: 'zh-CN-YunxiNeural',
    rate: '-4%',
    pitch: '-2Hz',
  },
];

export function resolveFreeVoice(voiceId?: string | null): FreeVoiceOption {
  if (voiceId === 'angelo') return FREE_VOICE_OPTIONS[1];
  if (voiceId === 'yunxi') return FREE_VOICE_OPTIONS[2];
  return FREE_VOICE_OPTIONS[0];
}

export function loadSelectedVoiceId(): FreeVoiceId {
  return DEFAULT_FREE_VOICE_ID;
}

export function saveSelectedVoiceId(_voiceId: FreeVoiceId): void {
  // Voice automatically picks Angelo for Filipino/Bisaya and Andrew for English
}

/** Sanitizes text so Edge TTS SSML synthesis never breaks on XML characters like & or <. */
export function sanitizeTextForSsml(raw: string): string {
  return raw
    .replace(/&/g, ' and ')
    .replace(/[<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
