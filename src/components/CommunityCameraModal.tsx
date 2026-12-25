import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  ImagePlus,
  RefreshCw,
  RotateCcw,
  Trash2,
  Undo2,
  X,
  Zap,
  ZapOff,
} from 'lucide-react';
import type { SocialPostKind } from '../types';
import {
  CAMERA_LAYOUT_PRESETS,
  clearSlotAt,
  computeCoverCropRect,
  countFilledSlots,
  fillSlotAt,
  findLastFilledSlotIndex,
  findNextEmptySlotIndex,
  getCameraLayoutPreset,
  isCameraLayoutComplete,
  resizeSlotsForPreset,
  type CameraLayoutPresetId,
} from '../utils/cameraLayout';

interface SlotPhoto {
  url: string;
  source: 'camera' | 'gallery';
  mirrored?: boolean;
}

interface CommunityCameraModalProps {
  open: boolean;
  title?: string;
  /** Opens directly in multi-slot Instagram-style Layout mode when true */
  initialLayoutMode?: boolean;
  /** Hide layout toggle for avatar/cover single-shot flows */
  allowLayoutMode?: boolean;
  /** Show bottom POST · DAYLIFE · REEL switcher bar matching Instagram camera */
  showModeStrip?: boolean;
  activeMode?: SocialPostKind;
  onModeChange?: (mode: SocialPostKind) => void;
  onCapture: (file: File) => void;
  onClose: () => void;
}

const LayoutModeIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
    <rect x="3.5" y="3.5" width="17" height="17" rx="4.5" stroke="currentColor" strokeWidth="2" />
    <line x1="12" y1="3.5" x2="12" y2="20.5" stroke="currentColor" strokeWidth="2" />
    <line x1="12" y1="12" x2="20.5" y2="12" stroke="currentColor" strokeWidth="2" />
  </svg>
);

const PresetGridGlyph: React.FC<{ presetId: CameraLayoutPresetId; className?: string }> = ({
  presetId,
  className = 'w-5 h-5',
}) => {
  switch (presetId) {
    case '1x3-rows':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
          <rect x="4" y="3.5" width="16" height="17" rx="3.5" stroke="currentColor" strokeWidth="2" />
          <line x1="4" y1="9.2" x2="20" y2="9.2" stroke="currentColor" strokeWidth="1.9" />
          <line x1="4" y1="14.8" x2="20" y2="14.8" stroke="currentColor" strokeWidth="1.9" />
        </svg>
      );
    case '2x3':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
          <rect x="4" y="3.5" width="16" height="17" rx="3.5" stroke="currentColor" strokeWidth="2" />
          <line x1="12" y1="3.5" x2="12" y2="20.5" stroke="currentColor" strokeWidth="1.9" />
          <line x1="4" y1="9.2" x2="20" y2="9.2" stroke="currentColor" strokeWidth="1.9" />
          <line x1="4" y1="14.8" x2="20" y2="14.8" stroke="currentColor" strokeWidth="1.9" />
        </svg>
      );
    case '1x2-rows':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
          <rect x="4" y="3.5" width="16" height="17" rx="3.5" stroke="currentColor" strokeWidth="2" />
          <line x1="4" y1="12" x2="20" y2="12" stroke="currentColor" strokeWidth="2" />
        </svg>
      );
    case '1x2-cols':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
          <rect x="4" y="3.5" width="16" height="17" rx="3.5" stroke="currentColor" strokeWidth="2" />
          <line x1="12" y1="3.5" x2="12" y2="20.5" stroke="currentColor" strokeWidth="2" />
        </svg>
      );
    case '1+2-left':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
          <rect x="4" y="3.5" width="16" height="17" rx="3.5" stroke="currentColor" strokeWidth="2" />
          <line x1="12" y1="3.5" x2="12" y2="20.5" stroke="currentColor" strokeWidth="2" />
          <line x1="12" y1="12" x2="20" y2="12" stroke="currentColor" strokeWidth="2" />
        </svg>
      );
    case '2x2':
    default:
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
          <rect x="4" y="3.5" width="16" height="17" rx="3.5" stroke="currentColor" strokeWidth="2" />
          <line x1="12" y1="3.5" x2="12" y2="20.5" stroke="currentColor" strokeWidth="2" />
          <line x1="4" y1="12" x2="20" y2="12" stroke="currentColor" strokeWidth="2" />
        </svg>
      );
  }
};

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not read slot image'));
    img.src = src;
  });
}

async function composeLayoutCanvasFile(params: {
  presetId: CameraLayoutPresetId;
  slots: ReadonlyArray<SlotPhoto | null>;
  outWidth: number;
  outHeight: number;
}): Promise<{ file: File; previewUrl: string }> {
  const preset = getCameraLayoutPreset(params.presetId);
  const canvas = document.createElement('canvas');
  canvas.width = params.outWidth;
  canvas.height = params.outHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is unavailable on this device.');

  ctx.fillStyle = '#09090b';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  for (let i = 0; i < preset.slots.length; i += 1) {
    const slotRect = preset.slots[i];
    const photo = params.slots[i];
    const dx = Math.round(slotRect.x * canvas.width);
    const dy = Math.round(slotRect.y * canvas.height);
    const dw = Math.round((slotRect.x + slotRect.w) * canvas.width) - dx;
    const dh = Math.round((slotRect.y + slotRect.h) * canvas.height) - dy;

    if (!photo) {
      ctx.fillStyle = '#18181b';
      ctx.fillRect(dx, dy, dw, dh);
      continue;
    }

    const img = await loadImage(photo.url);
    const crop = computeCoverCropRect(
      img.naturalWidth || img.width || 1,
      img.naturalHeight || img.height || 1,
      dw,
      dh
    );

    ctx.save();
    ctx.beginPath();
    ctx.rect(dx, dy, dw, dh);
    ctx.clip();
    ctx.drawImage(img, crop.sx, crop.sy, crop.sw, crop.sh, dx, dy, dw, dh);
    ctx.restore();
  }

  // Crisp subtle hairline dividers matching Instagram Layout
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = Math.max(2, Math.round(canvas.width / 540));
  for (const slotRect of preset.slots) {
    const dx = Math.round(slotRect.x * canvas.width);
    const dy = Math.round(slotRect.y * canvas.height);
    const dw = Math.round((slotRect.x + slotRect.w) * canvas.width) - dx;
    const dh = Math.round((slotRect.y + slotRect.h) * canvas.height) - dy;
    if (dx > 0) {
      ctx.beginPath();
      ctx.moveTo(dx, dy);
      ctx.lineTo(dx, dy + dh);
      ctx.stroke();
    }
    if (dy > 0) {
      ctx.beginPath();
      ctx.moveTo(dx, dy);
      ctx.lineTo(dx + dw, dy);
      ctx.stroke();
    }
  }

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.9)
  );
  if (!blob) throw new Error('Could not export collage layout.');
  const file = new File([blob], `layout-${params.presetId}-${Date.now()}.jpg`, {
    type: 'image/jpeg',
  });
  const previewUrl = URL.createObjectURL(blob);
  return { file, previewUrl };
}

export const CommunityCameraModal: React.FC<CommunityCameraModalProps> = ({
  open,
  title = 'Take a photo',
  initialLayoutMode = false,
  allowLayoutMode = true,
  showModeStrip = false,
  activeMode = 'post',
  onModeChange,
  onCapture,
  onClose,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const slotPickerRef = useRef<HTMLInputElement>(null);
  const slotUrlsRef = useRef<Set<string>>(new Set());

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [starting, setStarting] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [flashOn, setFlashOn] = useState(false);
  const [screenFlashPulse, setScreenFlashPulse] = useState(false);

  // Layout mode state
  const [layoutMode, setLayoutMode] = useState<boolean>(allowLayoutMode && initialLayoutMode);
  const [presetId, setPresetId] = useState<CameraLayoutPresetId>('2x2');
  const [gridPickerOpen, setGridPickerOpen] = useState(false);
  const [slots, setSlots] = useState<Array<SlotPhoto | null>>(() => [null, null, null, null]);
  const [selectedSlotIdx, setSelectedSlotIdx] = useState<number | null>(null);
  const [targetPickSlotIdx, setTargetPickSlotIdx] = useState<number | null>(null);
  const [composing, setComposing] = useState(false);

  // Single photo or composed final layout review
  const [capturedUrl, setCapturedUrl] = useState<string | null>(null);
  const [capturedFile, setCapturedFile] = useState<File | null>(null);
  const [capturedFromLayout, setCapturedFromLayout] = useState(false);
  const [lastGalleryThumb, setLastGalleryThumb] = useState<string | null>(null);

  const preset = getCameraLayoutPreset(presetId);
  const totalSlots = preset.slots.length;
  const filledCount = countFilledSlots(slots, totalSlots);
  const allSlotsFilled = isCameraLayoutComplete(slots, totalSlots);
  const nextEmptyIdx = findNextEmptySlotIndex(slots, totalSlots);
  const activeLiveSlotIdx =
    selectedSlotIdx !== null && selectedSlotIdx < totalSlots && !slots[selectedSlotIdx]
      ? selectedSlotIdx
      : nextEmptyIdx;

  const trackObjectUrl = useCallback((url: string) => {
    slotUrlsRef.current.add(url);
    return url;
  }, []);

  const revokeAllSlotUrls = useCallback(() => {
    slotUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    slotUrlsRef.current.clear();
  }, []);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const applyTorchConstraint = useCallback(async (enabled: boolean) => {
    const track = streamRef.current?.getVideoTracks?.()[0];
    if (!track || typeof track.applyConstraints !== 'function') return false;
    try {
      await track.applyConstraints({
        advanced: [{ torch: enabled } as MediaTrackConstraintSet],
      });
      return true;
    } catch {
      return false;
    }
  }, []);

  const startCamera = useCallback(
    async (mode: 'environment' | 'user') => {
      stopStream();
      setStarting(true);
      setCameraError(null);
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setCameraError('Live camera unavailable here. Tap any tile or + to add photos.');
        setStarting(false);
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: mode },
            width: { ideal: 1280 },
            height: { ideal: 1280 },
          },
          audio: false,
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => undefined);
        }
      } catch {
        setCameraError('Camera access blocked. Tap any tile or + to pick photos from your device.');
      } finally {
        setStarting(false);
      }
    },
    [stopStream]
  );

  // Sync initial layout mode when modal opens
  useEffect(() => {
    if (!open) {
      stopStream();
      if (capturedUrl) URL.revokeObjectURL(capturedUrl);
      revokeAllSlotUrls();
      setCapturedUrl(null);
      setCapturedFile(null);
      setCapturedFromLayout(false);
      setSlots(resizeSlotsForPreset([], getCameraLayoutPreset('2x2').slots.length));
      setSelectedSlotIdx(null);
      setGridPickerOpen(false);
      setFlashOn(false);
      setCameraError(null);
      setLastGalleryThumb(null);
      return;
    }
    setLayoutMode(allowLayoutMode && initialLayoutMode);
  }, [open, allowLayoutMode, initialLayoutMode]);

  // Start/stop camera cleanly depending on modal state and whether review screen is open
  useEffect(() => {
    if (!open || capturedUrl) {
      stopStream();
      return;
    }
    const shouldShowLiveVideo = !layoutMode || activeLiveSlotIdx !== -1;
    if (!shouldShowLiveVideo) {
      stopStream();
      return;
    }
    void startCamera(facingMode);
    return () => {
      stopStream();
    };
  }, [open, facingMode, capturedUrl, layoutMode, activeLiveSlotIdx, startCamera, stopStream]);

  // Re-attach active stream to <video> when moving to next layout slot
  useEffect(() => {
    const video = videoRef.current;
    if (video && streamRef.current && video.srcObject !== streamRef.current) {
      video.srcObject = streamRef.current;
      void video.play().catch(() => undefined);
    }
  }, [activeLiveSlotIdx, layoutMode]);

  // Lock background scroll and support Escape close
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        handleClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  if (!open) return null;

  const triggerShutterFlash = () => {
    if (!flashOn) return;
    setScreenFlashPulse(true);
    window.setTimeout(() => setScreenFlashPulse(false), 160);
  };

  const toggleFlash = async () => {
    const next = !flashOn;
    setFlashOn(next);
    if (facingMode === 'environment') {
      await applyTorchConstraint(next);
    }
  };

  const handleClose = () => {
    stopStream();
    if (capturedUrl) URL.revokeObjectURL(capturedUrl);
    revokeAllSlotUrls();
    setCapturedUrl(null);
    setCapturedFile(null);
    setCapturedFromLayout(false);
    setSelectedSlotIdx(null);
    setGridPickerOpen(false);
    onClose();
  };

  const captureFrameFromVideo = async (): Promise<SlotPhoto | null> => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return null;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    if (facingMode === 'user') {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.9)
    );
    if (!blob) return null;
    const url = trackObjectUrl(URL.createObjectURL(blob));
    return { url, source: 'camera', mirrored: facingMode === 'user' };
  };

  const handleSelectPreset = (nextPresetId: CameraLayoutPresetId) => {
    const nextPreset = getCameraLayoutPreset(nextPresetId);
    setPresetId(nextPresetId);
    setSlots((prev) => resizeSlotsForPreset(prev, nextPreset.slots.length));
    setSelectedSlotIdx(null);
    setGridPickerOpen(false);
  };

  const handleExitOrToggleLayout = () => {
    if (!allowLayoutMode) return;
    if (layoutMode) {
      setLayoutMode(false);
      setGridPickerOpen(false);
      setSelectedSlotIdx(null);
    } else {
      setLayoutMode(true);
      setSlots((prev) => resizeSlotsForPreset(prev, preset.slots.length));
    }
  };

  const handleSnapSingle = async () => {
    triggerShutterFlash();
    const frame = await captureFrameFromVideo();
    if (!frame) return;
    const resp = await fetch(frame.url);
    const blob = await resp.blob();
    const file = new File([blob], `camera-${Date.now()}.jpg`, { type: 'image/jpeg' });
    stopStream();
    setCapturedFromLayout(false);
    setCapturedFile(file);
    setCapturedUrl(frame.url);
  };

  const handleSnapLayoutSlot = async () => {
    const slotIdx = activeLiveSlotIdx;
    if (slotIdx === -1) {
      await handleComposeLayout();
      return;
    }
    triggerShutterFlash();
    const frame = await captureFrameFromVideo();
    if (!frame) {
      // If live camera isn't ready/available, open gallery picker for this slot
      setTargetPickSlotIdx(slotIdx);
      slotPickerRef.current?.click();
      return;
    }
    setSlots((prev) => fillSlotAt(prev, slotIdx, frame));
    setLastGalleryThumb(frame.url);
    setSelectedSlotIdx(null);
  };

  const handleGalleryFilesSelected = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
    if (files.length === 0) return;

    if (!layoutMode) {
      if (files.length === 1) {
        onCapture(files[0]);
        handleClose();
        return;
      }
      // Selecting multiple photos in normal camera auto-enters Layout mode!
      const autoPreset: CameraLayoutPresetId =
        files.length <= 2 ? '1x2-rows' : files.length <= 3 ? '1x3-rows' : files.length <= 4 ? '2x2' : '2x3';
      const targetPreset = getCameraLayoutPreset(autoPreset);
      const nextSlots: Array<SlotPhoto | null> = Array.from(
        { length: targetPreset.slots.length },
        () => null
      );
      files.slice(0, targetPreset.slots.length).forEach((f, idx) => {
        const u = trackObjectUrl(URL.createObjectURL(f));
        nextSlots[idx] = { url: u, source: 'gallery' };
      });
      setPresetId(autoPreset);
      setSlots(nextSlots);
      setLayoutMode(true);
      setLastGalleryThumb(nextSlots[0]?.url || null);
      setSelectedSlotIdx(null);
      return;
    }

    // Fill active slot first, then subsequent empty slots
    setSlots((prev) => {
      const next = resizeSlotsForPreset(prev, totalSlots);
      let cursor =
        targetPickSlotIdx !== null && targetPickSlotIdx < totalSlots
          ? targetPickSlotIdx
          : findNextEmptySlotIndex(next, totalSlots);
      if (cursor === -1) cursor = 0;

      let lastUrl: string | null = null;
      for (let i = 0; i < files.length; i += 1) {
        const url = trackObjectUrl(URL.createObjectURL(files[i]));
        lastUrl = url;
        next[cursor] = { url, source: 'gallery' };
        const upcomingEmpty = findNextEmptySlotIndex(next, totalSlots);
        if (i < files.length - 1) {
          cursor = upcomingEmpty !== -1 ? upcomingEmpty : Math.min(totalSlots - 1, cursor + 1);
        }
      }
      if (lastUrl) setLastGalleryThumb(lastUrl);
      return next;
    });
    setTargetPickSlotIdx(null);
    setSelectedSlotIdx(null);
  };

  const handleComposeLayout = async () => {
    if (composing || filledCount === 0) return;
    setComposing(true);
    try {
      const isVerticalStory = activeMode === 'daylife' || activeMode === 'reel';
      const outWidth = 1080;
      const outHeight = isVerticalStory ? 1920 : 1350;
      const { file, previewUrl } = await composeLayoutCanvasFile({
        presetId,
        slots,
        outWidth,
        outHeight,
      });
      stopStream();
      setCapturedFromLayout(true);
      setCapturedFile(file);
      setCapturedUrl(previewUrl);
    } catch {
      // Leave user in layout mode to retry
    } finally {
      setComposing(false);
    }
  };

  const handleUndoLastSlot = () => {
    const lastIdx = findLastFilledSlotIndex(slots);
    if (lastIdx === -1) return;
    setSlots((prev) => clearSlotAt(prev, lastIdx));
    setSelectedSlotIdx(null);
  };

  const handleClearAllSlots = () => {
    setSlots(Array.from({ length: totalSlots }, () => null));
    setSelectedSlotIdx(null);
  };

  const handleRetakeReview = () => {
    if (capturedUrl) {
      URL.revokeObjectURL(capturedUrl);
      slotUrlsRef.current.delete(capturedUrl);
    }
    setCapturedUrl(null);
    setCapturedFile(null);
    setCapturedFromLayout(false);
  };

  const handleConfirmUse = () => {
    if (!capturedFile) return;
    onCapture(capturedFile);
    handleClose();
  };

  const handleDownloadComposed = () => {
    if (!capturedUrl || !capturedFile) return;
    const link = document.createElement('a');
    link.href = capturedUrl;
    link.download = capturedFile.name;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const modeItems: ReadonlyArray<{ id: SocialPostKind; label: string }> = [
    { id: 'post', label: 'POST' },
    { id: 'daylife', label: 'DAYLIFE' },
    { id: 'reel', label: 'REEL' },
  ];

  const modal = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={layoutMode ? 'Photo layout camera' : title}
      className="fixed inset-0 z-[130] bg-black text-white flex flex-col select-none overflow-hidden"
    >
      {/* Hidden Gallery Pickers */}
      <input
        ref={galleryInputRef}
        type="file"
        multiple={allowLayoutMode}
        accept="image/jpeg,image/png,image/webp,image/*"
        className="hidden"
        onChange={(e) => {
          handleGalleryFilesSelected(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={slotPickerRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/*"
        className="hidden"
        onChange={(e) => {
          handleGalleryFilesSelected(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Screen Flash Pulse */}
      {screenFlashPulse && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-[140] bg-white/85"
        />
      )}

      {/* ========================= FINAL PREVIEW / REVIEW SCREEN ========================= */}
      {capturedUrl ? (
        <>
          <div className="flex items-center justify-between px-4 py-3 sm:px-6 bg-black/80 backdrop-blur-md z-20 shrink-0">
            <button
              type="button"
              onClick={handleRetakeReview}
              aria-label="Back to editing"
              className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
            <span className="text-xs font-semibold tracking-wider uppercase text-white/85">
              {capturedFromLayout ? `${preset.shortLabel} Layout Ready` : 'Preview'}
            </span>
            <button
              type="button"
              onClick={handleDownloadComposed}
              aria-label="Download image"
              title="Save copy"
              className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer transition-colors"
            >
              <Download className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 min-h-0 flex items-center justify-center p-3 sm:p-6 bg-black">
            <img
              src={capturedUrl}
              alt="Composed layout preview"
              className="max-w-full max-h-full rounded-2xl object-contain shadow-2xl ring-1 ring-white/12"
            />
          </div>

          <div className="px-4 py-4 sm:px-6 bg-black border-t border-white/10 flex items-center justify-between gap-3 shrink-0 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <button
              type="button"
              onClick={handleRetakeReview}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-white/12 hover:bg-white/20 text-sm font-semibold cursor-pointer transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              <span>{capturedFromLayout ? 'Edit layout' : 'Retake'}</span>
            </button>

            <button
              type="button"
              onClick={handleConfirmUse}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-white text-slate-950 hover:bg-white/90 text-sm font-bold cursor-pointer transition-all active:scale-95"
            >
              <Check className="w-4 h-4" />
              <span>{capturedFromLayout ? 'Use layout' : 'Use photo'}</span>
            </button>
          </div>
        </>
      ) : (
        /* ========================= LIVE FULL-SCREEN CAMERA / LAYOUT STAGE ========================= */
        <>
          <div className="relative flex-1 min-h-0 overflow-hidden bg-[#141416]">
            {/* Top Translucent Camera Bar (matches reference screenshots) */}
            <div className="absolute inset-x-0 top-0 z-30 flex items-center justify-between px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 bg-gradient-to-b from-black/55 to-transparent pointer-events-none">
              <button
                type="button"
                onClick={handleClose}
                aria-label="Close camera"
                className="pointer-events-auto w-10 h-10 rounded-full flex items-center justify-center text-white drop-shadow-md hover:bg-white/15 cursor-pointer transition-colors"
              >
                <X className="w-7 h-7 stroke-[2]" />
              </button>

              <button
                type="button"
                onClick={() => void toggleFlash()}
                aria-label={flashOn ? 'Turn flash off' : 'Turn flash on'}
                title={flashOn ? 'Flash on' : 'Flash off'}
                className="pointer-events-auto w-10 h-10 rounded-full flex items-center justify-center text-white drop-shadow-md hover:bg-white/15 cursor-pointer transition-colors"
              >
                {flashOn ? (
                  <Zap className="w-6 h-6 text-amber-300 fill-amber-300" />
                ) : (
                  <ZapOff className="w-6 h-6" />
                )}
              </button>

              {layoutMode && filledCount > 0 ? (
                <button
                  type="button"
                  onClick={handleClearAllSlots}
                  aria-label="Clear all layout photos"
                  title="Reset grid"
                  className="pointer-events-auto h-9 px-3 rounded-full bg-black/45 hover:bg-black/70 text-white text-xs font-semibold backdrop-blur-xs cursor-pointer transition-colors"
                >
                  Clear
                </button>
              ) : (
                <div className="w-10 h-10" aria-hidden="true" />
              )}
            </div>

            {/* Viewport Content: Normal Camera OR Multi-Slot Instagram Layout Grid */}
            {!layoutMode ? (
              <div className="relative w-full h-full bg-black">
                {cameraError ? (
                  <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center gap-4">
                    <Camera className="w-12 h-12 text-white/35" />
                    <p className="text-sm text-white/80 max-w-xs leading-relaxed">{cameraError}</p>
                    <button
                      type="button"
                      onClick={() => galleryInputRef.current?.click()}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-white text-slate-950 text-xs font-bold cursor-pointer"
                    >
                      <ImagePlus className="w-4 h-4" />
                      <span>Choose photo or layout</span>
                    </button>
                  </div>
                ) : (
                  <>
                    <video
                      ref={videoRef}
                      autoPlay
                      playsInline
                      muted
                      className={`w-full h-full object-cover ${facingMode === 'user' ? 'scale-x-[-1]' : ''}`}
                    />
                    {starting && (
                      <div className="absolute inset-0 bg-black/40 flex items-center justify-center text-xs text-white/80">
                        Starting camera…
                      </div>
                    )}
                  </>
                )}
              </div>
            ) : (
              <div className="relative w-full h-full bg-[#1a1a1d]">
                {preset.slots.map((rect, idx) => {
                  const photo = slots[idx];
                  const isLiveCell = !photo && idx === activeLiveSlotIdx;
                  const isSelected = selectedSlotIdx === idx;
                  const cellStyle: React.CSSProperties = {
                    left: `${rect.x * 100}%`,
                    top: `${rect.y * 100}%`,
                    width: `${rect.w * 100}%`,
                    height: `${rect.h * 100}%`,
                  };

                  return (
                    <div
                      key={rect.id}
                      style={cellStyle}
                      onClick={() => {
                        if (photo) {
                          setSelectedSlotIdx((prev) => (prev === idx ? null : idx));
                        } else if (cameraError) {
                          setTargetPickSlotIdx(idx);
                          slotPickerRef.current?.click();
                        } else {
                          setSelectedSlotIdx(idx);
                        }
                      }}
                      className={`absolute overflow-hidden border border-white/25 transition-colors cursor-pointer ${
                        photo
                          ? 'bg-black'
                          : isLiveCell
                            ? 'bg-[#2a2a2e]'
                            : 'bg-[#232327] hover:bg-[#2c2c31]'
                      }`}
                    >
                      {photo ? (
                        <>
                          <img
                            src={photo.url}
                            alt={`Layout slot ${idx + 1}`}
                            className="w-full h-full object-cover"
                          />
                          {isSelected && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className="absolute inset-0 bg-black/55 backdrop-blur-[1px] flex items-center justify-center gap-2 p-2"
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setTargetPickSlotIdx(idx);
                                  slotPickerRef.current?.click();
                                }}
                                aria-label={`Replace slot ${idx + 1} from gallery`}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-white text-slate-950 text-[11px] font-bold cursor-pointer"
                              >
                                <ImagePlus className="w-3.5 h-3.5" />
                                <span>Replace</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setSlots((prev) => clearSlotAt(prev, idx));
                                  setSelectedSlotIdx(null);
                                }}
                                aria-label={`Delete slot ${idx + 1}`}
                                className="w-8 h-8 rounded-full bg-rose-600 text-white flex items-center justify-center cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          )}
                        </>
                      ) : isLiveCell && !cameraError ? (
                        <>
                          <video
                            ref={videoRef}
                            autoPlay
                            playsInline
                            muted
                            className={`w-full h-full object-cover ${facingMode === 'user' ? 'scale-x-[-1]' : ''}`}
                          />
                          {starting && (
                            <div className="absolute inset-0 bg-black/45 flex items-center justify-center text-[11px] text-white/80">
                              Starting camera…
                            </div>
                          )}
                        </>
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 text-white/45">
                          {cameraError ? (
                            <>
                              <ImagePlus className="w-5 h-5" />
                              <span className="text-[10px] font-medium">Tap to add photo</span>
                            </>
                          ) : (
                            isSelected && (
                              <span className="text-[10px] font-semibold text-white/75">
                                Active slot
                              </span>
                            )
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Right Floating Tool Rail (matches Instagram Layout screenshots!) */}
            {allowLayoutMode && (
              <div className="absolute right-3 sm:right-4 top-1/2 -translate-y-1/2 z-30 flex flex-col items-center gap-3">
                {/* Main Layout Toggle Button */}
                <button
                  type="button"
                  onClick={handleExitOrToggleLayout}
                  aria-label={layoutMode ? 'Exit layout mode' : 'Enter layout mode'}
                  title={layoutMode ? 'Exit layout mode' : 'Photo layout grid'}
                  className={`relative w-11 h-11 rounded-full flex items-center justify-center transition-all cursor-pointer shadow-lg ${
                    layoutMode
                      ? 'bg-white text-slate-950 scale-105'
                      : 'bg-black/45 hover:bg-black/65 text-white backdrop-blur-sm'
                  }`}
                >
                  <LayoutModeIcon className="w-5 h-5" />
                  {layoutMode && (
                    <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-slate-950 text-white ring-1 ring-white/60 flex items-center justify-center">
                      <X className="w-2.5 h-2.5 stroke-[3]" />
                    </span>
                  )}
                </button>

                {/* Active Grid Preset Picker + Expandable Drawer */}
                {layoutMode && (
                  <>
                    <button
                      type="button"
                      onClick={() => setGridPickerOpen((prev) => !prev)}
                      aria-label={`Change grid layout (${preset.label})`}
                      title="Change grid"
                      className="w-10 h-10 rounded-full bg-black/50 hover:bg-black/75 text-white backdrop-blur-sm flex items-center justify-center cursor-pointer transition-colors"
                    >
                      <PresetGridGlyph presetId={presetId} className="w-5 h-5" />
                    </button>

                    {gridPickerOpen && (
                      <div
                        role="radiogroup"
                        aria-label="Choose layout grid"
                        className="flex flex-col items-center gap-1.5 py-2 px-1.5 rounded-2xl bg-black/75 backdrop-blur-md ring-1 ring-white/15 shadow-xl"
                      >
                        {CAMERA_LAYOUT_PRESETS.map((opt) => {
                          const active = opt.id === presetId;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              role="radio"
                              aria-checked={active}
                              onClick={() => handleSelectPreset(opt.id)}
                              title={opt.label}
                              className={`flex flex-col items-center gap-0.5 px-2 py-1.5 rounded-xl text-[10px] font-semibold transition-all cursor-pointer ${
                                active
                                  ? 'bg-white text-slate-950'
                                  : 'text-white/80 hover:bg-white/15'
                              }`}
                            >
                              <PresetGridGlyph presetId={opt.id} className="w-4 h-4" />
                              <span>{opt.shortLabel}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => setGridPickerOpen((prev) => !prev)}
                      aria-label={gridPickerOpen ? 'Hide grid options' : 'Show grid options'}
                      className="w-8 h-8 rounded-full text-white/90 hover:bg-white/15 flex items-center justify-center cursor-pointer transition-colors"
                    >
                      {gridPickerOpen ? (
                        <ChevronUp className="w-5 h-5" />
                      ) : (
                        <ChevronDown className="w-5 h-5" />
                      )}
                    </button>

                    {filledCount > 0 && (
                      <button
                        type="button"
                        onClick={handleUndoLastSlot}
                        aria-label="Undo last photo"
                        title="Undo last"
                        className="w-9 h-9 rounded-full bg-black/50 hover:bg-black/75 text-white backdrop-blur-sm flex items-center justify-center cursor-pointer transition-colors"
                      >
                        <Undo2 className="w-4 h-4" />
                      </button>
                    )}
                  </>
                )}
              </div>
            )}

            {/* Centered Bottom Shutter / Complete Button (matches screenshots!) */}
            <div className="absolute inset-x-0 bottom-5 z-30 flex items-center justify-center gap-5 pointer-events-none">
              {layoutMode && filledCount > 0 && !allSlotsFilled && (
                <button
                  type="button"
                  onClick={() => void handleComposeLayout()}
                  disabled={composing}
                  aria-label="Finish layout now"
                  className="pointer-events-auto h-10 px-4 rounded-full bg-white/90 hover:bg-white text-slate-950 text-xs font-bold shadow-lg flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <Check className="w-4 h-4" />
                  <span>Done ({filledCount}/{totalSlots})</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  if (!layoutMode) {
                    void handleSnapSingle();
                  } else if (allSlotsFilled) {
                    void handleComposeLayout();
                  } else {
                    void handleSnapLayoutSlot();
                  }
                }}
                disabled={(!layoutMode && (starting || Boolean(cameraError))) || composing}
                aria-label={
                  !layoutMode
                    ? 'Take photo'
                    : allSlotsFilled
                      ? 'Create collage layout'
                      : `Capture slot ${activeLiveSlotIdx + 1} of ${totalSlots}`
                }
                className="pointer-events-auto w-[74px] h-[74px] rounded-full bg-white/95 ring-4 ring-white/40 ring-offset-2 ring-offset-black/20 text-slate-950 shadow-2xl flex items-center justify-center active:scale-92 transition-transform cursor-pointer disabled:opacity-40"
              >
                {layoutMode ? (
                  allSlotsFilled ? (
                    <Check className="w-8 h-8 stroke-[2.6]" />
                  ) : (
                    <span className="w-[62px] h-[62px] rounded-full border-2 border-slate-950/85 flex items-center justify-center">
                      <LayoutModeIcon className="w-7 h-7" />
                    </span>
                  )
                ) : (
                  <span className="w-[62px] h-[62px] rounded-full border-2 border-slate-950/25" />
                )}
              </button>
            </div>
          </div>

          {/* Bottom Black Dock Bar (Gallery + Mode Strip + Flip Camera — matches screenshots!) */}
          <div className="bg-black px-4 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] flex items-center justify-between gap-3 shrink-0 z-30">
            {/* Gallery Thumbnail + Button */}
            <button
              type="button"
              onClick={() => {
                setTargetPickSlotIdx(null);
                galleryInputRef.current?.click();
              }}
              aria-label="Pick photos from gallery"
              title="Add from gallery"
              className="relative w-10 h-10 rounded-xl bg-white/15 ring-1 ring-white/35 overflow-visible flex items-center justify-center cursor-pointer hover:bg-white/25 transition-colors shrink-0"
            >
              {lastGalleryThumb ? (
                <img
                  src={lastGalleryThumb}
                  alt="Gallery shortcut"
                  className="w-full h-full object-cover rounded-xl"
                />
              ) : (
                <ImagePlus className="w-5 h-5 text-white/90" />
              )}
              <span className="absolute -bottom-1 -right-1 w-4.5 h-4.5 rounded-full bg-sky-500 text-white text-xs font-bold flex items-center justify-center ring-2 ring-black leading-none">
                +
              </span>
            </button>

            {/* Center POST · DAYLIFE · REEL Strip */}
            {showModeStrip ? (
              <div
                role="tablist"
                aria-label="Capture mode"
                className="flex items-center gap-4 sm:gap-6 text-[12px] font-bold tracking-widest"
              >
                {modeItems.map((m) => {
                  const active = m.id === activeMode;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => onModeChange?.(m.id)}
                      className={`cursor-pointer transition-colors ${
                        active ? 'text-white' : 'text-white/45 hover:text-white/75'
                      }`}
                    >
                      {m.label}
                    </button>
                  );
                })}
              </div>
            ) : (
              <span className="text-[11px] font-semibold tracking-wider uppercase text-white/60">
                {layoutMode ? `${preset.shortLabel} · ${filledCount}/${totalSlots}` : title}
              </span>
            )}

            {/* Flip Camera Button */}
            <button
              type="button"
              onClick={() =>
                setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'))
              }
              aria-label="Switch front and back camera"
              title="Flip camera"
              className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer transition-colors shrink-0"
            >
              <RefreshCw className="w-5 h-5" />
            </button>
          </div>
        </>
      )}
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal;
};
