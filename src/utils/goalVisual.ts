import type { GoalVisualStyle, GoalVisualType } from '../types';

export interface GoalVisualOption {
  id: GoalVisualType;
  label: string;
  vesselWord: string;
  hint: string;
}

export interface GoalVisualStyleOption {
  id: GoalVisualStyle;
  label: string;
  hint: string;
  swatchPrimary: string;
  swatchAccent: string;
}

export const GOAL_VISUAL_LIST: ReadonlyArray<GoalVisualOption> = [
  { id: 'jar', label: 'Jar', vesselWord: 'jar', hint: 'Classic glass savings jar' },
  { id: 'house', label: 'House', vesselWord: 'house', hint: 'Builds up with warm glowing rooms' },
  { id: 'car', label: 'Car', vesselWord: 'car', hint: 'Sleek ride with glowing headlights' },
  { id: 'travel', label: 'Travel', vesselWord: 'trip', hint: 'Jet & globe rising with savings' },
  { id: 'laptop', label: 'Tech', vesselWord: 'gadget', hint: 'Glowing laptop screen progress' },
  { id: 'ring', label: 'Wedding', vesselWord: 'ring', hint: 'Precious band with crystal gem' },
  { id: 'education', label: 'School', vesselWord: 'fund', hint: 'Grad cap & stacked books' },
  { id: 'vault', label: 'Safety', vesselWord: 'vault', hint: 'Armored safe with spinning lock' },
];

export const GOAL_VISUAL_STYLE_IDS: ReadonlyArray<GoalVisualStyle> = [
  'classic',
  'modern',
  'luxe',
  'pastel',
];

export const GOAL_STYLE_MAP: Readonly<Record<GoalVisualType, ReadonlyArray<GoalVisualStyleOption>>> = {
  jar: [
    {
      id: 'classic',
      label: 'Walnut',
      hint: 'Clear glass, walnut wood stand & antique brass lid',
      swatchPrimary: '#6c4932',
      swatchAccent: '#d8a346',
    },
    {
      id: 'modern',
      label: 'Frosted',
      hint: 'Nordic frosted glass, brushed slate steel & ice rim',
      swatchPrimary: '#64748b',
      swatchAccent: '#38bdf8',
    },
    {
      id: 'luxe',
      label: 'Royal Gold',
      hint: 'Champagne crystal glass, obsidian stand & 24K gold lid',
      swatchPrimary: '#1e1b18',
      swatchAccent: '#f59e0b',
    },
    {
      id: 'pastel',
      label: 'Pearl Rose',
      hint: 'Soft rose-pearl glass, cream ceramic base & rose-gold lid',
      swatchPrimary: '#f1e3dc',
      swatchAccent: '#e8a298',
    },
  ],
  house: [
    {
      id: 'classic',
      label: 'Cottage',
      hint: 'Cream walls, terracotta pitched roof, chimney & hedges',
      swatchPrimary: '#b84733',
      swatchAccent: '#fde68a',
    },
    {
      id: 'modern',
      label: 'Modern',
      hint: 'Cantilevered modern house with cedar louvers, pergola & pool',
      swatchPrimary: '#1e293b',
      swatchAccent: '#38bdf8',
    },
    {
      id: 'luxe',
      label: 'Manor',
      hint: 'Grand limestone estate with columns, lanterns & cypress trees',
      swatchPrimary: '#292524',
      swatchAccent: '#f4c95d',
    },
    {
      id: 'pastel',
      label: 'A-Frame',
      hint: 'Cozy Nordic A-frame cabin with porch deck & loft window',
      swatchPrimary: '#a16207',
      swatchAccent: '#f9a8d4',
    },
  ],
  car: [
    {
      id: 'classic',
      label: 'Toyota SUV',
      hint: 'Pearl white SUV inspired by Land Cruiser & Fortuner',
      swatchPrimary: '#f1f5f9',
      swatchAccent: '#334155',
    },
    {
      id: 'modern',
      label: 'Coupe',
      hint: 'Low-slung sports coupe with rear wing & racing stripe',
      swatchPrimary: '#e11d48',
      swatchAccent: '#38bdf8',
    },
    {
      id: 'luxe',
      label: 'Jeep 4×4',
      hint: 'Olive off-road 4×4 with 7-slot grille, round LEDs & spare tire',
      swatchPrimary: '#3f5e42',
      swatchAccent: '#d97706',
    },
    {
      id: 'pastel',
      label: 'Retro',
      hint: 'Vintage mint cruiser with dome roof, whitewalls & luggage rack',
      swatchPrimary: '#5eead4',
      swatchAccent: '#fef3c7',
    },
  ],
  travel: [
    {
      id: 'classic',
      label: 'Day Globe',
      hint: 'Ocean blue globe with green continents & brass jet ring',
      swatchPrimary: '#0284c7',
      swatchAccent: '#10b981',
    },
    {
      id: 'modern',
      label: 'Night Sky',
      hint: 'Midnight indigo globe with glowing gold arcs & delta jet',
      swatchPrimary: '#1e1b4b',
      swatchAccent: '#38bdf8',
    },
    {
      id: 'luxe',
      label: 'Atlas Gold',
      hint: 'Antique ivory & gold desk globe on a brass meridian cradle',
      swatchPrimary: '#e7dfd0',
      swatchAccent: '#d97706',
    },
    {
      id: 'pastel',
      label: 'Island Air',
      hint: 'Turquoise lagoon globe with floating clouds & hot-air balloon',
      swatchPrimary: '#14b8a6',
      swatchAccent: '#fb7185',
    },
  ],
  laptop: [
    {
      id: 'classic',
      label: 'Silver Pro',
      hint: 'Brushed aluminum ultrabook with live goal progress screen',
      swatchPrimary: '#cbd5e1',
      swatchAccent: '#10b981',
    },
    {
      id: 'modern',
      label: 'Cyber RGB',
      hint: 'Matte obsidian gaming rig with neon RGB keyboard glow',
      swatchPrimary: '#0f172a',
      swatchAccent: '#d946ef',
    },
    {
      id: 'luxe',
      label: 'Studio Gold',
      hint: 'Warm titanium-gold creator laptop with chart HUD display',
      swatchPrimary: '#b8946e',
      swatchAccent: '#fde68a',
    },
    {
      id: 'pastel',
      label: 'Dual Sync',
      hint: 'Pearl-white laptop paired with a docked companion phone',
      swatchPrimary: '#f1f5f9',
      swatchAccent: '#a78bfa',
    },
  ],
  ring: [
    {
      id: 'classic',
      label: 'Solitaire',
      hint: 'Yellow gold band with 6-prong crystal diamond on velvet',
      swatchPrimary: '#064e3b',
      swatchAccent: '#f4c95d',
    },
    {
      id: 'modern',
      label: 'Platinum',
      hint: 'Platinum band with emerald sapphire stone & double halo',
      swatchPrimary: '#334155',
      swatchAccent: '#38bdf8',
    },
    {
      id: 'luxe',
      label: 'Velvet Box',
      hint: 'Rose-gold heirloom ring displayed inside an open hinged box',
      swatchPrimary: '#881337',
      swatchAccent: '#fda4af',
    },
    {
      id: 'pastel',
      label: 'Twin Bands',
      hint: 'Interlocked gold & rose-gold wedding bands on pearl cushion',
      swatchPrimary: '#f5ebe0',
      swatchAccent: '#e6b8a2',
    },
  ],
  education: [
    {
      id: 'classic',
      label: 'Varsity',
      hint: 'Classic hardcover book stack with black cap & gold tassel',
      swatchPrimary: '#1e3a5f',
      swatchAccent: '#f4c95d',
    },
    {
      id: 'modern',
      label: 'Diploma',
      hint: 'Slate academic books with rolled ribbon diploma & silver cap',
      swatchPrimary: '#0f766e',
      swatchAccent: '#38bdf8',
    },
    {
      id: 'luxe',
      label: 'Honors',
      hint: 'Crimson gilded-edge books with cap & golden trophy cup',
      swatchPrimary: '#7c2d3f',
      swatchAccent: '#f59e0b',
    },
    {
      id: 'pastel',
      label: 'Library',
      hint: 'Soft sage, blush & cream books with cozy cream grad cap',
      swatchPrimary: '#a7c4b5',
      swatchAccent: '#f4a29e',
    },
  ],
  vault: [
    {
      id: 'classic',
      label: 'Steel Safe',
      hint: 'Brushed steel box with brass 3-spoke dial & status lamp',
      swatchPrimary: '#64748b',
      swatchAccent: '#f4c95d',
    },
    {
      id: 'modern',
      label: 'Bio Keypad',
      hint: 'Carbon smart safe with glowing keypad & locking bolts',
      swatchPrimary: '#0f172a',
      swatchAccent: '#22d3ee',
    },
    {
      id: 'luxe',
      label: 'Gold Vault',
      hint: 'Round brass bank door with 8-spoke wheel & bullion bars',
      swatchPrimary: '#292524',
      swatchAccent: '#f59e0b',
    },
    {
      id: 'pastel',
      label: 'Shield Box',
      hint: 'Pearl ceramic home lockbox with rose-gold dial & shield emblem',
      swatchPrimary: '#e2e8f0',
      swatchAccent: '#f4a29e',
    },
  ],
};

export const VALID_GOAL_VISUAL_TYPES: ReadonlySet<string> = new Set(
  GOAL_VISUAL_LIST.map((v) => v.id)
);

export const VALID_GOAL_VISUAL_STYLES: ReadonlySet<string> = new Set(GOAL_VISUAL_STYLE_IDS);

export function sanitizeGoalVisualType(raw: unknown): GoalVisualType {
  if (typeof raw === 'string' && VALID_GOAL_VISUAL_TYPES.has(raw)) {
    return raw as GoalVisualType;
  }
  return 'jar';
}

export function sanitizeGoalVisualStyle(raw: unknown): GoalVisualStyle {
  if (typeof raw === 'string' && VALID_GOAL_VISUAL_STYLES.has(raw)) {
    return raw as GoalVisualStyle;
  }
  return 'classic';
}

export function getGoalVisualMeta(raw?: GoalVisualType): GoalVisualOption {
  const safe = sanitizeGoalVisualType(raw);
  return GOAL_VISUAL_LIST.find((v) => v.id === safe) ?? GOAL_VISUAL_LIST[0];
}

export function getGoalStyleOptions(rawType?: GoalVisualType): ReadonlyArray<GoalVisualStyleOption> {
  const safeType = sanitizeGoalVisualType(rawType);
  return GOAL_STYLE_MAP[safeType];
}

export function getGoalStyleMeta(
  rawType?: GoalVisualType,
  rawStyle?: GoalVisualStyle
): GoalVisualStyleOption {
  const safeStyle = sanitizeGoalVisualStyle(rawStyle);
  const options = getGoalStyleOptions(rawType);
  return options.find((s) => s.id === safeStyle) ?? options[0];
}

export function getGoalVesselWord(raw?: GoalVisualType): string {
  return getGoalVisualMeta(raw).vesselWord;
}

const KEYWORD_MATCHERS: ReadonlyArray<{ type: GoalVisualType; pattern: RegExp }> = [
  {
    type: 'house',
    pattern: /\b(house|home|condo|lot|property|apartment|real estate|bahay|rent deposit|down\s?payment|mortgage)\b/i,
  },
  {
    type: 'car',
    pattern: /\b(car|auto|vehicle|motor|motorcycle|scooter|bike|ebike|kotse|suv|sedan|van|truck)\b/i,
  },
  {
    type: 'travel',
    pattern: /\b(travel|trip|vacation|flight|japan|korea|taiwan|europe|island|boracay|palawan|tour|passport|holiday)\b/i,
  },
  {
    type: 'laptop',
    pattern: /\b(laptop|macbook|pc|computer|desktop|phone|iphone|ipad|tablet|camera|tech|gadget|console|ps5|setup)\b/i,
  },
  {
    type: 'ring',
    pattern: /\b(wedding|ring|marriage|kasal|engagement|anniversary|bride|honeymoon)\b/i,
  },
  {
    type: 'education',
    pattern: /\b(school|tuition|college|university|degree|study|education|course|books?|masters|grad|exam|scholarship)\b/i,
  },
  {
    type: 'vault',
    pattern: /\b(emergency|safety|medical|health|hospital|insurance|reserve|backup|vault|rainy day|retirement)\b/i,
  },
];

export function inferGoalVisualFromTitle(title: string): GoalVisualType {
  const clean = title.trim();
  if (!clean) return 'jar';
  for (const matcher of KEYWORD_MATCHERS) {
    if (matcher.pattern.test(clean)) return matcher.type;
  }
  return 'jar';
}
