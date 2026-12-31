import React, { useEffect, useState } from 'react';
import {
  ExternalLink,
  Eye,
  Maximize2,
  Minimize2,
  Monitor,
  Radio,
  RefreshCw,
  Smartphone,
  Tablet,
} from 'lucide-react';

type ViewportPreset = 'phone' | 'tablet' | 'desktop';
type AppViewMode = 'live' | 'preview';

interface AdminLiveAppViewProps {
  compact?: boolean;
  variant?: 'full' | 'compact' | 'overview';
  onExpand?: () => void;
}

const VIEWPORT_CONFIG: Record<
  ViewportPreset,
  { label: string; widthClass: string; heightPx: number; desc: string }
> = {
  phone: {
    label: 'Phone',
    widthClass: 'w-[320px] max-w-full',
    heightPx: 600,
    desc: '320 × 600',
  },
  tablet: {
    label: 'Tablet',
    widthClass: 'w-full',
    heightPx: 820,
    desc: 'Full screen',
  },
  desktop: {
    label: 'Desktop',
    widthClass: 'w-full',
    heightPx: 680,
    desc: 'Full width',
  },
};

// Authentic 390×820 mobile screen scaled down cleanly to fit comfortably in Overview
const OVERVIEW_PHONE_NATIVE_W = 390;
const OVERVIEW_PHONE_NATIVE_H = 820;
const OVERVIEW_PHONE_SCALE = 0.61; // ~238 × 500 px crisp screen

export const AdminLiveAppView: React.FC<AdminLiveAppViewProps> = ({
  compact = false,
  variant,
  onExpand,
}) => {
  const [mode, setMode] = useState<AppViewMode>('live');
  const [viewport, setViewport] = useState<ViewportPreset>('phone');
  const [reloadKey, setReloadKey] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    if (!isFullscreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsFullscreen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isFullscreen]);

  const effectiveVariant = variant ?? (compact ? 'compact' : 'full');
  const isCompact = effectiveVariant === 'compact';
  const isOverview = effectiveVariant === 'overview';
  const frameSrc = `/?adminPreview=${mode === 'preview' ? '1' : '0'}`;

  if (isOverview) {
    const scaledW = Math.round(OVERVIEW_PHONE_NATIVE_W * OVERVIEW_PHONE_SCALE);
    const scaledH = Math.round(OVERVIEW_PHONE_NATIVE_H * OVERVIEW_PHONE_SCALE);

    return (
      <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/40 overflow-hidden">
        {/* Compact Phone Card Header */}
        <div className="px-3.5 py-2.5 border-b border-zinc-800/90 flex items-center justify-between gap-2">
          <div className="inline-flex items-center p-0.5 rounded-lg border border-zinc-800 bg-zinc-950">
            <button
              type="button"
              onClick={() => setMode('live')}
              className={`px-2 py-0.5 rounded-md text-[11px] font-medium cursor-pointer transition-colors ${
                mode === 'live'
                  ? 'bg-zinc-800 text-zinc-50'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Live
            </button>
            <button
              type="button"
              onClick={() => setMode('preview')}
              className={`px-2 py-0.5 rounded-md text-[11px] font-medium cursor-pointer transition-colors ${
                mode === 'preview'
                  ? 'bg-zinc-800 text-zinc-50'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Preview
            </button>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setReloadKey((k) => k + 1)}
              title="Reload phone"
              aria-label="Reload phone"
              className="p-1 rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
            {onExpand && (
              <button
                type="button"
                onClick={onExpand}
                title="Open full Live App studio"
                aria-label="Open full Live App studio"
                className="p-1 rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 cursor-pointer"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Sleek Small Scaled Cellphone */}
        <div className="py-4 px-3 flex flex-col items-center justify-center bg-zinc-950/50">
          <div className="rounded-[2rem] p-2 bg-zinc-900 border border-zinc-700/80 shadow-xl">
            <div className="flex items-center justify-center pb-1.5">
              <div className="w-14 h-2.5 rounded-full bg-zinc-950 border border-zinc-800" />
            </div>
            <div
              className="relative overflow-hidden rounded-[1.45rem] bg-[#0B0F1A]"
              style={{ width: scaledW, height: scaledH }}
            >
              <iframe
                key={`overview-${mode}-${reloadKey}`}
                src={frameSrc}
                title="BudgetLedger Overview Phone Preview"
                allow="camera; microphone; autoplay; clipboard-write"
                className="border-0 bg-[#0B0F1A] origin-top-left"
                style={{
                  width: OVERVIEW_PHONE_NATIVE_W,
                  height: OVERVIEW_PHONE_NATIVE_H,
                  transform: `scale(${OVERVIEW_PHONE_SCALE})`,
                }}
              />
            </div>
            <div className="flex items-center justify-center pt-1.5">
              <div className="w-16 h-1 rounded-full bg-zinc-700/70" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  const activePreset = VIEWPORT_CONFIG[isCompact ? 'phone' : viewport];
  const isTabletFull = !isCompact && viewport === 'tablet';
  const expandFullScreen = isFullscreen || isTabletFull;

  return (
    <section
      className={
        isFullscreen
          ? 'fixed inset-0 z-50 bg-zinc-950 flex flex-col'
          : isCompact
            ? 'space-y-3'
            : isTabletFull
              ? 'space-y-3'
              : 'space-y-5'
      }
    >
      {!isCompact && !isFullscreen && !isTabletFull && (
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-zinc-800/90">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold tracking-tight text-zinc-50">
              Live App &amp; Preview
            </h2>
            <p className="text-xs text-zinc-400">
              Inspect and interact with the live BudgetLedger app across mobile, tablet, and desktop viewports.
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-zinc-400 whitespace-nowrap">
            {mode === 'live' ? 'Live session' : 'Preview frame'} · {activePreset.desc}
          </span>
        </div>
      )}

      {/* Workspace Control Bar */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2.5 ${
          isFullscreen
            ? 'px-3 py-2 border-b border-zinc-800 bg-zinc-900 shrink-0'
            : 'rounded-xl border border-zinc-800/90 bg-zinc-900/70 px-3 py-2.5'
        }`}
      >
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center p-0.5 rounded-lg border border-zinc-800 bg-zinc-950">
            <button
              type="button"
              onClick={() => setMode('live')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors whitespace-nowrap ${
                mode === 'live'
                  ? 'bg-zinc-800 text-zinc-50'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Radio className="w-3 h-3" />
              <span>Live</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('preview')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors whitespace-nowrap ${
                mode === 'preview'
                  ? 'bg-zinc-800 text-zinc-50'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Eye className="w-3 h-3" />
              <span>Preview</span>
            </button>
          </div>

          {!isCompact && (
            <div className="inline-flex items-center p-0.5 rounded-lg border border-zinc-800 bg-zinc-950">
              {(
                [
                  { id: 'phone', icon: Smartphone, label: 'Phone' },
                  { id: 'tablet', icon: Tablet, label: 'Tablet' },
                  { id: 'desktop', icon: Monitor, label: 'Desktop' },
                ] as const
              ).map(({ id, icon: Icon, label }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setViewport(id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors whitespace-nowrap ${
                    viewport === id
                      ? 'bg-zinc-800 text-zinc-50'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{label}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {!isCompact && (
            <button
              type="button"
              onClick={() => setIsFullscreen((v) => !v)}
              title={isFullscreen ? 'Exit full screen' : 'Full screen'}
              aria-label={isFullscreen ? 'Exit full screen' : 'Full screen'}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-zinc-800 text-xs font-medium text-zinc-300 hover:text-zinc-100 hover:bg-zinc-800 whitespace-nowrap cursor-pointer"
            >
              {isFullscreen ? (
                <>
                  <Minimize2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Exit</span>
                </>
              ) : (
                <>
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Full screen</span>
                </>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            title="Reload app frame"
            aria-label="Reload app frame"
            className="p-1.5 rounded-lg border border-zinc-800 text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
          <a
            href="/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-zinc-800 text-xs font-medium text-zinc-300 hover:text-zinc-100 hover:bg-zinc-800 whitespace-nowrap"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span className={isCompact ? 'hidden' : 'hidden sm:inline'}>Open tab</span>
          </a>
        </div>
      </div>

      {/* Embedded Device Viewport */}
      <div
        className={
          isFullscreen
            ? 'flex-1 min-h-0 flex justify-center bg-zinc-950'
            : expandFullScreen
              ? 'w-full rounded-xl overflow-hidden border border-zinc-800/90 bg-[#0B0F1A]'
              : `flex justify-center ${
                  isCompact ? '' : 'rounded-xl border border-zinc-800/90 bg-zinc-950/60 p-4 sm:p-6'
                }`
        }
      >
        <div
          className={`${isFullscreen && viewport === 'phone' ? 'w-[390px] max-w-full my-4' : activePreset.widthClass} transition-opacity duration-200 ${
            !isCompact && viewport === 'phone'
              ? 'rounded-[2rem] p-2 bg-zinc-900 border border-zinc-700/80 shadow-2xl'
              : expandFullScreen || isFullscreen
                ? 'w-full h-full bg-[#0B0F1A]'
                : 'rounded-xl overflow-hidden bg-zinc-900 border border-zinc-800 shadow-2xl'
          }`}
        >
          {!isCompact && viewport === 'phone' && (
            <div className="flex items-center justify-center pb-1.5">
              <div className="w-16 h-3 rounded-full bg-zinc-950 border border-zinc-800" />
            </div>
          )}

          {(isCompact || (!isFullscreen && !isTabletFull && viewport === 'desktop')) && (
            <div className="h-8 px-3 bg-zinc-900 border-b border-zinc-800 flex items-center justify-between gap-2 text-[11px] text-zinc-400">
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-zinc-700" />
                <span className="w-2.5 h-2.5 rounded-full bg-zinc-700" />
                <span className="w-2.5 h-2.5 rounded-full bg-zinc-700" />
              </div>
              <span className="font-mono truncate text-zinc-300">
                budgetledger.app {mode === 'preview' ? '· preview' : '· live'}
              </span>
              <span className="w-10" />
            </div>
          )}

          <div
            className={`relative w-full bg-[#0B0F1A] overflow-hidden ${
              !isCompact && viewport === 'phone' ? 'rounded-[1.45rem]' : ''
            }`}
            style={{
              height: isFullscreen
                ? viewport === 'phone'
                  ? 'calc(100vh - 96px)'
                  : '100%'
                : isCompact
                  ? 560
                  : isTabletFull
                    ? 'calc(100vh - 150px)'
                    : activePreset.heightPx,
              minHeight: isTabletFull && !isFullscreen ? 680 : undefined,
            }}
          >
            <iframe
              key={`${mode}-${viewport}-${reloadKey}`}
              src={frameSrc}
              title="BudgetLedger Live App Preview"
              allow="camera; microphone; autoplay; clipboard-write"
              className="w-full h-full border-0 bg-[#0B0F1A]"
            />
          </div>
        </div>
      </div>
    </section>
  );
};
