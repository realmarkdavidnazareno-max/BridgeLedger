import React from 'react';
import { Film, Music, Play, Plus } from 'lucide-react';
import type { GroupedDaylifeAuthor, SocialProfile, VerifiedBadge as VerifiedBadgeRecord } from '../types';
import { appendVideoPreviewFragment, getYouTubeEmbedUrl, isSafeMediaUrl } from '../utils/social';
import { UserAvatar } from './UserAvatar';
import { VerifiedBadge } from './VerifiedBadge';

interface CommunityDaylifeStripProps {
  myProfile: SocialProfile;
  groups: GroupedDaylifeAuthor[];
  verifiedBadges?: ReadonlyMap<string, VerifiedBadgeRecord>;
  totalCount: number;
  onCreateDaylife: () => void;
  onSelectDaylife: (postId: string) => void;
}

export const CommunityDaylifeStrip: React.FC<CommunityDaylifeStripProps> = ({
  myProfile,
  groups,
  verifiedBadges,
  totalCount,
  onCreateDaylife,
  onSelectDaylife,
}) => {
  const firstPostId = groups[0]?.posts[0]?.id;

  return (
    <section
      aria-label="Daylife"
      data-testid="daylife-strip"
      className="daylife-strip bl-card rounded-2xl p-3 sm:p-3.5 space-y-2.5"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-baseline gap-2 min-w-0">
          <h2 className="text-sm font-extrabold tracking-tight text-slate-900 dark:text-slate-50">
            Daylife
          </h2>
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {totalCount > 0
              ? `${totalCount} active · 24h`
              : '24h · Auto-archives'}
          </span>
        </div>

        {firstPostId && (
          <button
            type="button"
            onClick={() => onSelectDaylife(firstPostId)}
            className="inline-flex items-center gap-1 text-xs font-semibold text-orange-600 dark:text-amber-400 hover:underline cursor-pointer shrink-0"
          >
            <Play className="w-3 h-3 fill-current" />
            <span>Watch all</span>
          </button>
        )}
      </div>

      <div className="flex items-stretch gap-2.5 overflow-x-auto bl-no-scrollbar pb-0.5 snap-x snap-mandatory">
        {/* Create Daylife Card */}
        <button
          type="button"
          onClick={onCreateDaylife}
          aria-label="Add Daylife"
          className="w-[104px] sm:w-[114px] h-[164px] sm:h-[180px] shrink-0 rounded-2xl overflow-hidden bl-card-inset flex flex-col justify-between group cursor-pointer snap-start text-left transition-transform active:scale-[0.98]"
        >
          <div className="relative h-[62%] w-full overflow-hidden bg-gradient-to-br from-rose-500/20 via-orange-500/20 to-amber-400/25 flex items-center justify-center">
            {myProfile.photoUrl ? (
              <img
                src={myProfile.photoUrl}
                alt=""
                aria-hidden="true"
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
              />
            ) : (
              <UserAvatar
                photoUrl={myProfile.photoUrl}
                displayName={myProfile.displayName}
                avatarPreset={myProfile.avatarPreset}
                size="md"
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-black/30 to-transparent" />
          </div>

          <div className="relative flex-1 flex flex-col items-center justify-end px-2 pb-2.5 pt-4">
            <span className="absolute -top-4 left-1/2 -translate-x-1/2 w-8 h-8 rounded-full bg-gradient-to-br from-rose-500 via-orange-500 to-amber-400 text-white shadow-md ring-2 ring-white dark:ring-slate-900 flex items-center justify-center group-hover:scale-110 transition-transform">
              <Plus className="w-4 h-4 stroke-[2.5]" />
            </span>
            <span className="text-[11px] font-bold text-slate-900 dark:text-slate-100 leading-tight text-center">
              Add Daylife
            </span>
            <span className="text-[10px] text-slate-500 dark:text-slate-400 leading-tight mt-0.5 text-center truncate max-w-full">
              24h · Photo/video
            </span>
          </div>
        </button>

        {/* Active Daylife Reels (grouped one card per author) */}
        {groups.map((group) => {
          const item = group.posts[0];
          if (!item) return null;
          const slideCount = group.posts.length;
          const safeMedia = isSafeMediaUrl(item.mediaUrl, item.mediaType) ? item.mediaUrl : '';
          const isYouTube = item.mediaType === 'video' && Boolean(getYouTubeEmbedUrl(safeMedia));
          const firstName = group.authorName.split(/\s+/)[0] || group.authorName;
          const latestSubtitle =
            item.audioTitle?.trim() || (item.mediaType === 'video' ? 'Video reel' : 'Music');

          return (
            <button
              key={group.authorId}
              type="button"
              data-testid={`daylife-author-card-${group.authorId}`}
              onClick={() => onSelectDaylife(item.id)}
              aria-label={`Open ${slideCount > 1 ? `${slideCount} ` : ''}Daylife by ${group.authorName}`}
              className="relative w-[104px] sm:w-[114px] h-[164px] sm:h-[180px] shrink-0 rounded-2xl overflow-hidden bg-slate-900 ring-1 ring-black/10 dark:ring-white/15 group cursor-pointer snap-start text-left transition-transform active:scale-[0.98]"
            >
              {item.mediaType === 'image' && safeMedia ? (
                <img
                  src={safeMedia}
                  alt={item.caption || `Daylife by ${group.authorName}`}
                  loading="lazy"
                  className="absolute inset-0 w-full h-full object-cover"
                />
              ) : item.mediaType === 'video' && safeMedia && !isYouTube ? (
                <video
                  src={appendVideoPreviewFragment(safeMedia)}
                  muted
                  playsInline
                  preload="metadata"
                  className="absolute inset-0 w-full h-full object-cover bg-black"
                />
              ) : (
                <div className="absolute inset-0 bg-gradient-to-br from-slate-800 via-slate-900 to-black flex items-center justify-center">
                  {item.mediaType === 'image' ? (
                    <Music className="w-6 h-6 text-amber-300/75" />
                  ) : (
                    <Film className="w-6 h-6 text-white/60" />
                  )}
                </div>
              )}

              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-b from-black/50 via-transparent to-black/88"
              />

              <div className="relative z-10 h-full flex flex-col justify-between p-2">
                <div className="space-y-1.5">
                  {slideCount > 1 && (
                    <div className="flex items-center gap-0.5" aria-hidden="true">
                      {group.posts.slice(0, 5).map((p, idx) => (
                        <span
                          key={p.id}
                          className={`h-[2.5px] flex-1 rounded-full ${
                            idx === 0 ? 'bg-amber-400' : 'bg-white/45'
                          }`}
                        />
                      ))}
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-1">
                    <span className="p-0.5 rounded-full bg-gradient-to-br from-rose-500 via-orange-500 to-amber-400 shadow-sm">
                      <UserAvatar
                        photoUrl={group.authorPhotoUrl}
                        displayName={group.authorName}
                        avatarPreset={group.authorPreset}
                        size="xs"
                      />
                    </span>
                    <span
                      aria-hidden="true"
                      className="inline-flex items-center gap-0.5 h-6 px-1.5 rounded-full bg-black/55 backdrop-blur-xs text-white text-[10px] font-bold"
                    >
                      {item.mediaType === 'image' ? (
                        <Music className="w-3 h-3 text-amber-300" />
                      ) : (
                        <Play className="w-3 h-3 fill-current" />
                      )}
                      {slideCount > 1 && <span>{slideCount}</span>}
                    </span>
                  </div>
                </div>

                <div className="min-w-0 space-y-0.5">
                  <p className="text-[11px] font-bold text-white flex items-center gap-1 min-w-0 drop-shadow-xs">
                    <span className="truncate">{firstName}</span>
                    {verifiedBadges?.has(group.authorId) && (
                      <VerifiedBadge
                        badge={verifiedBadges.get(group.authorId)}
                        size="xs"
                        displayStyle="icon"
                      />
                    )}
                  </p>
                  <p className="text-[10px] text-white/80 truncate">
                    {slideCount > 1 ? `${slideCount} items · ${latestSubtitle}` : latestSubtitle}
                  </p>
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
};
