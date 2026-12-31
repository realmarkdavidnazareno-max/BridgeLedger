export interface MediaCoordinator {
  register: (id: string, pauseFn: () => void) => () => void;
  notifyStarted: (id: string) => void;
  pauseAll: (exceptId?: string) => void;
  size: () => number;
}

/**
 * Creates a lightweight playback coordinator so at most one video, song, or Daylife
 * stage plays at a time across the feed, boards, and message threads.
 */
export function createMediaCoordinator(): MediaCoordinator {
  const controllers = new Map<string, () => void>();

  const pauseAll = (exceptId?: string) => {
    for (const [controllerId, pauseFn] of controllers.entries()) {
      if (exceptId !== undefined && controllerId === exceptId) continue;
      try {
        pauseFn();
      } catch {
        // Ignore stale DOM element errors during teardown
      }
    }
  };

  return {
    register(id: string, pauseFn: () => void) {
      controllers.set(id, pauseFn);
      return () => {
        if (controllers.get(id) === pauseFn) {
          controllers.delete(id);
        }
      };
    },
    notifyStarted(id: string) {
      pauseAll(id);
    },
    pauseAll,
    size() {
      return controllers.size;
    },
  };
}

export const mediaCoordinator = createMediaCoordinator();

let audioUnlocked = false;
let unlockListenerAttached = false;
const unlockSubscribers = new Set<() => void>();

function markAudioUnlocked() {
  if (audioUnlocked) return;
  audioUnlocked = true;
  if (typeof window !== 'undefined') {
    window.removeEventListener('pointerdown', markAudioUnlocked, true);
    window.removeEventListener('touchstart', markAudioUnlocked, true);
    window.removeEventListener('keydown', markAudioUnlocked, true);
  }
  const callbacks = Array.from(unlockSubscribers);
  unlockSubscribers.clear();
  for (const cb of callbacks) {
    try {
      cb();
    } catch {
      // Ignore stale subscriber errors
    }
  }
}

function ensureUnlockListeners() {
  if (audioUnlocked || unlockListenerAttached || typeof window === 'undefined') return;
  unlockListenerAttached = true;
  window.addEventListener('pointerdown', markAudioUnlocked, true);
  window.addEventListener('touchstart', markAudioUnlocked, true);
  window.addEventListener('keydown', markAudioUnlocked, true);
}

/**
 * Returns whether the user has performed a gesture that typically unlocks
 * unmuted HTMLMediaElement autoplay in modern browsers.
 */
export function isAudioUnlocked(): boolean {
  return audioUnlocked;
}

/**
 * Invokes the callback once after the first user interaction (pointerdown,
 * touchstart, or keydown), or immediately if already unlocked.
 */
export function subscribeAudioUnlock(callback: () => void): () => void {
  if (audioUnlocked) {
    return () => {};
  }
  ensureUnlockListeners();
  unlockSubscribers.add(callback);
  return () => {
    unlockSubscribers.delete(callback);
  };
}

