import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { CHAT_STICKER_PACKS, type ChatSticker } from '../utils/chatStickers';

interface CommunityStickerPickerProps {
  open: boolean;
  onSelectSticker: (sticker: ChatSticker) => void;
  onClose: () => void;
}

export const CommunityStickerPicker: React.FC<CommunityStickerPickerProps> = ({
  open,
  onSelectSticker,
  onClose,
}) => {
  const [activePackId, setActivePackId] = useState<string>(CHAT_STICKER_PACKS[0].id);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (rootRef.current && target && !rootRef.current.contains(target)) {
        const trigger = (target as HTMLElement | null)?.closest?.('[data-sticker-trigger="true"]');
        if (!trigger) onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    return () => {
      window.removeEventListener('keydown', handleKey);
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const activePack =
    CHAT_STICKER_PACKS.find((p) => p.id === activePackId) || CHAT_STICKER_PACKS[0];

  return (
    <div
      ref={rootRef}
      role="dialog"
      aria-label="Chat stickers"
      data-testid="sticker-picker"
      className="absolute bottom-full left-2 right-2 sm:right-auto sm:left-3 sm:w-[336px] mb-2 rounded-2xl bl-card shadow-2xl ring-1 ring-black/10 dark:ring-white/15 overflow-hidden z-50"
    >
      <div className="px-3 py-2 border-b border-slate-200/70 dark:border-white/10 flex items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="Sticker packs"
          className="flex items-center gap-1 overflow-x-auto bl-no-scrollbar"
        >
          {CHAT_STICKER_PACKS.map((pack) => {
            const active = pack.id === activePack.id;
            return (
              <button
                key={pack.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActivePackId(pack.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'bg-gradient-to-r from-rose-500 to-orange-500 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10'
                }`}
              >
                {pack.name}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close sticker picker"
          className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="p-2.5 grid grid-cols-4 gap-2 max-h-60 overflow-y-auto overscroll-contain">
        {activePack.stickers.map((sticker) => (
          <button
            key={sticker.uri}
            type="button"
            onClick={() => onSelectSticker(sticker)}
            aria-label={`Send ${sticker.label} sticker`}
            style={{
              backgroundColor: sticker.accentBg,
              borderColor: sticker.accentBorder,
              color: sticker.accentText,
            }}
            className="flex flex-col items-center justify-center gap-1 p-2 rounded-xl border hover:scale-105 active:scale-95 transition-transform cursor-pointer"
          >
            <span className="text-3xl leading-none" aria-hidden="true">
              {sticker.emoji}
            </span>
            <span className="text-[10px] font-extrabold leading-tight truncate max-w-full">
              {sticker.label}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
};
