import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  SwitchCamera,
  Users,
  Video,
  VideoOff,
  Volume2,
} from 'lucide-react';
import type {
  GroupForum,
  GroupForumCallParticipant,
  SocialCallMode,
  SocialProfile,
} from '../types';
import {
  leaveGroupForumCall,
  sendGroupCallSignal,
  startOrJoinGroupForumCall,
  subscribeGroupCallParticipants,
  subscribeGroupCallSession,
  subscribeMyGroupCallSignals,
  updateGroupParticipantMedia,
} from '../lib/groupCallStore';
import { formatCallDuration } from '../lib/socialCallStore';
import { sendGroupForumMessage } from '../lib/socialStore';
import {
  computeGroupGridClass,
  formatGroupCallSummaryLabel,
  shouldInitiatePeerOffer,
} from '../utils/groupCall';
import { UserAvatar } from './UserAvatar';

export interface ActiveGroupCallLaunch {
  forum: GroupForum;
  mode: SocialCallMode;
}

interface CommunityGroupCallModalProps {
  launch: ActiveGroupCallLaunch | null;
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

interface StreamMediaElProps {
  stream: MediaStream | null;
  muted?: boolean;
  mirrored?: boolean;
  visible?: boolean;
  isAudioOnly?: boolean;
}

const RemoteStreamVideo: React.FC<StreamMediaElProps> = ({
  stream,
  muted = false,
  mirrored = false,
  visible = true,
}) => {
  const ref = useRef<HTMLVideoElement | null>(null);
  useEffect(() => {
    if (ref.current && ref.current.srcObject !== stream) {
      ref.current.srcObject = stream;
    }
  }, [stream]);

  return (
    <video
      ref={ref}
      autoPlay
      playsInline
      muted={muted}
      className={`w-full h-full object-cover transition-opacity duration-200 ${
        mirrored ? 'scale-x-[-1]' : ''
      } ${visible ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
    />
  );
};

const RemoteStreamAudio: React.FC<{ stream: MediaStream | null }> = ({ stream }) => {
  const ref = useRef<HTMLAudioElement | null>(null);
  useEffect(() => {
    if (ref.current && ref.current.srcObject !== stream) {
      ref.current.srcObject = stream;
    }
  }, [stream]);
  return <audio ref={ref} autoPlay playsInline className="hidden" />;
};

export const CommunityGroupCallModal: React.FC<CommunityGroupCallModalProps> = ({
  launch,
  myProfile,
  onClose,
  onToast,
}) => {
  const [phase, setPhase] = useState<'connecting' | 'active' | 'error'>('connecting');
  const [statusLabel, setStatusLabel] = useState('Joining room…');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [effectiveMode, setEffectiveMode] = useState<SocialCallMode>(launch?.mode ?? 'video');
  const [callId, setCallId] = useState<string | null>(null);
  const [participants, setParticipants] = useState<GroupForumCallParticipant[]>([]);
  const [micMuted, setMicMuted] = useState(false);
  const [camOff, setCamOff] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [hasLocalVideo, setHasLocalVideo] = useState(false);
  const [, setStreamTick] = useState(0);

  const localStreamRef = useRef<MediaStream | null>(null);
  const pcsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const remoteStreamsRef = useRef<Map<string, MediaStream>>(new Map());
  const offeredPeersRef = useRef<Set<string>>(new Set());
  const remoteDescSetRef = useRef<Set<string>>(new Set());
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const processedSignalsRef = useRef<Set<string>>(new Set());
  const callIdRef = useRef<string | null>(null);
  const cleanedUpRef = useRef(false);
  const elapsedRef = useRef(0);
  const effectiveModeRef = useRef<SocialCallMode>(effectiveMode);

  callIdRef.current = callId;
  elapsedRef.current = elapsedSec;
  effectiveModeRef.current = effectiveMode;

  const stopAllMediaAndPeers = useCallback(() => {
    pcsRef.current.forEach((pc) => {
      try {
        pc.ontrack = null;
        pc.onicecandidate = null;
        pc.onconnectionstatechange = null;
        pc.close();
      } catch {
        // ignore
      }
    });
    pcsRef.current.clear();
    remoteStreamsRef.current.clear();
    offeredPeersRef.current.clear();
    remoteDescSetRef.current.clear();
    pendingIceRef.current.clear();
    processedSignalsRef.current.clear();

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
  }, []);

  const handleLeaveRoom = useCallback(
    async (silent = false) => {
      if (cleanedUpRef.current) return;
      cleanedUpRef.current = true;
      const activeId = callIdRef.current;
      stopAllMediaAndPeers();

      if (launch && activeId) {
        const res = await leaveGroupForumCall({
          forumId: launch.forum.id,
          callId: activeId,
          uid: myProfile.uid,
        });
        if (!silent && res.endedRoom) {
          const summary = formatGroupCallSummaryLabel(
            effectiveModeRef.current,
            elapsedRef.current
          );
          void sendGroupForumMessage(launch.forum, myProfile, summary, 'none').catch(
            () => undefined
          );
        }
      }
      onClose();
    },
    [launch, myProfile, onClose, stopAllMediaAndPeers]
  );

  useEffect(() => {
    if (phase !== 'active') return;
    setElapsedSec(0);
    const id = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [phase]);

  // Acquire local media and register in the Group Forum call room
  useEffect(() => {
    if (!launch) return;

    cleanedUpRef.current = false;
    setCallId(null);
    callIdRef.current = null;
    setParticipants([]);
    setErrorMsg(null);
    setMicMuted(false);
    setCamOff(launch.mode === 'audio');
    setEffectiveMode(launch.mode);
    setHasLocalVideo(false);
    setPhase('connecting');
    setStatusLabel(
      launch.mode === 'video' ? 'Starting camera & microphone…' : 'Starting microphone…'
    );

    let cancelled = false;

    const boot = async () => {
      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices?.getUserMedia ||
        typeof RTCPeerConnection === 'undefined'
      ) {
        setPhase('error');
        setErrorMsg('Group voice and video calling is not supported in this browser.');
        return;
      }

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true },
          video:
            launch.mode === 'video'
              ? { facingMode: 'user', width: { ideal: 960 }, height: { ideal: 540 } }
              : false,
        });
      } catch {
        if (launch.mode === 'video') {
          try {
            stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
            setCamOff(true);
            onToast('Camera unavailable — joined Group Call with microphone audio.');
          } catch {
            if (!cancelled) {
              setPhase('error');
              setErrorMsg('Allow microphone & camera access in your browser to join the Group Call.');
            }
            return;
          }
        } else {
          if (!cancelled) {
            setPhase('error');
            setErrorMsg('Allow microphone access in your browser to join the Group Call.');
          }
          return;
        }
      }

      if (cancelled) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      localStreamRef.current = stream;
      setHasLocalVideo(stream.getVideoTracks().length > 0);
      setStatusLabel('Connecting to Group Forum room…');

      try {
        const joined = await startOrJoinGroupForumCall({
          forum: launch.forum,
          me: myProfile,
          mode: launch.mode,
        });
        if (cancelled) {
          void leaveGroupForumCall({
            forumId: launch.forum.id,
            callId: joined.callId,
            uid: myProfile.uid,
          });
          return;
        }
        if (joined.mode === 'audio' && stream.getVideoTracks().length > 0) {
          stream.getVideoTracks().forEach((t) => {
            t.enabled = false;
          });
          setCamOff(true);
        }
        setEffectiveMode(joined.mode);
        callIdRef.current = joined.callId;
        setCallId(joined.callId);
        setPhase('active');
        setStatusLabel(joined.joinedExisting ? 'Joined live Group Call' : 'Waiting for members…');
      } catch {
        if (!cancelled) {
          setPhase('error');
          setErrorMsg('Could not join Group Forum call. Please try again.');
        }
      }
    };

    void boot();

    return () => {
      cancelled = true;
      if (!cleanedUpRef.current) {
        const activeId = callIdRef.current;
        stopAllMediaAndPeers();
        if (activeId) {
          void leaveGroupForumCall({
            forumId: launch.forum.id,
            callId: activeId,
            uid: myProfile.uid,
          });
        }
      }
    };
  }, [launch, myProfile, onToast, stopAllMediaAndPeers]);

  const getOrCreatePeerConnection = useCallback(
    (remoteUid: string): RTCPeerConnection => {
      const existing = pcsRef.current.get(remoteUid);
      if (existing) return existing;

      const pc = new RTCPeerConnection(RTC_CONFIG);
      pcsRef.current.set(remoteUid, pc);

      const remoteStream = new MediaStream();
      remoteStreamsRef.current.set(remoteUid, remoteStream);

      const localStream = localStreamRef.current;
      if (localStream) {
        localStream.getTracks().forEach((track) => pc.addTrack(track, localStream));
      }

      pc.ontrack = (event) => {
        const stream = event.streams?.[0];
        if (stream) {
          stream.getTracks().forEach((track) => {
            if (!remoteStream.getTracks().some((t) => t.id === track.id)) {
              remoteStream.addTrack(track);
            }
          });
        } else if (event.track) {
          if (!remoteStream.getTracks().some((t) => t.id === event.track.id)) {
            remoteStream.addTrack(event.track);
          }
        }
        setStreamTick((n) => n + 1);
      };

      pc.onicecandidate = (event) => {
        if (!event.candidate || !launch || !callIdRef.current) return;
        const json = event.candidate.toJSON();
        void sendGroupCallSignal({
          forumId: launch.forum.id,
          callId: callIdRef.current,
          fromUid: myProfile.uid,
          toUid: remoteUid,
          type: 'candidate',
          candidate: json.candidate,
          sdpMid: json.sdpMid ?? '0',
          sdpMLineIndex: typeof json.sdpMLineIndex === 'number' ? json.sdpMLineIndex : 0,
        });
      };

      return pc;
    },
    [launch, myProfile.uid]
  );

  // Subscribe to session status (detect room ended by last participant)
  useEffect(() => {
    if (!launch || !callId) return;
    return subscribeGroupCallSession(launch.forum.id, callId, (session) => {
      if (!session || session.status === 'ended') {
        if (!cleanedUpRef.current) {
          cleanedUpRef.current = true;
          stopAllMediaAndPeers();
          onClose();
        }
      }
    });
  }, [launch, callId, onClose, stopAllMediaAndPeers]);

  // Subscribe to participants and manage mesh peer lifecycle
  useEffect(() => {
    if (!launch || !callId || phase !== 'active') return;
    return subscribeGroupCallParticipants(launch.forum.id, callId, (list) => {
      setParticipants(list);

      const activeRemoteUids = new Set(
        list.filter((p) => p.uid !== myProfile.uid).map((p) => p.uid)
      );

      // Tear down connections for members who left
      Array.from(pcsRef.current.keys()).forEach((uid) => {
        if (!activeRemoteUids.has(uid)) {
          try {
            pcsRef.current.get(uid)?.close();
          } catch {
            // ignore
          }
          pcsRef.current.delete(uid);
          remoteStreamsRef.current.delete(uid);
          offeredPeersRef.current.delete(uid);
          remoteDescSetRef.current.delete(uid);
          pendingIceRef.current.delete(uid);
          setStreamTick((n) => n + 1);
        }
      });

      // Establish offers deterministically for newly seen remote peers
      activeRemoteUids.forEach((remoteUid) => {
        const pc = getOrCreatePeerConnection(remoteUid);
        if (
          shouldInitiatePeerOffer(myProfile.uid, remoteUid) &&
          !offeredPeersRef.current.has(remoteUid)
        ) {
          offeredPeersRef.current.add(remoteUid);
          void (async () => {
            try {
              const offer = await pc.createOffer({
                offerToReceiveAudio: true,
                offerToReceiveVideo: effectiveModeRef.current === 'video',
              });
              await pc.setLocalDescription(offer);
              await sendGroupCallSignal({
                forumId: launch.forum.id,
                callId,
                fromUid: myProfile.uid,
                toUid: remoteUid,
                type: 'offer',
                sdp: offer.sdp || '',
              });
            } catch {
              offeredPeersRef.current.delete(remoteUid);
            }
          })();
        }
      });
    });
  }, [launch, callId, phase, myProfile.uid, getOrCreatePeerConnection]);

  // Subscribe to directed signals addressed to me
  useEffect(() => {
    if (!launch || !callId || phase !== 'active') return;
    return subscribeMyGroupCallSignals(launch.forum.id, callId, myProfile.uid, (signals) => {
      for (const sig of signals) {
        if (processedSignalsRef.current.has(sig.id)) continue;
        processedSignalsRef.current.add(sig.id);

        if (!sig.fromUid || sig.fromUid === myProfile.uid) continue;

        if (sig.type === 'offer' && sig.sdp) {
          const pc = getOrCreatePeerConnection(sig.fromUid);
          void (async () => {
            try {
              await pc.setRemoteDescription(
                new RTCSessionDescription({ type: 'offer', sdp: sig.sdp })
              );
              remoteDescSetRef.current.add(sig.fromUid);
              const queued = pendingIceRef.current.get(sig.fromUid) || [];
              pendingIceRef.current.delete(sig.fromUid);
              for (const cand of queued) {
                await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => undefined);
              }
              const answer = await pc.createAnswer();
              await pc.setLocalDescription(answer);
              await sendGroupCallSignal({
                forumId: launch.forum.id,
                callId,
                fromUid: myProfile.uid,
                toUid: sig.fromUid,
                type: 'answer',
                sdp: answer.sdp || '',
              });
            } catch {
              // Ignore concurrent signaling race
            }
          })();
        } else if (sig.type === 'answer' && sig.sdp) {
          const pc = pcsRef.current.get(sig.fromUid);
          if (pc && pc.signalingState === 'have-local-offer') {
            void (async () => {
              try {
                await pc.setRemoteDescription(
                  new RTCSessionDescription({ type: 'answer', sdp: sig.sdp })
                );
                remoteDescSetRef.current.add(sig.fromUid);
                const queued = pendingIceRef.current.get(sig.fromUid) || [];
                pendingIceRef.current.delete(sig.fromUid);
                for (const cand of queued) {
                  await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => undefined);
                }
              } catch {
                // Ignore duplicate answer race
              }
            })();
          }
        } else if (sig.type === 'candidate' && sig.candidate) {
          const init: RTCIceCandidateInit = {
            candidate: sig.candidate,
            sdpMid: sig.sdpMid ?? '0',
            sdpMLineIndex: typeof sig.sdpMLineIndex === 'number' ? sig.sdpMLineIndex : 0,
          };
          const pc = pcsRef.current.get(sig.fromUid);
          if (pc && remoteDescSetRef.current.has(sig.fromUid)) {
            void pc.addIceCandidate(new RTCIceCandidate(init)).catch(() => undefined);
          } else {
            const list = pendingIceRef.current.get(sig.fromUid) || [];
            list.push(init);
            pendingIceRef.current.set(sig.fromUid, list);
          }
        }
      }
    });
  }, [launch, callId, phase, myProfile.uid, getOrCreatePeerConnection]);

  const handleToggleMic = () => {
    const nextMuted = !micMuted;
    setMicMuted(nextMuted);
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = !nextMuted;
    });
    if (launch && callId) {
      void updateGroupParticipantMedia({
        forumId: launch.forum.id,
        callId,
        me: myProfile,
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
    if (launch && callId) {
      void updateGroupParticipantMedia({
        forumId: launch.forum.id,
        callId,
        me: myProfile,
        micMuted,
        camOff: nextOff,
      });
    }
  };

  const handleSwitchCamera = async () => {
    if (!launch || effectiveMode !== 'video') return;
    const nextFacing: 'user' | 'environment' = facingMode === 'user' ? 'environment' : 'user';
    try {
      const fresh = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { exact: nextFacing } },
        audio: false,
      });
      const newTrack = fresh.getVideoTracks()[0];
      if (!newTrack) return;

      for (const pc of pcsRef.current.values()) {
        const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (sender) {
          await sender.replaceTrack(newTrack).catch(() => undefined);
        }
      }

      localStreamRef.current?.getVideoTracks().forEach((oldTrack) => {
        oldTrack.stop();
        localStreamRef.current?.removeTrack(oldTrack);
      });
      localStreamRef.current?.addTrack(newTrack);
      setFacingMode(nextFacing);
      setCamOff(false);
      setStreamTick((n) => n + 1);
    } catch {
      onToast('Only one camera is available on this device.');
    }
  };

  if (!launch) return null;

  const isVideo = effectiveMode === 'video';
  const remoteParticipants = participants.filter((p) => p.uid !== myProfile.uid);
  const totalTiles = 1 + remoteParticipants.length;
  const gridClass = computeGroupGridClass(totalTiles);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Group Forum ${isVideo ? 'video' : 'voice'} call in ${launch.forum.name}`}
      data-testid="community-group-call-modal"
      className="fixed inset-0 z-[70] bg-slate-950/96 backdrop-blur-md flex flex-col justify-between p-3 sm:p-6 text-white"
    >
      {/* Hidden audio output elements for every connected remote participant */}
      {remoteParticipants.map((peer) => (
        <RemoteStreamAudio
          key={`audio-${peer.uid}`}
          stream={remoteStreamsRef.current.get(peer.uid) ?? null}
        />
      ))}

      {/* Top Header Strip */}
      <div className="w-full max-w-5xl mx-auto flex items-center justify-between gap-3 z-10">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/10 text-[11px] font-semibold shrink-0">
            {isVideo ? (
              <Video className="w-3.5 h-3.5 text-sky-400" />
            ) : (
              <Phone className="w-3.5 h-3.5 text-emerald-400" />
            )}
            <span className="truncate max-w-[140px] sm:max-w-[240px]">
              {launch.forum.name}
            </span>
          </span>
          <span className="text-xs font-mono-num text-white/80 shrink-0">
            {phase === 'active' ? formatCallDuration(elapsedSec) : statusLabel}
          </span>
        </div>

        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/20 text-emerald-200 text-[11px] font-semibold shrink-0">
          <Users className="w-3.5 h-3.5" />
          <span>{totalTiles} in call</span>
        </span>
      </div>

      {/* Responsive Participant Grid */}
      <div className="flex-1 w-full max-w-5xl mx-auto my-3 sm:my-4 min-h-0 flex items-center justify-center">
        {phase === 'error' ? (
          <div className="rounded-3xl border border-white/10 bg-slate-900/90 p-6 sm:p-8 max-w-md text-center space-y-3">
            <p className="text-base font-bold text-white">Unable to join Group Call</p>
            <p className="text-sm text-slate-300">{errorMsg}</p>
          </div>
        ) : (
          <div
            className={`w-full h-full max-h-[76vh] grid gap-2.5 sm:gap-3.5 ${gridClass}`}
          >
            {/* Remote Participant Tiles */}
            {remoteParticipants.map((peer) => {
              const stream = remoteStreamsRef.current.get(peer.uid) ?? null;
              const hasRemoteVid = Boolean(
                isVideo &&
                  !peer.camOff &&
                  stream &&
                  stream.getVideoTracks().some((t) => t.readyState === 'live')
              );
              return (
                <div
                  key={peer.uid}
                  className="relative rounded-2xl overflow-hidden bg-gradient-to-br from-slate-900 via-[#111c33] to-slate-950 border border-white/10 flex items-center justify-center min-h-[160px] shadow-xl"
                >
                  {isVideo && (
                    <RemoteStreamVideo
                      stream={stream}
                      muted
                      visible={hasRemoteVid}
                    />
                  )}
                  {!hasRemoteVid && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 px-4 text-center">
                      <UserAvatar
                        photoUrl={peer.photoUrl}
                        displayName={peer.displayName}
                        avatarPreset={peer.avatarPreset}
                        size="lg"
                        className="ring-2 ring-white/20 shadow-lg"
                      />
                      <p className="text-sm font-bold text-white truncate max-w-full">
                        {peer.displayName}
                      </p>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/10 text-[10px] font-medium text-slate-200">
                        <Volume2 className="w-3 h-3 text-emerald-300" />
                        <span>{peer.camOff ? 'Camera off' : isVideo ? 'Connecting…' : 'Live audio'}</span>
                      </span>
                    </div>
                  )}
                  <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2 pointer-events-none">
                    <span className="px-2.5 py-1 rounded-lg bg-black/55 backdrop-blur-xs text-[11px] font-semibold text-white truncate">
                      {peer.displayName}
                    </span>
                    {peer.micMuted && (
                      <span className="p-1.5 rounded-lg bg-rose-500/85 text-white">
                        <MicOff className="w-3 h-3" />
                      </span>
                    )}
                  </div>
                </div>
              );
            })}

            {/* Local User Tile */}
            <div className="relative rounded-2xl overflow-hidden bg-gradient-to-br from-slate-800 via-slate-900 to-slate-950 border border-sky-400/25 flex items-center justify-center min-h-[160px] shadow-xl">
              {isVideo && hasLocalVideo && (
                <RemoteStreamVideo
                  stream={localStreamRef.current}
                  muted
                  mirrored={facingMode === 'user'}
                  visible={!camOff}
                />
              )}
              {(!isVideo || !hasLocalVideo || camOff) && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 px-4 text-center">
                  <UserAvatar
                    photoUrl={myProfile.photoUrl}
                    displayName={myProfile.displayName}
                    avatarPreset={myProfile.avatarPreset}
                    size="lg"
                    className="ring-2 ring-sky-400/40 shadow-lg"
                  />
                  <p className="text-sm font-bold text-white truncate max-w-full">
                    {myProfile.displayName} (You)
                  </p>
                  <p className="text-[11px] text-slate-300">
                    {remoteParticipants.length === 0
                      ? 'Waiting for forum members to join…'
                      : camOff
                        ? 'Camera paused'
                        : 'Live audio'}
                  </p>
                </div>
              )}
              <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2 pointer-events-none">
                <span className="px-2.5 py-1 rounded-lg bg-black/55 backdrop-blur-xs text-[11px] font-semibold text-white truncate">
                  You{remoteParticipants.length === 0 ? ' · Room open' : ''}
                </span>
                {micMuted && (
                  <span className="p-1.5 rounded-lg bg-rose-500/85 text-white">
                    <MicOff className="w-3 h-3" />
                  </span>
                )}
              </div>
            </div>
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
            micMuted ? 'bg-rose-500/90 text-white' : 'bg-white/15 hover:bg-white/25 text-white'
          }`}
        >
          {micMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
        </button>

        {isVideo && hasLocalVideo && (
          <>
            <button
              type="button"
              onClick={handleToggleCam}
              disabled={phase === 'error'}
              aria-label={camOff ? 'Turn camera on' : 'Turn camera off'}
              title={camOff ? 'Turn camera on' : 'Turn camera off'}
              className={`w-12 h-12 rounded-full flex items-center justify-center transition-all cursor-pointer disabled:opacity-40 ${
                camOff ? 'bg-rose-500/90 text-white' : 'bg-white/15 hover:bg-white/25 text-white'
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
          onClick={() => void handleLeaveRoom(phase === 'error')}
          aria-label={phase === 'error' ? 'Close call window' : 'Leave Group Call'}
          title={phase === 'error' ? 'Close' : 'Leave Group Call'}
          className="w-14 h-12 rounded-full bg-rose-600 hover:bg-rose-500 active:scale-95 text-white flex items-center justify-center shadow-lg shadow-rose-900/40 transition-all cursor-pointer"
        >
          <PhoneOff className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
};
