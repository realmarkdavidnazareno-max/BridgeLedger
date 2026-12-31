import { clampDisplayName, isSafeSocialPhotoUrl } from '../utils/social';
import { apiFetch, subscribeDbTopic, type Unsubscribe } from './laptopClient';
import type {
  SocialCallIceCandidate,
  SocialCallMode,
  SocialCallSession,
  SocialConversation,
  SocialProfile,
} from '../types';

function safeCallerPhoto(url?: string): string {
  const cleaned = (url || '').trim();
  if (!cleaned) return '';
  return isSafeSocialPhotoUrl(cleaned) ? cleaned : '';
}

export function formatCallDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  return hrs > 0 ? `${hrs}:${mm}:${ss}` : `${mm}:${ss}`;
}

export async function initiateDirectCall(params: {
  conv: SocialConversation;
  caller: SocialProfile;
  calleeUid: string;
  mode: SocialCallMode;
  offerSdp: string;
}): Promise<string> {
  const { conv, caller, calleeUid, mode, offerSdp } = params;
  const data = await apiFetch<{ call: SocialCallSession }>(
    `/api/db/calls/${encodeURIComponent(conv.id)}/start`,
    {
      method: 'POST',
      body: JSON.stringify({
        calleeId: calleeUid,
        callerName: clampDisplayName(caller.displayName),
        callerPhotoUrl: safeCallerPhoto(caller.photoUrl),
        mode,
        offerSdp: offerSdp.slice(0, 64_000),
      }),
    }
  );
  return data.call?.id || conv.id;
}

export async function fetchCallSessionOnce(
  convId: string,
  _callId: string
): Promise<SocialCallSession | null> {
  if (!convId) return null;
  try {
    const data = await apiFetch<{ call: SocialCallSession | null }>(
      `/api/db/calls/${encodeURIComponent(convId)}`
    );
    return data.call ?? null;
  } catch {
    return null;
  }
}

export async function answerDirectCall(params: {
  convId: string;
  callId: string;
  answerSdp: string;
}): Promise<void> {
  await apiFetch(`/api/db/calls/${encodeURIComponent(params.convId)}/action`, {
    method: 'POST',
    body: JSON.stringify({
      action: 'answer',
      answerSdp: params.answerSdp.slice(0, 64_000),
    }),
  });
}

export async function updateCallMediaState(params: {
  convId: string;
  callId: string;
  isCaller: boolean;
  micMuted: boolean;
  camOff: boolean;
}): Promise<void> {
  try {
    await apiFetch(`/api/db/calls/${encodeURIComponent(params.convId)}/action`, {
      method: 'POST',
      body: JSON.stringify({
        action: 'media',
        micMuted: params.micMuted,
        camOff: params.camOff,
      }),
    });
  } catch {
    // Non-critical if call already ended concurrently
  }
}

export async function endOrDeclineDirectCall(params: {
  convId: string;
  callId: string;
  endedBy: string;
  nextStatus: 'ended' | 'declined' | 'missed';
  reason?: string;
}): Promise<void> {
  try {
    await apiFetch(`/api/db/calls/${encodeURIComponent(params.convId)}/action`, {
      method: 'POST',
      body: JSON.stringify({
        action: 'end',
        status: params.nextStatus,
        reason: (params.reason || params.nextStatus).slice(0, 80),
      }),
    });
  } catch {
    // Ignore cleanup errors
  }
}

export async function addCallIceCandidate(params: {
  convId: string;
  callId: string;
  ownerId: string;
  candidate: RTCIceCandidateInit;
}): Promise<void> {
  const candStr = (params.candidate.candidate || '').trim();
  if (!candStr || candStr.length > 2000) return;
  const sdpMid = String(params.candidate.sdpMid ?? '0').slice(0, 64);
  const rawIndex =
    typeof params.candidate.sdpMLineIndex === 'number' ? params.candidate.sdpMLineIndex : 0;
  const sdpMLineIndex = Math.max(0, Math.min(32, Math.trunc(rawIndex)));

  try {
    await apiFetch(`/api/db/calls/${encodeURIComponent(params.convId)}/ice`, {
      method: 'POST',
      body: JSON.stringify({
        candidate: candStr,
        sdpMid,
        sdpMLineIndex,
      }),
    });
  } catch {
    // Non-fatal if call finished before last candidate arrived
  }
}

export function subscribeCallSession(
  convId: string,
  _callId: string,
  onSession: (session: SocialCallSession | null) => void
): Unsubscribe {
  let cancelled = false;
  const load = async () => {
    try {
      const data = await apiFetch<{ call: SocialCallSession | null }>(
        `/api/db/calls/${encodeURIComponent(convId)}`
      );
      if (!cancelled) onSession(data.call ?? null);
    } catch {
      if (!cancelled) onSession(null);
    }
  };
  void load();
  const unsub = subscribeDbTopic([`call:${convId}`], () => void load(), {
    onReconnect: () => void load(),
    fallbackPollMs: 4000,
  });
  return () => {
    cancelled = true;
    unsub();
  };
}

export function subscribeCallIceCandidates(
  convId: string,
  _callId: string,
  onCandidates: (candidates: SocialCallIceCandidate[]) => void
): Unsubscribe {
  let cancelled = false;
  const load = async () => {
    try {
      const data = await apiFetch<{ candidates: SocialCallIceCandidate[] }>(
        `/api/db/calls/${encodeURIComponent(convId)}`
      );
      if (!cancelled) onCandidates(data.candidates || []);
    } catch {
      // Ignore transient listener cleanup errors on hangup
    }
  };
  void load();
  const unsub = subscribeDbTopic([`call:${convId}`], () => void load(), {
    onReconnect: () => void load(),
    fallbackPollMs: 4000,
  });
  return () => {
    cancelled = true;
    unsub();
  };
}
