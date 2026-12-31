import type { SocialCallMode } from '../types';

/**
 * Deterministic mesh glare prevention: only the peer with the lexicographically
 * smaller UID creates the SDP offer for a given pair inside a Group Call room.
 */
export function shouldInitiatePeerOffer(myUid: string, remoteUid: string): boolean {
  const a = (myUid || '').trim();
  const b = (remoteUid || '').trim();
  if (!a || !b || a === b) return false;
  return a < b;
}

/**
 * Chooses responsive Tailwind CSS grid column classes for 1..8+ participants.
 */
export function computeGroupGridClass(tileCount: number): string {
  const count = Math.max(1, Math.floor(tileCount));
  if (count <= 1) return 'grid-cols-1 max-w-2xl mx-auto';
  if (count === 2) return 'grid-cols-1 sm:grid-cols-2';
  if (count <= 4) return 'grid-cols-2';
  return 'grid-cols-2 sm:grid-cols-3';
}

export function formatGroupCallSummaryLabel(
  mode: SocialCallMode,
  durationSec: number
): string {
  const safe = Math.max(0, Math.floor(durationSec));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  const clock = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  return mode === 'video'
    ? `📹 Group video call · ${clock}`
    : `📞 Group voice call · ${clock}`;
}
