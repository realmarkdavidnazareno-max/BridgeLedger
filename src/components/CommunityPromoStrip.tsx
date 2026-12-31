import React, { useEffect, useMemo, useState } from 'react';
import { ExternalLink, Megaphone } from 'lucide-react';
import type { AdminPromoItem } from '../types';
import { subscribeAdminPromoItems } from '../lib/adminStore';

interface CommunityPromoStripProps {
  placement: 'community' | 'dashboard';
}

/**
 * Renders active Advertisements only inside the main app.
 * Video Showcase items are kept strictly inside the external Admin Console (/admin).
 */
export const CommunityPromoStrip: React.FC<CommunityPromoStripProps> = ({ placement }) => {
  const [items, setItems] = useState<AdminPromoItem[]>([]);

  useEffect(() => {
    return subscribeAdminPromoItems(setItems);
  }, []);

  const visible = useMemo(
    () =>
      items.filter(
        (item) =>
          item.kind === 'ad' &&
          item.active &&
          (item.placement === placement || item.placement === 'both')
      ),
    [items, placement]
  );

  if (visible.length === 0) return null;

  return (
    <div className="space-y-3">
      {visible.map((item) => {
        const accent = item.accentColor || '#10B981';
        const img = item.thumbnailUrl || item.mediaUrl;
        return (
          <article
            key={item.id}
            className="bl-card rounded-2xl overflow-hidden border border-slate-200/80 dark:border-white/10 flex flex-col sm:flex-row"
          >
            {img && (
              <div className="sm:w-44 h-36 sm:h-auto shrink-0 relative bg-slate-900 overflow-hidden">
                <img src={img} alt={item.title} className="w-full h-full object-cover" />
              </div>
            )}

            <div className="flex-1 p-3.5 sm:p-4 flex flex-col justify-between gap-2 min-w-0">
              <div className="space-y-1">
                <span
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide text-white"
                  style={{ backgroundColor: accent }}
                >
                  <Megaphone className="w-2.5 h-2.5" />
                  <span>{item.sponsorLabel || 'Sponsored'}</span>
                </span>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white leading-snug">
                  {item.title}
                </h3>
                {item.description && (
                  <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                    {item.description}
                  </p>
                )}
              </div>

              {item.linkUrl && (
                <div className="flex items-center gap-2 pt-1">
                  <a
                    href={item.linkUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-white"
                    style={{ backgroundColor: accent }}
                  >
                    <span>{item.ctaLabel || 'Learn more'}</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              )}
            </div>
          </article>
        );
      })}
    </div>
  );
};
