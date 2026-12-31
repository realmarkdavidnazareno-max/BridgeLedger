import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  SwitchCamera,
  Video,
  VideoOff,
  Volume2,
} from 'lucide-react';
import type {
  SocialCallMode,
  SocialCallSession,
  SocialConversation,
  SocialProfile,
} from '../types';
import {
  addCallIceCandidate,
  answerDirectCall,
  endOrDeclineDirectCall,
  fetchCallSessionOnce,
  formatCallDuration,
  initiateDirectCall,
  subscribeCallIceCandidates,
  subscribeCallSession,
  updateCallMediaState,
} from '../lib/socialCallStore';
import { sendChatMessage } from '../lib/socialStore';
import { UserAvatar } from './UserAvatar';

export interface ActiveCallLaunch {
  conv: SocialConversation;
  peerName: string;
  peerPhotoUrl?: string;
  peerPreset?: string;
  peerUid: string;
  mode: SocialCallMode;
  role: 'caller' | 'callee';
  incomingCallId?: string;
}

interface CommunityCallModalProps {
  launch: ActiveCallLaunch | null;
  myProfile: SocialProfile;
  onClose: () => void;
  onToast: (message: string) => void;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
  ],
};

function startWebAudioRingtone(): () => void {
  if (typeof window === 'undefined') return () => {};
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return () => {};

  let ctx: AudioContext | null = null;
  let timer: number | null = null;

  const playBurst = () => {
    try {
      if (!ctx) ctx = new AudioCtx();
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
      const now = ctx.currentTime;
      const playTone = (startOffset: number, freq: number) => {
        if (!ctx) return;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + startOffset);
        gain.gain.setValueAtTime(0.0001, now + startOffset);
        gain.gain.exponentialRampToValueAtTime(0.06, now + startOffset + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + 0.32);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + startOffset);
        osc.stop(now + startOffset + 0.34);
      };
      playTone(0, 659.25);
      playTone(0.36, 783.99);
    } catch {
      // Ignore autoplay restrictions before gesture
    }
  };

  playBurst();
  timer = window.setInterval(playBurst, 2200);

  return () => {
    if (timer !== null) window.clearInterval(timer);
    if (ctx) {
      void ctx.close().catch(() => {});
      ctx = null;
    }
  };
}

export const CommunityCallModal: React.FC<CommunityCallModalProps> = ({
  launch,
  myProfile,
  onClose,
  onToast,
}) => {
  const [phase, setPhase] = useState<'connecting' | 'ringing' | 'active' | 'ended' | 'error'>('connecting');
  const [statusLabel, setStatusLabel] = useState('Connecting…');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [micMuted, setMicMuted] = useState(false);
  const [camOff, setCamOff] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [callId, setCallId] = useState<string | null>(launch?.incomingCallId ?? null);
  const [session, setSession] = useState<SocialCallSession | null>(null);
  const [hasRemoteVideo, setHasRemoteVideo] = useState(false);
  const [hasLocalVideo, setHasLocalVideo] = useState(false);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const appliedCandidateIdsRef = useRef<Set<string>>(new Set());
  const remoteAnswerAppliedRef = useRef(false);
  const remoteOfferAppliedRef = useRef(false);
  const pendingIceBufferRef = useRef<RTCIceCandidateInit[]>([]);
  const callIdRef = useRef<string | null>(null);
  const cleanedUpRef = useRef(false);
  const phaseRef = useRef(phase);
  const elapsedRef = useRef(elapsedSec);
  phaseRef.current = phase;
  elapsedRef.current = elapsedSec;
  callIdRef.current = callId;

  const stopTracks = useCallback(() => {
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore
        }
      });
      localStreamRef.current = null;
    }
    if (pcRef.current) {
      try {
        pcRef.current.ontrack = null;
        pcRef.current.onicecandidate = null;
        pcRef.current.onconnectionstatechange = null;
        pcRef.current.close();
      } catch {
        // ignore
      }
      pcRef.current = null;
    }
  }, []);

  const finishCall = useCallback(
    async (
      nextStatus: 'ended' | 'declined' | 'missed',
      logMessage?: string,
      closeImmediately = true
    ) => {
      if (cleanedUpRef.current) return;
      cleanedUpRef.current = true;
      stopTracks();

      const activeId = callIdRef.current;
      if (launch && activeId) {
        await endOrDeclineDirectCall({
          convId: launch.conv.id,
          callId: activeId,
          endedBy: myProfile.uid,
          nextStatus,
          reason: nextStatus,
        });
      }
      if (launch && logMessage) {
        void sendChatMessage(launch.conv, myProfile, logMessage, 'none').catch(() => undefined);
      }

      if (closeImmediately) {
        onClose();
      } else {
        setPhase('ended');
      }
    },
    [launch, myProfile, onClose, stopTracks]
  );

  // Elapsed duration ticker when active
  useEffect(() => {
    if (phase !== 'active') return;
    setElapsedSec(0);
    const id = window.setInterval(() => {
      setElapsedSec((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [phase]);

  // Audible ringtone while outgoing/incoming ringing
  useEffect(() => {
    if (!launch || phase !== 'ringing') return;
    return startWebAudioRingtone();
  }, [launch, phase]);

  // Initialize WebRTC peer connection & local media when launch changes
  useEffect(() => {
    if (!launch) return;

    cleanedUpRef.current = false;
    appliedCandidateIdsRef.current = new Set();
    remoteAnswerAppliedRef.current = false;
    remoteOfferAppliedRef.current = false;
    pendingIceBufferRef.current = [];
    setErrorMsg(null);
    setMicMuted(false);
    setCamOff(false);
    setHasRemoteVideo(false);
    setHasLocalVideo(false);
    setPhase('connecting');
    setStatusLabel(
      launch.role === 'caller'
        ? launch.mode === 'video'
          ? 'Starting camera & microphone…'
          : 'Starting microphone…'
        : 'Connecting call…'
    );

    let cancelled = false;

    const start = async () => {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof RTCPeerConnection === 'undefined') {
        setPhase('error');
        setErrorMsg('Voice and video calling is not supported in this browser.');
        return;
      }

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true },
          video: launch.mode === 'video' ? { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } } : false,
        });
      } catch {
        if (launch.mode === 'video') {
          try {
            // Fallback to audio-only if camera hardware is unavailable
            stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
            setCamOff(true);
            onToast('Camera unavailable — joined with microphone audio.');
          } catch {
            if (!cancelled) {
              setPhase('error');
              setErrorMsg('Allow microphone & camera access in your browser settings to join this call.');
              if (launch.role === 'callee' && launch.incomingCallId) {
                void endOrDeclineDirectCall({
                  convId: launch.conv.id,
                  callId: launch.incomingCallId,
                  endedBy: myProfile.uid,
                  nextStatus: 'declined',
                  reason: 'permission-denied',
                });
              }
            }
            return;
          }
        } else {
          if (!cancelled) {
            setPhase('error');
            setErrorMsg('Allow microphone access in your browser settings to place this voice call.');
            if (launch.role === 'callee' && launch.incomingCallId) {
              void endOrDeclineDirectCall({
                convId: launch.conv.id,
                callId: launch.incomingCallId,
                endedBy: myProfile.uid,
                nextStatus: 'declined',
                reason: 'permission-denied',
              });
            }
          }
          return;
        }
      }

      if (cancelled) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      localStreamRef.current = stream;
      const videoTrackCount = stream.getVideoTracks().length;
      setHasLocalVideo(videoTrackCount > 0);
      if (localVideoRef.current && videoTrackCount > 0) {
        localVideoRef.current.srcObject = stream;
      }

      const pc = new RTCPeerConnection(RTC_CONFIG);
      pcRef.current = pc;

      const remoteStream = new MediaStream();
      remoteStreamRef.current = remoteStream;
      if (remoteVideoRef.current) {
        remoteVideoRef.current.srcObject = remoteStream;
      }
      if (remoteAudioRef.current) {
        remoteAudioRef.current.srcObject = remoteStream;
      }

      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      pc.ontrack = (event) => {
        const incomingStream = event.streams?.[0];
        if (incomingStream) {
          incomingStream.getTracks().forEach((t) => {
            if (!remoteStream.getTracks().some((existing) => existing.id === t.id)) {
              remoteStream.addTrack(t);
            }
            if (t.kind === 'video') {
              setHasRemoteVideo(true);
            }
          });
        } else if (event.track) {
          remoteStream.addTrack(event.track);
          if (event.track.kind === 'video') {
            setHasRemoteVideo(true);
          }
        }
        if (remoteVideoRef.current && remoteVideoRef.current.srcObject !== remoteStream) {
          remoteVideoRef.current.srcObject = remoteStream;
        }
        if (remoteAudioRef.current && remoteAudioRef.current.srcObject !== remoteStream) {
          remoteAudioRef.current.srcObject = remoteStream;
        }
      };

      pc.onconnectionstatechange = () => {
        const state = pc.connectionState;
        if (state === 'connected') {
          setPhase('active');
          setStatusLabel('Connected');
        } else if (state === 'failed') {
          onToast('Call connection lost.');
          void finishCall('ended');
        }
      };

      pc.onicecandidate = (event) => {
        if (!event.candidate || !callIdRef.current) return;
        void addCallIceCandidate({
          convId: launch.conv.id,
          callId: callIdRef.current,
          ownerId: myProfile.uid,
          candidate: event.candidate.toJSON(),
        });
      };

      if (launch.role === 'caller') {
        try {
          const offer = await pc.createOffer({
            offerToReceiveAudio: true,
            offerToReceiveVideo: launch.mode === 'video',
          });
          await pc.setLocalDescription(offer);
          const createdCallId = await initiateDirectCall({
            conv: launch.conv,
            caller: myProfile,
            calleeUid: launch.peerUid,
            mode: launch.mode,
            offerSdp: offer.sdp || '',
          });
          if (cancelled) return;
          callIdRef.current = createdCallId;
          setCallId(createdCallId);
          setPhase('ringing');
          setStatusLabel(`Calling ${launch.peerName}…`);
        } catch {
          if (!cancelled) {
            setPhase('error');
            setErrorMsg('Could not place call. Check your connection and try again.');
          }
        }
      } else if (launch.incomingCallId) {
        try {
          const callSession = await fetchCallSessionOnce(launch.conv.id, launch.incomingCallId);
          if (!callSession || callSession.status !== 'ringing') {
            if (!cancelled) {
              setPhase('error');
              setErrorMsg('This call already ended.');
            }
            return;
          }
          callIdRef.current = launch.incomingCallId;
          setCallId(launch.incomingCallId);
          setSession(callSession);

          await pc.setRemoteDescription(new RTCSessionDescription({ type: 'offer', sdp: callSession.offerSdp }));
          remoteOfferAppliedRef.current = true;

          // Flush any ICE candidates collected before remoteDescription was ready
          for (const queued of pendingIceBufferRef.current) {
            await pc.addIceCandidate(new RTCIceCandidate(queued)).catch(() => undefined);
          }
          pendingIceBufferRef.current = [];

          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          await answerDirectCall({
            convId: launch.conv.id,
            callId: launch.incomingCallId,
            answerSdp: answer.sdp || '',
          });
          if (!cancelled) {
            setPhase('active');
            setStatusLabel('Connected');
          }
        } catch {
          if (!cancelled) {
            setPhase('error');
            setErrorMsg('Could not answer call. Please try again.');
          }
        }
      }
    };

    void start();

    return () => {
      cancelled = true;
      stopTracks();
    };
  }, [launch, myProfile, onToast, stopTracks, finishCall]);

  // Attach local video element whenever stream or ref becomes ready
  useEffect(() => {
    if (localVideoRef.current && localStreamRef.current && hasLocalVideo) {
      localVideoRef.current.srcObject = localStreamRef.current;
    }
  }, [hasLocalVideo, phase]);

  // Listen for call document updates (answer SDP, remote mute/cam state, hangup)
  useEffect(() => {
    if (!launch || !callId) return;
    const unsub = subscribeCallSession(launch.conv.id, callId, (nextSession) => {
      if (!nextSession) return;
      setSession(nextSession);

      if (
        nextSession.status === 'ended' ||
        nextSession.status === 'declined' ||
        nextSession.status === 'missed'
      ) {
        if (!cleanedUpRef.current) {
          if (nextSession.endedBy !== myProfile.uid) {
            onToast(
              nextSession.status === 'declined'
                ? `${launch.peerName} declined the call.`
                : `${launch.peerName} ended the call.`
            );
          }
          cleanedUpRef.current = true;
          stopTracks();
          onClose();
        }
        return;
      }

      if (
        launch.role === 'caller' &&
        nextSession.status === 'active' &&
        nextSession.answerSdp &&
        !remoteAnswerAppliedRef.current &&
        pcRef.current
      ) {
        remoteAnswerAppliedRef.current = true;
        void (async () => {
          try {
            await pcRef.current?.setRemoteDescription(
              new RTCSessionDescription({ type: 'answer', sdp: nextSession.answerSdp })
            );
            for (const queued of pendingIceBufferRef.current) {
              await pcRef.current?.addIceCandidate(new RTCIceCandidate(queued)).catch(() => undefined);
            }
            pendingIceBufferRef.current = [];
            setPhase('active');
            setStatusLabel('Connected');
          } catch {
            // ignore SDP application race
          }
        })();
      }
    });
    return unsub;
  }, [launch, callId, myProfile.uid, onClose, onToast, stopTracks]);

  // Listen for remote trickle ICE candidates
  useEffect(() => {
    if (!launch || !callId) return;
    const unsub = subscribeCallIceCandidates(launch.conv.id, callId, (candidates) => {
      for (const cand of candidates) {
        if (cand.ownerId === myProfile.uid) continue;
        if (appliedCandidateIdsRef.current.has(cand.id)) continue;
        appliedCandidateIdsRef.current.add(cand.id);
        const init: RTCIceCandidateInit = {
          candidate: cand.candidate,
          sdpMid: cand.sdpMid,
          sdpMLineIndex: cand.sdpMLineIndex,
        };
        const pc = pcRef.current;
        const canAddNow =
          pc &&
          (launch.role === 'callee' ? remoteOfferAppliedRef.current : remoteAnswerAppliedRef.current);
        if (canAddNow) {
          void pc.addIceCandidate(new RTCIceCandidate(init)).catch(() => undefined);
        } else {
          pendingIceBufferRef.current.push(init);
        }
      }
    });
    return unsub;
  }, [launch, callId, myProfile.uid]);

  // Caller auto-timeout after 45s if unanswered
  useEffect(() => {
    if (!launch || launch.role !== 'caller' || phase !== 'ringing') return;
    const timer = window.setTimeout(() => {
      onToast(`No answer from ${launch.peerName}.`);
      const icon = launch.mode === 'video' ? '📹' : '📞';
      const label = launch.mode === 'video' ? 'Missed video call' : 'Missed voice call';
      void finishCall('missed', `${icon} ${label}`);
    }, 45_000);
    return () => window.clearTimeout(timer);
  }, [launch, phase, finishCall, onToast]);

  const handleToggleMic = () => {
    const nextMuted = !micMuted;
    setMicMuted(nextMuted);
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = !nextMuted;
    });
    if (launch && callId && phase === 'active') {
      void updateCallMediaState({
        convId: launch.conv.id,
        callId,
        isCaller: launch.role === 'caller',
        micMuted: nextMuted,
        camOff,
      });
    }
  };

  const handleToggleCam = () => {
    const nextOff = !camOff;
    setCamOff(nextOff);
    localStreamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = !nextOff;
    });
    if (launch && callId && phase === 'active') {
      void updateCallMediaState({
        convId: launch.conv.id,
        callId,
        isCaller: launch.role === 'caller',
        micMuted,
        camOff: nextOff,
      });
    }
  };

  const handleSwitchCamera = async () => {
    if (!launch || launch.mode !== 'video' || !pcRef.current) return;
    const nextFacing: 'user' | 'environment' = facingMode === 'user' ? 'environment' : 'user';
    try {
      const fresh = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { exact: nextFacing } },
        audio: false,
      });
      const newTrack = fresh.getVideoTracks()[0];
      if (!newTrack) return;
      const sender = pcRef.current.getSenders().find((s) => s.track?.kind === 'video');
      if (sender) {
        await sender.replaceTrack(newTrack);
      }
      localStreamRef.current?.getVideoTracks().forEach((oldTrack) => {
        oldTrack.stop();
        localStreamRef.current?.removeTrack(oldTrack);
      });
      localStreamRef.current?.addTrack(newTrack);
      if (localVideoRef.current && localStreamRef.current) {
        localVideoRef.current.srcObject = localStreamRef.current;
      }
      setFacingMode(nextFacing);
      setCamOff(false);
    } catch {
      onToast('Only one camera is available on this device.');
    }
  };

  const handleHangup = () => {
    if (!launch) return;
    const icon = launch.mode === 'video' ? '📹' : '📞';
    const label = launch.mode === 'video' ? 'Video call' : 'Voice call';
    const msg =
      phaseRef.current === 'active'
        ? `${icon} ${label} · ${formatCallDuration(elapsedRef.current)}`
        : launch.role === 'caller'
          ? `${icon} Cancelled ${label.toLowerCase()}`
          : undefined;
    void finishCall('ended', msg);
  };

  if (!launch) return null;

  const isVideo = launch.mode === 'video';
  const peerIsCaller = launch.role === 'callee';
  const peerMicMuted = peerIsCaller ? session?.callerMicMuted : session?.calleeMicMuted;
  const peerCamOff = peerIsCaller ? session?.callerCamOff : session?.calleeCamOff;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${isVideo ? 'Video' : 'Voice'} call with ${launch.peerName}`}
      data-testid="community-call-modal"
      className="fixed inset-0 z-[70] bg-slate-950/95 backdrop-blur-md flex flex-col items-center justify-between p-4 sm:p-6 text-white"
    >
      {/* Hidden/Background audio element for remote audio stream */}
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

      {/* Top Status Strip */}
      <div className="w-full max-w-3xl flex items-center justify-between gap-3 z-10">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/10 text-[11px] font-semibold">
            {isVideo ? <Video className="w-3.5 h-3.5 text-sky-400" /> : <Phone className="w-3.5 h-3.5 text-emerald-400" />}
            <span>{isVideo ? 'Video Call' : 'Voice Call'}</span>
          </span>
          <span className="text-xs font-mono-num text-white/80 truncate">
            {phase === 'active' ? formatCallDuration(elapsedSec) : statusLabel}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {peerMicMuted && (
            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-500/20 text-rose-200 text-[11px] font-semibold">
              <MicOff className="w-3 h-3" />
              <span>Partner muted</span>
            </span>
          )}
        </div>
      </div>

      {/* Main Stage (Remote Video or Peer Avatar Stage) */}
      <div className="relative flex-1 w-full max-w-3xl my-4 rounded-3xl overflow-hidden bg-gradient-to-br from-slate-900 via-[#111c33] to-slate-950 border border-white/10 flex items-center justify-center shadow-2xl">
        {isVideo && (
          <video
            ref={remoteVideoRef}
            autoPlay
            playsInline
            className={`w-full h-full object-cover transition-opacity duration-300 ${
              hasRemoteVideo && !peerCamOff && phase === 'active' ? 'opacity-100' : 'opacity-0 pointer-events-none'
            }`}
          />
        )}

        {(!isVideo || !hasRemoteVideo || peerCamOff || phase !== 'active') && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 px-6 text-center">
            <div className="relative">
              {phase === 'ringing' && (
                <span
                  aria-hidden="true"
                  className="absolute -inset-3 rounded-full bg-emerald-400/20 animate-ping"
                />
              )}
              <UserAvatar
                photoUrl={launch.peerPhotoUrl}
                displayName={launch.peerName}
                avatarPreset={launch.peerPreset}
                size="lg"
                className="ring-4 ring-white/15 shadow-2xl relative"
              />
            </div>
            <div className="space-y-1">
              <h3 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">
                {launch.peerName}
              </h3>
              <p className="text-sm font-medium text-slate-300">
                {phase === 'error'
                  ? errorMsg
                  : phase === 'active'
                    ? peerCamOff
                      ? 'Camera paused'
                      : isVideo
                        ? 'Connecting video…'
                        : `Connected · ${formatCallDuration(elapsedSec)}`
                    : statusLabel}
              </p>
            </div>
            {phase === 'active' && !isVideo && (
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 text-emerald-300 text-xs font-semibold">
                <Volume2 className="w-3.5 h-3.5" />
                <span>Live Audio</span>
              </div>
            )}
          </div>
        )}

        {/* Picture-in-Picture Local Camera Preview */}
        {isVideo && hasLocalVideo && (
          <div className="absolute bottom-3 right-3 w-28 sm:w-36 aspect-[3/4] rounded-2xl overflow-hidden bg-slate-900 border-2 border-white/25 shadow-xl">
            <video
              ref={localVideoRef}
              autoPlay
              muted
              playsInline
              className={`w-full h-full object-cover ${
                facingMode === 'user' ? 'scale-x-[-1]' : ''
              } ${camOff ? 'opacity-20' : 'opacity-100'}`}
            />
            {camOff && (
              <div className="absolute inset-0 flex items-center justify-center text-[10px] font-bold text-white/80 bg-black/50">
                Camera off
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom In-Call Controls */}
      <div className="flex items-center justify-center gap-3 sm:gap-4 z-10 pb-2">
        <button
          type="button"
          onClick={handleToggleMic}
          disabled={phase === 'error'}
          aria-label={micMuted ? 'Unmute microphone' : 'Mute microphone'}
          title={micMuted ? 'Unmute' : 'Mute'}
          className={`w-12 h-12 rounded-full flex items-center justify-center transition-all cursor-pointer disabled:opacity-40 ${
            micMuted
              ? 'bg-rose-500/90 text-white'
              : 'bg-white/15 hover:bg-white/25 text-white'
          }`}
        >
          {micMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
        </button>

        {isVideo && (
          <>
            <button
              type="button"
              onClick={handleToggleCam}
              disabled={phase === 'error'}
              aria-label={camOff ? 'Turn camera on' : 'Turn camera off'}
              title={camOff ? 'Turn camera on' : 'Turn camera off'}
              className={`w-12 h-12 rounded-full flex items-center justify-center transition-all cursor-pointer disabled:opacity-40 ${
                camOff
                  ? 'bg-rose-500/90 text-white'
                  : 'bg-white/15 hover:bg-white/25 text-white'
              }`}
            >
              {camOff ? <VideoOff className="w-5 h-5" /> : <Video className="w-5 h-5" />}
            </button>
            <button
              type="button"
              onClick={() => void handleSwitchCamera()}
              disabled={phase === 'error'}
              aria-label="Switch camera"
              title="Flip camera"
              className="w-12 h-12 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-all cursor-pointer disabled:opacity-40"
            >
              <SwitchCamera className="w-5 h-5" />
            </button>
          </>
        )}

        <button
          type="button"
          onClick={handleHangup}
          aria-label={phase === 'error' ? 'Close call window' : 'End call'}
          title={phase === 'error' ? 'Close' : 'Hang up'}
          className="w-14 h-12 rounded-full bg-rose-600 hover:bg-rose-500 active:scale-95 text-white flex items-center justify-center shadow-lg shadow-rose-900/40 transition-all cursor-pointer"
        >
          <PhoneOff className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
};
