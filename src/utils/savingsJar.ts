import type { Currency } from '../types';
import { formatCurrency } from './finance';

export const JAR_MAX_COINS = 110;
export const JAR_MAX_BILLS = 34;
export const JAR_MIN_BURST_COINS = 5;
export const JAR_MAX_BURST_COINS = 16;
export const JAR_MIN_BURST_BILLS = 2;
export const JAR_MAX_BURST_BILLS = 6;

export interface JarMilestoneState {
  stage: 'empty' | 'starting' | 'quarter' | 'half' | 'almost' | 'full';
  label: string;
  encouragement: string;
  nextMilestonePct: number | null;
}

export interface CoinSlot {
  x: number;
  y: number;
  z: number;
  tiltX: number;
  tiltZ: number;
  rotY: number;
  tint: number;
}

export interface BillSlot {
  x: number;
  y: number;
  z: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  scale: number;
}

/** Clamps a goal's fill progress into a safe 0..1 ratio. */
export function computeJarFillRatio(currentAmount: number, targetAmount: number): number {
  if (!Number.isFinite(currentAmount) || !Number.isFinite(targetAmount) || targetAmount <= 0) {
    return 0;
  }
  return Math.max(0, Math.min(1, currentAmount / targetAmount));
}

/** Returns integer percentage rounded cleanly from 0 to 100. */
export function computeJarFillPercent(currentAmount: number, targetAmount: number): number {
  return Math.round(computeJarFillRatio(currentAmount, targetAmount) * 100);
}

/**
 * Maps fill ratio (0..1) to visible coin count inside the jar mound.
 * Guarantees a tangible base of coins once any positive balance is saved.
 */
export function computeCoinCount(fillRatio: number, maxCoins: number = JAR_MAX_COINS): number {
  if (!Number.isFinite(fillRatio) || fillRatio <= 0 || maxCoins <= 0) {
    return 0;
  }
  const clamped = Math.max(0, Math.min(1, fillRatio));
  return Math.max(3, Math.min(maxCoins, Math.round(clamped * maxCoins)));
}

/**
 * Maps fill ratio (0..1) to visible folded banknotes tucked around the jar walls.
 */
export function computeBillCount(fillRatio: number, maxBills: number = JAR_MAX_BILLS): number {
  if (!Number.isFinite(fillRatio) || fillRatio <= 0 || maxBills <= 0) {
    return 0;
  }
  const clamped = Math.max(0, Math.min(1, fillRatio));
  return Math.max(1, Math.min(maxBills, Math.round(clamped * maxBills)));
}

/**
 * Determines how many animated coins drop into the jar for a given deposit.
 */
export function computeDepositCoinBurst(depositAmount: number, targetAmount: number): number {
  if (!Number.isFinite(depositAmount) || depositAmount <= 0) {
    return 0;
  }
  if (!Number.isFinite(targetAmount) || targetAmount <= 0) {
    return 9;
  }
  const share = Math.max(0, Math.min(1, depositAmount / targetAmount));
  const scaled = Math.round(JAR_MIN_BURST_COINS + Math.pow(share, 0.7) * 18);
  return Math.max(JAR_MIN_BURST_COINS, Math.min(JAR_MAX_BURST_COINS, scaled));
}

/**
 * Determines how many fluttering currency bills pour into the jar for a deposit.
 */
export function computeDepositBillBurst(depositAmount: number, targetAmount: number): number {
  if (!Number.isFinite(depositAmount) || depositAmount <= 0) {
    return 0;
  }
  if (!Number.isFinite(targetAmount) || targetAmount <= 0) {
    return 3;
  }
  const share = Math.max(0, Math.min(1, depositAmount / targetAmount));
  const scaled = Math.round(JAR_MIN_BURST_BILLS + Math.pow(share, 0.75) * 6);
  return Math.max(JAR_MIN_BURST_BILLS, Math.min(JAR_MAX_BURST_BILLS, scaled));
}

/** Returns motivational milestone label and next checkpoint based on progress percentage. */
export function computeMilestoneState(pct: number): JarMilestoneState {
  const safePct = Number.isFinite(pct) ? Math.max(0, Math.min(100, pct)) : 0;

  if (safePct >= 100) {
    return {
      stage: 'full',
      label: 'Jar full',
      encouragement: 'Goal reached! You filled your entire savings jar.',
      nextMilestonePct: null,
    };
  }
  if (safePct >= 75) {
    return {
      stage: 'almost',
      label: 'Almost full',
      encouragement: 'Final stretch — just a few more deposits to the top.',
      nextMilestonePct: 100,
    };
  }
  if (safePct >= 50) {
    return {
      stage: 'half',
      label: 'Halfway there',
      encouragement: 'Over halfway filled. Keep the streak rolling.',
      nextMilestonePct: 75,
    };
  }
  if (safePct >= 25) {
    return {
      stage: 'quarter',
      label: 'Building momentum',
      encouragement: 'Quarter mark cleared. Watch the jar climb with every deposit.',
      nextMilestonePct: 50,
    };
  }
  if (safePct > 0) {
    return {
      stage: 'starting',
      label: 'Off to a start',
      encouragement: 'Every coin counts. Keep adding to reach 25%.',
      nextMilestonePct: 25,
    };
  }
  return {
    stage: 'empty',
    label: 'Ready to fill',
    encouragement: 'Make your first deposit to drop coins and cash into the jar.',
    nextMilestonePct: 25,
  };
}

/** Formats a short, concrete motivational line showing amount left or completion. */
export function computeNextEncouragement(
  currentAmount: number,
  targetAmount: number,
  currency: Currency
): string {
  const safeCurrent = Number.isFinite(currentAmount) ? Math.max(0, currentAmount) : 0;
  const safeTarget = Number.isFinite(targetAmount) ? Math.max(0, targetAmount) : 0;
  const remaining = Math.max(0, safeTarget - safeCurrent);

  if (safeTarget <= 0) {
    return 'Set a target amount to start filling this jar.';
  }
  if (remaining <= 0) {
    return 'Jar 100% full — goal reached!';
  }

  const pct = computeJarFillPercent(safeCurrent, safeTarget);
  const nextMilestone = pct < 25 ? 25 : pct < 50 ? 50 : pct < 75 ? 75 : 100;
  const milestoneAmount = (safeTarget * nextMilestone) / 100;
  const toNext = Math.max(0, Math.ceil(milestoneAmount - safeCurrent));

  if (nextMilestone < 100 && toNext > 0) {
    return `${formatCurrency(toNext, currency)} more to reach ${nextMilestone}% full`;
  }
  return `${formatCurrency(Math.ceil(remaining), currency)} left to fill the jar`;
}

/**
 * Generates tightly packed deterministic coin layers that build organically from the jar floor
 * upward with a slight center crown mound so coins never look sparsely suspended in air.
 */
export function buildCoinSlots(
  maxCoins: number = JAR_MAX_COINS,
  baseY: number = 0.27,
  maxStackHeight: number = 1.56,
  maxRadius: number = 0.77
): CoinSlot[] {
  const slots: CoinSlot[] = [];
  const goldenAngle = 2.399963229728653;

  for (let i = 0; i < maxCoins; i++) {
    const t = maxCoins > 1 ? i / (maxCoins - 1) : 0;
    // Pack tightly in horizontal beds of ~9 coins per layer with organic radial spread
    const inLayer = i % 9;
    const radialUnit =
      inLayer === 0
        ? 0.08
        : Math.sqrt((inLayer + 0.35) / 9);
    const pseudo = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
    const frac = pseudo - Math.floor(pseudo);
    const pseudo2 = Math.sin(i * 41.31 + 19.7) * 29183.123;
    const frac2 = pseudo2 - Math.floor(pseudo2);

    const r = Math.min(maxRadius, maxRadius * radialUnit * (0.86 + frac * 0.16));
    const angle = i * goldenAngle + frac2 * 0.25;
    const x = Math.cos(angle) * r;
    const z = Math.sin(angle) * r;

    // Slight natural dome mound near center of top layer
    const moundBump = (1 - radialUnit) * 0.06;
    const y = baseY + t * maxStackHeight + moundBump * (0.5 + frac * 0.5);

    slots.push({
      x,
      y,
      z,
      tiltX: (frac - 0.5) * 0.32,
      tiltZ: (frac2 - 0.5) * 0.32,
      rotY: angle,
      tint: 0.86 + frac * 0.24,
    });
  }
  return slots;
}

/**
 * Generates deterministic folded/curved banknote slots tucked visibly around the jar perimeter
 * and nestled into the coin mound so users unmistakably see paper money filling up the jar.
 */
export function buildBillSlots(
  maxBills: number = JAR_MAX_BILLS,
  baseY: number = 0.34,
  maxStackHeight: number = 1.48,
  wallRadius: number = 0.64
): BillSlot[] {
  const slots: BillSlot[] = [];
  const goldenAngle = 2.399963229728653;

  for (let i = 0; i < maxBills; i++) {
    const t = maxBills > 1 ? i / (maxBills - 1) : 0;
    const pseudo = Math.sin(i * 27.13 + 5.7) * 43758.5453;
    const frac = pseudo - Math.floor(pseudo);
    const pseudo2 = Math.sin(i * 17.81 + 91.3) * 19413.71;
    const frac2 = pseudo2 - Math.floor(pseudo2);

    const ringFactor = i % 3 === 0 ? 0.62 : 0.94;
    const r = wallRadius * ringFactor * (0.88 + frac * 0.14);
    const angle = i * goldenAngle + 0.5;
    const x = Math.cos(angle) * r;
    const z = Math.sin(angle) * r;
    const y = baseY + t * maxStackHeight;

    slots.push({
      x,
      y,
      z,
      rotX: -0.25 + (frac - 0.5) * 0.55,
      rotY: -angle + Math.PI / 2 + (frac2 - 0.5) * 0.65,
      rotZ: (frac - 0.5) * 0.48,
      scale: 0.9 + frac2 * 0.2,
    });
  }
  return slots;
}
