import React, { useState } from 'react';
import { getAvatarPresetClass, isSafeAvatarUrl } from '../utils/security';

interface UserAvatarProps {
  photoUrl?: string;
  displayName?: string;
  email?: string;
  avatarPreset?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<UserAvatarProps['size']>, string> = {
  xs: 'w-6 h-6 text-[10px]',
  sm: 'w-8 h-8 text-xs',
  md: 'w-10 h-10 text-sm',
  lg: 'w-14 h-14 text-lg',
  xl: 'w-20 h-20 text-2xl',
};

export const UserAvatar: React.FC<UserAvatarProps> = ({
  photoUrl,
  displayName,
  email,
  avatarPreset,
  size = 'sm',
  className = '',
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const safeUrl = isSafeAvatarUrl(photoUrl) && !imgFailed ? photoUrl : null;
  const label = (displayName || email || 'U').trim();
  const initial = label ? Array.from(label)[0].toUpperCase() : 'U';
  const presetBg = getAvatarPresetClass(avatarPreset);

  if (safeUrl) {
    return (
      <img
        src={safeUrl}
        alt={label}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`${SIZE_CLASSES[size]} rounded-full object-cover ring-1 ring-black/10 dark:ring-white/15 shrink-0 ${className}`}
      />
    );
  }

  return (
    <div
      aria-hidden="true"
      className={`${SIZE_CLASSES[size]} ${presetBg} rounded-full text-white font-semibold flex items-center justify-center shrink-0 shadow-xs ring-1 ring-white/15 select-none ${className}`}
    >
      {initial}
    </div>
  );
};
