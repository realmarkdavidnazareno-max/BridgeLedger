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
