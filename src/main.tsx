import { lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { installInspectionShield } from './utils/securityShield.ts';
import { ensureServiceWorkerRegistered } from './lib/pushNotifications.ts';
import './index.css';

installInspectionShield(import.meta.env.PROD);
void ensureServiceWorkerRegistered();

// Enforce native-app locked zoom (blocks pinch-zoom, iOS gesture zoom, and Ctrl+wheel zoom
// even on mobile browsers that ignore user-scalable=no for accessibility overrides).
if (typeof document !== 'undefined') {
  const preventMultiTouchZoom = (e: TouchEvent) => {
    if (e.touches.length > 1) {
      e.preventDefault();
    }
  };
  const preventGestureZoom = (e: Event) => {
    e.preventDefault();
  };
  const preventWheelZoom = (e: WheelEvent) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
    }
  };

  let lastTouchEnd = 0;
  const preventDoubleTapZoom = (e: TouchEvent) => {
    const target = e.target as HTMLElement | null;
    if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
    const now = Date.now();
    if (now - lastTouchEnd <= 300) {
      e.preventDefault();
    }
    lastTouchEnd = now;
  };

  document.addEventListener('touchmove', preventMultiTouchZoom, { passive: false });
  document.addEventListener('touchend', preventDoubleTapZoom, { passive: false });
  document.addEventListener('gesturestart', preventGestureZoom, { passive: false });
  document.addEventListener('gesturechange', preventGestureZoom, { passive: false });
  document.addEventListener('gestureend', preventGestureZoom, { passive: false });
  document.addEventListener('wheel', preventWheelZoom, { passive: false });
}

const isStandaloneAdminRoute =
  typeof window !== 'undefined' && /^\/admin(?:\.html)?(?:\/|$)/.test(window.location.pathname);

const StandaloneAdminApp = lazy(() => import('./components/StandaloneAdminApp.tsx'));

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    {isStandaloneAdminRoute ? (
      <Suspense
        fallback={
          <div className="min-h-screen bg-slate-950 text-slate-300 flex items-center justify-center text-sm">
            Loading Admin Console…
          </div>
        }
      >
        <StandaloneAdminApp />
      </Suspense>
    ) : (
      <App />
    )}
  </ErrorBoundary>
);
