export interface ChatSticker {
  id: string;
  pack: string;
  label: string;
  emoji: string;
  accentBg: string;
  accentBorder: string;
  accentText: string;
  uri: string;
}

export interface ChatStickerPack {
  id: string;
  name: string;
  stickers: ChatSticker[];
}

export const CHAT_STICKER_URI_RE = /^sticker:\/\/[a-z0-9_-]+\/[a-z0-9_-]+$/;

function makeSticker(
  pack: string,
  id: string,
  label: string,
  emoji: string,
  accentBg: string,
  accentBorder: string,
  accentText: string
): ChatSticker {
  return {
    id,
    pack,
    label,
    emoji,
    accentBg,
    accentBorder,
    accentText,
    uri: `sticker://${pack}/${id}`,
  };
}

export const CHAT_STICKER_PACKS: ChatStickerPack[] = [
  {
    id: 'corridor',
    name: 'TW · PH Vibes',
    stickers: [
      makeSticker('corridor', 'mabuhay', 'Mabuhay!', '🌺', '#ecfdf5', '#a7f3d0', '#065f46'),
      makeSticker('corridor', 'jiayou', 'Jiayou!', '💪', '#fff7ed', '#fed7aa', '#9a3412'),
      makeSticker('corridor', 'boba_time', 'Boba Break', '🧋', '#fef3c7', '#fde68a', '#92400e'),
      makeSticker('corridor', 'night_market', 'Night Market', '🏮', '#ffe4e6', '#fecdd3', '#9f1239'),
      makeSticker('corridor', 'remit_sent', 'Padala Sent!', '💸', '#e0f2fe', '#bae6fd', '#075985'),
      makeSticker('corridor', 'kain_na', 'Kain Na!', '🍜', '#fef9c3', '#fde047', '#854d0e'),
      makeSticker('corridor', 'ingats', 'Ingat Always', '🛵', '#f3e8ff', '#d8b4fe', '#6b21a8'),
      makeSticker('corridor', 'taipei_101', 'City Lights', '🏙️', '#e0e7ff', '#c7d2fe', '#3730a3'),
    ],
  },
  {
    id: 'reactions',
    name: 'Reactions',
    stickers: [
      makeSticker('reactions', 'big_heart', 'Love This', '❤️', '#ffe4e6', '#fda4af', '#be123c'),
      makeSticker('reactions', 'laugh_tears', 'Haha So Real', '😂', '#fef9c3', '#fde047', '#a16207'),
      makeSticker('reactions', 'mind_blown', 'No Way!', '🤯', '#f3e8ff', '#d8b4fe', '#7e22ce'),
      makeSticker('reactions', 'hug', 'Big Hug', '🫂', '#fce7f3', '#f9a8d4', '#9d174d'),
      makeSticker('reactions', 'clapping', 'Bravo!', '👏', '#dcfce7', '#86efac', '#166534'),
      makeSticker('reactions', 'fire', 'So Lit!', '🔥', '#ffedd5', '#fdba74', '#c2410c'),
      makeSticker('reactions', 'cry_happy', 'So Touched', '🥹', '#e0f2fe', '#7dd3fc', '#0369a1'),
      makeSticker('reactions', 'ok_cool', 'Gotcha!', '👌', '#ecfdf5', '#6ee7b7', '#047857'),
    ],
  },
  {
    id: 'cheers',
    name: 'Celebrate & Goals',
    stickers: [
      makeSticker('cheers', 'goal_hit', 'Goal Hit!', '🎯', '#dcfce7', '#86efac', '#166534'),
      makeSticker('cheers', 'payday', 'Payday Joy', '🥳', '#fef3c7', '#fcd34d', '#92400e'),
      makeSticker('cheers', 'saved_up', 'Saved Up!', '🐷', '#fce7f3', '#f9a8d4', '#9d174d'),
      makeSticker('cheers', 'coffee_cheer', 'Good Morning', '☕', '#f5f5f4', '#d6d3d1', '#44403c'),
      makeSticker('cheers', 'sweet_dreams', 'Good Night', '🌙', '#e0e7ff', '#a5b4fc', '#312e81'),
      makeSticker('cheers', 'high_five', 'Teamwork!', '🙌', '#e0f2fe', '#7dd3fc', '#075985'),
      makeSticker('cheers', 'star_glow', 'Shining!', '🌟', '#fef9c3', '#fde047', '#854d0e'),
      makeSticker('cheers', 'gift_you', 'For You!', '🎁', '#ffe4e6', '#fda4af', '#9f1239'),
    ],
  },
];

const STICKER_BY_URI = new Map<string, ChatSticker>();
for (const pack of CHAT_STICKER_PACKS) {
  for (const sticker of pack.stickers) {
    STICKER_BY_URI.set(sticker.uri, sticker);
  }
}

export function isValidStickerUrl(url: string | undefined): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (!CHAT_STICKER_URI_RE.test(trimmed)) return false;
  return STICKER_BY_URI.has(trimmed);
}

export function getStickerByUrl(url: string | undefined): ChatSticker | null {
  if (!url) return null;
  return STICKER_BY_URI.get(url.trim()) ?? null;
}
