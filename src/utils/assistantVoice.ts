export interface MinimalVoiceInfo {
  name: string;
  lang: string;
  localService?: boolean;
  default?: boolean;
}

const MALE_VOICE_KEYWORDS = [
  'charon',
  'daniel',
  'oliver',
  'arthur',
  'george',
  'david',
  'mark',
  'guy',
  'brian',
  'ryan',
  'andrew',
  'liam',
  'noah',
  'lucas',
  'aaron',
  'rishi',
  'thomas',
  'james',
  'alex',
  'fred',
  'matthew',
  'nathan',
  'paul',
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

/**
 * Cleans assistant text so TTS sounds warm, natural, and conversational
 * (strips markdown, reads NT$ and ₱ naturally, trims excessive length).
 */
export function cleanTextForSpeech(raw: string, maxChars = 650): string {
  if (!raw || typeof raw !== 'string') return '';
  let out = raw
    // Strip markdown formatting chars
    .replace(/[*_`#>~]/g, '')
    // Replace bullet dashes at line starts with natural pauses
    .replace(/^\s*[-•]\s+/gm, '')
    // Convert currencies to natural spoken wording
    .replace(/NT\$\s*([\d,]+(?:\.\d+)?)/gi, '$1 NTD')
    .replace(/₱\s*([\d,]+(?:\.\d+)?)/g, '$1 pesos')
    // Replace arrows / symbols with smooth spoken wording
    .replace(/[→↔]/g, ' to ')
    .replace(/[·•|]/g, ', ')
    // Collapse excess whitespace and repeated punctuation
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

/**
 * Selects the best gentle male browser SpeechSynthesis voice as an offline fallback
 * when server-side Gemini TTS is unreachable.
 */
export function pickGentleMaleVoice<T extends MinimalVoiceInfo>(
  voices: readonly T[],
  lang: string
): T | null {
  if (!voices || voices.length === 0) return null;
  const targetLang = (lang || 'en-US').toLowerCase();
  const baseLang = targetLang.split('-')[0];

  const scoreVoice = (v: T): number => {
    const name = v.name.toLowerCase();
    const vLang = v.lang.toLowerCase();
    let score = 0;

    if (vLang === targetLang) score += 30;
    else if (vLang.startsWith(baseLang)) score += 20;
    else if (vLang.startsWith('en')) score += 5;

    if (MALE_VOICE_KEYWORDS.some((kw) => name.includes(kw))) {
      score += 50;
    }
    if (FEMALE_VOICE_KEYWORDS.some((kw) => name.includes(kw))) {
      score -= 40;
    }
    // Slight preference for natural/neural/enhanced voices
    if (name.includes('natural') || name.includes('neural') || name.includes('enhanced') || name.includes('premium')) {
      score += 12;
    }
    if (v.localService) {
      score += 3;
    }
    return score;
  };

  let best: T | null = null;
  let bestScore = -Infinity;
  for (const voice of voices) {
    const s = scoreVoice(voice);
    if (s > bestScore) {
      bestScore = s;
      best = voice;
    }
  }
  return best;
}

/**
 * Returns the previously locked voice when still available in the browser list,
 * preventing voice switching between consecutive responses when offline fallback is used.
 */
export function selectLockedVoice<T extends MinimalVoiceInfo>(
  voices: readonly T[],
  lang: string,
  lockedVoiceName?: string | null
): T | null {
  if (!voices || voices.length === 0) return null;
  if (lockedVoiceName) {
    const pinned = voices.find((v) => v.name === lockedVoiceName);
    if (pinned) return pinned;
  }
  return pickGentleMaleVoice(voices, lang);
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

  // Snap forward to the end of the current word so the word being spoken is readable
  const nextSpace = fullText.indexOf(' ', target);
  if (nextSpace === -1) return fullText.length;
  // Don't jump too far ahead for a single very long token
  return nextSpace - target <= 16 ? nextSpace : target;
}

/** Tiny 1-sample silent WAV used to unlock HTMLAudioElement autoplay on user gesture. */
export const SILENT_WAV_DATA_URI =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

export const GENTLE_MALE_TTS_CONFIG = {
  voice: 'Charon' as const,
  style:
    'A real, warm, friendly young man speaking casually to a close friend. Natural human rhythm, relaxed gentle tone, subtle smile in the voice, soft breathing pauses between sentences, expressive and lifelike — never robotic or like a newsreader.',
  fallbackRate: 0.99,
  fallbackPitch: 0.97,
};
