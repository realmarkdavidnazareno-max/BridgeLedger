import { clampDisplayName, isSafeSocialPhotoUrl } from '../utils/social';
import { apiFetch, subscribeDbTopic, type Unsubscribe } from './laptopClient';
import type {
  GroupForum,
  GroupForumCallParticipant,
  GroupForumCallSession,
  GroupForumCallSignal,
  SocialCallMode,
  SocialProfile,
} from '../types';

function safePhoto(url?: string): string {
  const cleaned = (url || '').trim();
  if (!cleaned) return '';
  return isSafeSocialPhotoUrl(cleaned) ? cleaned : '';
}

export async function startOrJoinGroupForumCall(params: {
  forum: GroupForum;
  me: SocialProfile;
  mode: SocialCallMode;
}): Promise<{ callId: string; mode: SocialCallMode; joinedExisting: boolean }> {
  const { forum, me, mode } = params;
  const hadActive = forum.activeCallStatus === 'active' && Boolean(forum.activeCallId);

  const data = await apiFetch<{ session: GroupForumCallSession }>(
    `/api/db/group-calls/${encodeURIComponent(forum.id)}/join`,
    {
      method: 'POST',
      body: JSON.stringify({
        displayName: clampDisplayName(me.displayName),
        photoUrl: safePhoto(me.photoUrl),
        avatarPreset: (me.avatarPreset || 'sky').slice(0, 30),
        mode,
      }),
    }
  );

  return {
    callId: data.session?.id || forum.id,
    mode: data.session?.mode || mode,
    joinedExisting: hadActive && data.session?.hostId !== me.uid,
  };
}

export async function updateGroupParticipantMedia(params: {
  forumId: string;
  callId: string;
  me: SocialProfile;
  micMuted: boolean;
  camOff: boolean;
}): Promise<void> {
  try {
    await apiFetch(`/api/db/group-calls/${encodeURIComponent(params.forumId)}/media`, {
      method: 'PATCH',
      body: JSON.stringify({
        micMuted: params.micMuted,
        camOff: params.camOff,
      }),
    });
  } catch {
    // Non-fatal if call closed concurrently
  }
}

export async function sendGroupCallSignal(params: {
  forumId: string;
  callId: string;
  fromUid: string;
  toUid: string;
  type: 'offer' | 'answer' | 'candidate';
  sdp?: string;
  candidate?: string;
  sdpMid?: string;
  sdpMLineIndex?: number;
}): Promise<void> {
  const { forumId, fromUid, toUid, type, sdp, candidate, sdpMid, sdpMLineIndex } = params;
  if (!forumId || !fromUid || !toUid || fromUid === toUid) return;

  try {
    await apiFetch(`/api/db/group-calls/${encodeURIComponent(forumId)}/signal`, {
      method: 'POST',
      body: JSON.stringify({
        toUid,
        type,
        sdp: typeof sdp === 'string' && sdp.trim() ? sdp.slice(0, 64_000) : undefined,
        candidate:
          typeof candidate === 'string' && candidate.trim() ? candidate.slice(0, 2000) : undefined,
        sdpMid: sdpMid ? String(sdpMid).slice(0, 64) : undefined,
        sdpMLineIndex:
          typeof sdpMLineIndex === 'number'
            ? Math.max(0, Math.min(32, Math.trunc(sdpMLineIndex)))
            : undefined,
      }),
    });
  } catch {
    // Non-fatal if room closed concurrently
  }
}

export async function leaveGroupForumCall(params: {
  forumId: string;
  callId: string;
  uid: string;
}): Promise<{ endedRoom: boolean }> {
  if (!params.forumId || !params.uid) return { endedRoom: false };
  try {
    await apiFetch(`/api/db/group-calls/${encodeURIComponent(params.forumId)}/leave`, {
      method: 'POST',
    });
    const state = await apiFetch<{
      session: GroupForumCallSession | null;
      participants: GroupForumCallParticipant[];
    }>(`/api/db/group-calls/${encodeURIComponent(params.forumId)}`);
    return { endedRoom: state.session?.status === 'ended' || (state.participants || []).length === 0 };
  } catch {
    return { endedRoom: false };
  }
}

export function subscribeGroupCallSession(
  forumId: string,
  _callId: string,
  onSession: (session: GroupForumCallSession | null) => void
): Unsubscribe {
  let cancelled = false;
  const load = async () => {
    try {
      const data = await apiFetch<{ session: GroupForumCallSession | null }>(
        `/api/db/group-calls/${encodeURIComponent(forumId)}`
      );
      if (!cancelled) onSession(data.session ?? null);
    } catch {
      if (!cancelled) onSession(null);
    }
  };
  void load();
  const unsub = subscribeDbTopic([`groupcall:${forumId}`], () => void load(), {
    onReconnect: () => void load(),
    fallbackPollMs: 4000,
  });
  return () => {
    cancelled = true;
    unsub();
  };
}

export function subscribeGroupCallParticipants(
  forumId: string,
  _callId: string,
  onParticipants: (participants: GroupForumCallParticipant[]) => void
): Unsubscribe {
  let cancelled = false;
  const load = async () => {
    try {
      const data = await apiFetch<{ participants: GroupForumCallParticipant[] }>(
        `/api/db/group-calls/${encodeURIComponent(forumId)}`
      );
      if (!cancelled) {
        onParticipants(
          (data.participants || []).slice().sort((a, b) => a.joinedAtMs - b.joinedAtMs)
        );
      }
    } catch {
      // Ignore transient listener cleanup errors on hangup
    }
  };
  void load();
  const unsub = subscribeDbTopic([`groupcall:${forumId}`], () => void load(), {
    onReconnect: () => void load(),
    fallbackPollMs: 4000,
  });
  return () => {
    cancelled = true;
    unsub();
  };
}

export function subscribeMyGroupCallSignals(
  forumId: string,
  _callId: string,
  _myUid: string,
  onSignals: (signals: GroupForumCallSignal[]) => void
): Unsubscribe {
  let cancelled = false;
  const load = async () => {
    try {
      const data = await apiFetch<{ signals: GroupForumCallSignal[] }>(
        `/api/db/group-calls/${encodeURIComponent(forumId)}`
      );
      if (!cancelled) {
        onSignals((data.signals || []).slice().sort((a, b) => a.createdAtMs - b.createdAtMs));
      }
    } catch {
      // Ignore transient listener cleanup errors on hangup
    }
  };
  void load();
  const unsub = subscribeDbTopic([`groupcall:${forumId}`], () => void load(), {
    onReconnect: () => void load(),
    fallbackPollMs: 4000,
  });
  return () => {
    cancelled = true;
    unsub();
  };
}
