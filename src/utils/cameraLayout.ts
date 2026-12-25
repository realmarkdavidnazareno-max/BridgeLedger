export type CameraLayoutPresetId =
  | '2x2'
  | '1x3-rows'
  | '2x3'
  | '1x2-rows'
  | '1x2-cols'
  | '1+2-left';

export interface CameraLayoutSlotRect {
  id: string;
  /** Normalized left offset [0..1] */
  x: number;
  /** Normalized top offset [0..1] */
  y: number;
  /** Normalized width [0..1] */
  w: number;
  /** Normalized height [0..1] */
  h: number;
}

export interface CameraLayoutPreset {
  id: CameraLayoutPresetId;
  label: string;
  shortLabel: string;
  slots: ReadonlyArray<CameraLayoutSlotRect>;
}

export const CAMERA_LAYOUT_PRESETS: ReadonlyArray<CameraLayoutPreset> = [
  {
    id: '2x2',
    label: '2 × 2 Grid',
    shortLabel: '2×2',
    slots: [
      { id: 'r0c0', x: 0, y: 0, w: 0.5, h: 0.5 },
      { id: 'r0c1', x: 0.5, y: 0, w: 0.5, h: 0.5 },
      { id: 'r1c0', x: 0, y: 0.5, w: 0.5, h: 0.5 },
      { id: 'r1c1', x: 0.5, y: 0.5, w: 0.5, h: 0.5 },
    ],
  },
  {
    id: '1x3-rows',
    label: '3 Horizontal Rows',
    shortLabel: '1×3',
    slots: [
      { id: 'r0', x: 0, y: 0, w: 1, h: 1 / 3 },
      { id: 'r1', x: 0, y: 1 / 3, w: 1, h: 1 / 3 },
      { id: 'r2', x: 0, y: 2 / 3, w: 1, h: 1 / 3 },
    ],
  },
  {
    id: '2x3',
    label: '2 × 3 Grid',
    shortLabel: '2×3',
    slots: [
      { id: 'r0c0', x: 0, y: 0, w: 0.5, h: 1 / 3 },
      { id: 'r0c1', x: 0.5, y: 0, w: 0.5, h: 1 / 3 },
      { id: 'r1c0', x: 0, y: 1 / 3, w: 0.5, h: 1 / 3 },
      { id: 'r1c1', x: 0.5, y: 1 / 3, w: 0.5, h: 1 / 3 },
      { id: 'r2c0', x: 0, y: 2 / 3, w: 0.5, h: 1 / 3 },
      { id: 'r2c1', x: 0.5, y: 2 / 3, w: 0.5, h: 1 / 3 },
    ],
  },
  {
    id: '1x2-rows',
    label: 'Top & Bottom',
    shortLabel: '1×2',
    slots: [
      { id: 'top', x: 0, y: 0, w: 1, h: 0.5 },
      { id: 'bottom', x: 0, y: 0.5, w: 1, h: 0.5 },
    ],
  },
  {
    id: '1x2-cols',
    label: 'Left & Right',
    shortLabel: '2×1',
    slots: [
      { id: 'left', x: 0, y: 0, w: 0.5, h: 1 },
      { id: 'right', x: 0.5, y: 0, w: 0.5, h: 1 },
    ],
  },
  {
    id: '1+2-left',
    label: 'Hero Left + 2 Right',
    shortLabel: '1+2',
    slots: [
      { id: 'hero', x: 0, y: 0, w: 0.5, h: 1 },
      { id: 'rt', x: 0.5, y: 0, w: 0.5, h: 0.5 },
      { id: 'rb', x: 0.5, y: 0.5, w: 0.5, h: 0.5 },
    ],
  },
];

export function getCameraLayoutPreset(id: CameraLayoutPresetId): CameraLayoutPreset {
  return CAMERA_LAYOUT_PRESETS.find((p) => p.id === id) || CAMERA_LAYOUT_PRESETS[0];
}

export function findNextEmptySlotIndex<T>(
  slots: ReadonlyArray<T | null | undefined>,
  totalSlots: number
): number {
  for (let i = 0; i < totalSlots; i += 1) {
    if (!slots[i]) return i;
  }
  return -1;
}

export function countFilledSlots<T>(
  slots: ReadonlyArray<T | null | undefined>,
  totalSlots: number
): number {
  let filled = 0;
  for (let i = 0; i < totalSlots; i += 1) {
    if (slots[i]) filled += 1;
  }
  return filled;
}

export function isCameraLayoutComplete<T>(
  slots: ReadonlyArray<T | null | undefined>,
  totalSlots: number
): boolean {
  return totalSlots > 0 && countFilledSlots(slots, totalSlots) >= totalSlots;
}

export function resizeSlotsForPreset<T>(
  slots: ReadonlyArray<T | null>,
  totalSlots: number
): Array<T | null> {
  const next: Array<T | null> = Array.from({ length: totalSlots }, () => null);
  for (let i = 0; i < Math.min(slots.length, totalSlots); i += 1) {
    next[i] = slots[i] ?? null;
  }
  return next;
}

export function fillSlotAt<T>(
  slots: ReadonlyArray<T | null>,
  index: number,
  value: T
): Array<T | null> {
  if (index < 0 || index >= slots.length) return slots.slice();
  const next = slots.slice();
  next[index] = value;
  return next;
}

export function clearSlotAt<T>(
  slots: ReadonlyArray<T | null>,
  index: number
): Array<T | null> {
  if (index < 0 || index >= slots.length) return slots.slice();
  const next = slots.slice();
  next[index] = null;
  return next;
}

export function findLastFilledSlotIndex<T>(
  slots: ReadonlyArray<T | null | undefined>
): number {
  for (let i = slots.length - 1; i >= 0; i -= 1) {
    if (slots[i]) return i;
  }
  return -1;
}

export interface CropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

/**
 * Computes the centered source crop rectangle matching CSS `object-fit: cover`
 * so the rendered canvas collage matches the live grid preview precisely.
 */
export function computeCoverCropRect(
  srcWidth: number,
  srcHeight: number,
  dstWidth: number,
  dstHeight: number
): CropRect {
  const safeSrcW = Math.max(1, srcWidth);
  const safeSrcH = Math.max(1, srcHeight);
  const safeDstW = Math.max(1, dstWidth);
  const safeDstH = Math.max(1, dstHeight);

  const srcAspect = safeSrcW / safeSrcH;
  const dstAspect = safeDstW / safeDstH;

  if (srcAspect > dstAspect) {
    // Source is wider than target cell: crop left/right
    const sw = safeSrcH * dstAspect;
    return {
      sx: (safeSrcW - sw) / 2,
      sy: 0,
      sw,
      sh: safeSrcH,
    };
  }
  // Source is taller than target cell: crop top/bottom
  const sh = safeSrcW / dstAspect;
  return {
    sx: 0,
    sy: (safeSrcH - sh) / 2,
    sw: safeSrcW,
    sh,
  };
}
