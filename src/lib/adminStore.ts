import type {
  AdminPromoItem,
  AdminPromoKind,
  AdminPromoPlacement,
  BadgeDisplayStyle,
  BadgeType,
  SocialReportRecord,
  SocialReportStatus,
  VerifiedBadge,
} from '../types';
import {
  normalizeBadgeColor,
  normalizeBadgeIcon,
  normalizeBadgeLabel,
  normalizeBadgeStyle,
  normalizeBadgeType,
} from '../utils/badges';
import type { User } from 'firebase/auth';
import { apiFetch, subscribeDbTopic, type Unsubscribe } from './laptopClient';

export const ADMIN_EMAIL = 'realmarkdavidnazareno@gmail.com';

export function isAdminEmail(email: string | null | undefined, emailVerified = false): boolean {
  if (!email || !emailVerified) return false;
  return email.trim().toLowerCase() === ADMIN_EMAIL;
}

export function isAdminSessionUser(user: User | null | undefined): boolean {
  if (!user) return false;
  return isAdminEmail(user.email, user.emailVerified);
}

export function subscribeVerifiedBadges(
  onChange: (badges: Map<string, VerifiedBadge>) => void
): Unsubscribe {
  let cancelled = false;
  const load = async () => {
    try {
      const data = await apiFetch<{ badges: VerifiedBadge[] }>('/api/db/badges');
      if (cancelled) return;
      const next = new Map<string, VerifiedBadge>();
      for (const b of data.badges || []) {
        if (b && b.userId) next.set(b.userId, b);
      }
      onChange(next);
    } catch {
      if (!cancelled) onChange(new Map());
    }
  };
  void load();
  const unsub = subscribeDbTopic(['admin:badges'], () => {
    void load();
  }, { onReconnect: () => void load() });

  return () => {
    cancelled = true;
    unsub();
  };
}

export interface CustomBadgeInput {
  badgeType: BadgeType;
  badgeStyle?: BadgeDisplayStyle;
  customLabel?: string;
  customIcon?: string;
  customColor?: string;
  note?: string;
}

export async function grantCustomBadge(
  targetUserId: string,
  grantedByUid: string,
  config: CustomBadgeInput
): Promise<void> {
  if (!targetUserId || !grantedByUid) {
    throw new Error('Missing user details for badge assignment.');
  }

  await apiFetch(`/api/db/admin/badges/${encodeURIComponent(targetUserId)}`, {
    method: 'POST',
    body: JSON.stringify({
      badgeType: normalizeBadgeType(config.badgeType),
      badgeStyle: config.badgeStyle ? normalizeBadgeStyle(config.badgeStyle) : undefined,
      customLabel: normalizeBadgeLabel(config.customLabel),
      customIcon: normalizeBadgeIcon(config.customIcon),
      customColor: normalizeBadgeColor(config.customColor),
      note: (config.note || '').trim().slice(0, 160),
    }),
  });
}

export async function grantGreenBadge(
  targetUserId: string,
  grantedByUid: string,
  note?: string
): Promise<void> {
  await grantCustomBadge(targetUserId, grantedByUid, {
    badgeType: 'green',
    badgeStyle: 'icon',
    note,
  });
}

export async function revokeGreenBadge(targetUserId: string): Promise<void> {
  if (!targetUserId) return;
  await apiFetch(`/api/db/admin/badges/${encodeURIComponent(targetUserId)}`, {
    method: 'DELETE',
  });
}

export function subscribeSocialReports(
  onChange: (reports: SocialReportRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  let cancelled = false;
  const load = async () => {
    try {
      const data = await apiFetch<{ reports: SocialReportRecord[] }>('/api/db/admin/reports');
      if (!cancelled) onChange(data.reports || []);
    } catch (err) {
      if (!cancelled) {
        onError?.(err instanceof Error ? err : new Error('Could not load reports.'));
      }
    }
  };
  void load();
  const unsub = subscribeDbTopic(['admin:reports'], () => {
    void load();
  }, { onReconnect: () => void load() });

  return () => {
    cancelled = true;
    unsub();
  };
}

export async function updateSocialReportStatus(
  reportId: string,
  status: SocialReportStatus,
  _adminUid: string,
  resolutionNote?: string
): Promise<void> {
  if (!reportId) return;
  await apiFetch(`/api/db/admin/reports/${encodeURIComponent(reportId)}`, {
    method: 'PATCH',
    body: JSON.stringify({
      status,
      resolutionNote: (resolutionNote || '').trim().slice(0, 400),
    }),
  });
}

export async function deleteSocialReport(reportId: string): Promise<void> {
  if (!reportId) return;
  await updateSocialReportStatus(reportId, 'dismissed', 'admin');
}

export async function adminDeleteSocialPost(postId: string): Promise<void> {
  if (!postId) return;
  await apiFetch(`/api/db/admin/posts/${encodeURIComponent(postId)}`, {
    method: 'DELETE',
  });
}

function sanitizeSafePromoUrl(val: unknown): string {
  if (typeof val !== 'string') return '';
  const trimmed = val.trim().slice(0, 500);
  if (!trimmed) return '';
  if (/^https:\/\/.+$/i.test(trimmed)) return trimmed;
  if (/^\/api\/social\/media\/[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp|mp4|webm|mov)$/i.test(trimmed)) {
    return trimmed;
  }
  return '';
}

export function subscribeAdminPromoItems(
  onChange: (items: AdminPromoItem[]) => void
): Unsubscribe {
  let cancelled = false;
  const load = async () => {
    try {
      const data = await apiFetch<{ items: AdminPromoItem[] }>('/api/db/promos');
      if (!cancelled) onChange(data.items || []);
    } catch {
      if (!cancelled) onChange([]);
    }
  };
  void load();
  const unsub = subscribeDbTopic(['admin:content'], () => {
    void load();
  }, { onReconnect: () => void load() });

  return () => {
    cancelled = true;
    unsub();
  };
}

export interface SaveAdminPromoInput {
  id?: string;
  kind: AdminPromoKind;
  title: string;
  description?: string;
  sponsorLabel?: string;
  mediaUrl?: string;
  thumbnailUrl?: string;
  linkUrl?: string;
  ctaLabel?: string;
  durationLabel?: string;
  accentColor?: string;
  placement: AdminPromoPlacement;
  active: boolean;
  sortOrder?: number;
}

export async function saveAdminPromoItem(
  input: SaveAdminPromoInput,
  adminUid: string,
  existing?: AdminPromoItem
): Promise<string> {
  if (!adminUid) throw new Error('Administrator sign-in required.');
  const title = input.title.trim().slice(0, 80);
  if (!title) throw new Error('Please enter a title.');

  const rawMedia = (input.mediaUrl || '').trim();
  const safeMedia = sanitizeSafePromoUrl(rawMedia);
  if (rawMedia && !safeMedia) {
    throw new Error('Media URL must start with https:// or be an uploaded app media path.');
  }

  const rawThumb = (input.thumbnailUrl || '').trim();
  const safeThumb = sanitizeSafePromoUrl(rawThumb);
  if (rawThumb && !safeThumb) {
    throw new Error('Thumbnail URL must start with https:// or be an uploaded app media path.');
  }

  const rawLink = (input.linkUrl || '').trim();
  const safeLink = sanitizeSafePromoUrl(rawLink);
  if (rawLink && !safeLink) {
    throw new Error('Destination link must start with https://.');
  }

  const payload = {
    kind: input.kind === 'video_showcase' ? 'video_showcase' : 'ad',
    title,
    description: (input.description || '').trim().slice(0, 240),
    sponsorLabel: (input.sponsorLabel || '').trim().slice(0, 40),
    mediaUrl: safeMedia,
    thumbnailUrl: safeThumb,
    linkUrl: safeLink,
    ctaLabel: (input.ctaLabel || '').trim().slice(0, 28),
    durationLabel: (input.durationLabel || '').trim().slice(0, 16),
    accentColor: normalizeBadgeColor(input.accentColor) || '#10B981',
    placement:
      input.placement === 'dashboard' || input.placement === 'both' ? input.placement : 'community',
    active: Boolean(input.active),
    sortOrder:
      typeof input.sortOrder === 'number' && Number.isFinite(input.sortOrder)
        ? Math.max(0, Math.min(9999, Math.round(input.sortOrder)))
        : existing?.sortOrder ?? 0,
  };

  if (existing?.id) {
    const res = await apiFetch<{ item: AdminPromoItem }>(
      `/api/db/admin/promos/${encodeURIComponent(existing.id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    );
    return res.item?.id || existing.id;
  }

  const res = await apiFetch<{ item: AdminPromoItem }>('/api/db/admin/promos', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res.item?.id || '';
}

export async function toggleAdminPromoActive(
  item: AdminPromoItem,
  nextActive: boolean
): Promise<void> {
  if (!item?.id) return;
  await apiFetch(`/api/db/admin/promos/${encodeURIComponent(item.id)}`, {
    method: 'PATCH',
    body: JSON.stringify({
      title: item.title,
      kind: item.kind,
      active: nextActive,
    }),
  });
}

export async function deleteAdminPromoItem(itemId: string): Promise<void> {
  if (!itemId) return;
  await apiFetch(`/api/db/admin/promos/${encodeURIComponent(itemId)}`, {
    method: 'DELETE',
  });
}
