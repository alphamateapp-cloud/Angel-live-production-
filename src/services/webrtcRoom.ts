import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, clampString, db, sanitizeId } from '../firebase';
import { apiUrl } from '../config/api';
import {
  realtimeSocket,
  type WsRtcPeer,
  type WsRtcSignal,
} from './realtimeSocket';
import {
  createLiveVoiceChangerPipeline,
  type LiveVoiceChangerPipeline,
  type VoiceChangerSettings,
} from '../utils/voiceChangerEngine';

export type WebRtcConnectionState =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'error';

export interface RoomRtcPeerDoc {
  id: string;
  roomId: string;
  uid: string;
  displayName: string;
  sessionId: string;
  publishingAudio: boolean;
  publishingVideo: boolean;
  isMuted: boolean;
  updatedAt?: unknown;
}

interface RoomRtcSignalDoc {
  id: string;
  roomId: string;
  fromUid: string;
  toUid: string;
  fromSessionId: string;
  toSessionId: string;
  type: 'offer' | 'answer' | 'ice';
  payload: string;
  createdAt?: unknown;
}

export interface WebRtcRoomCallbacks {
  onStateChange?: (state: WebRtcConnectionState, message?: string) => void;
  onSpeakingChange?: (speakingUids: string[]) => void;
  onAudioAutoplayBlocked?: () => void;
  onAudioUnlocked?: () => void;
  onRemoteStream?: (uid: string, stream: MediaStream) => void;
  onRemoteStreamRemoved?: (uid: string) => void;
  onPeerCountChange?: (connectedPeers: number) => void;
}

function buildNaturalCameraConstraints(
  facingMode: 'user' | 'environment',
  exact = false
): MediaTrackConstraints {
  const isPortraitViewport =
    typeof window !== 'undefined' && window.innerHeight > window.innerWidth;
  if (isPortraitViewport) {
    // Let mobile OS select its native uncropped full-sensor portrait camera framing (no forced digital crop/zoom)
    return {
      facingMode: exact ? { exact: facingMode } : facingMode,
      frameRate: { ideal: 24, max: 30 },
    };
  }
  return {
    facingMode: exact ? { exact: facingMode } : facingMode,
    width: { ideal: 1280 },
    height: { ideal: 720 },
    frameRate: { ideal: 24, max: 30 },
  };
}

async function resetCameraZoomToNormal(track: MediaStreamTrack | null): Promise<void> {
  if (!track || typeof track.getCapabilities !== 'function') return;
  try {
    const caps = track.getCapabilities() as { zoom?: { min?: number; max?: number } };
    if (caps?.zoom && typeof caps.zoom.min === 'number') {
      await track.applyConstraints({
        advanced: [{ zoom: caps.zoom.min } as MediaTrackConstraintSet],
      });
    }
  } catch {
    // Safe fallback when camera driver does not expose zoom constraints
  }
}

interface PeerEntry {
  uid: string;
  remoteSessionId: string;
  pc: RTCPeerConnection;
  makingOffer: boolean;
  ignoreOffer: boolean;
  isSettingRemoteAnswerPending: boolean;
  pendingRemoteIce: RTCIceCandidateInit[];
  outgoingIceQueue: RTCIceCandidateInit[];
  iceFlushTimer: number | null;
  disconnectTimer: number | null;
  checkingTimer: number | null;
  initialOfferTimer: number | null;
  iceRestartAttempts: number;
  negotiationScheduled: boolean;
  opQueue: Promise<void>;
  remoteStream: MediaStream;
}

const DEFAULT_ICE_SERVERS: RTCIceServer[] = [
  { urls: ['stun:stun.cloudflare.com:3478'] },
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  { urls: ['stun:stun2.l.google.com:19302'] },
];

// Cache fetched TURN/ICE servers across room transitions for 10 minutes so re-entry is instant
let cachedIceServers: RTCIceServer[] | null = null;
let cachedIceFetchedAt = 0;
const ICE_CACHE_TTL_MS = 10 * 60 * 1000;

function createSessionId(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return sanitizeId(`s_${Date.now().toString(36)}_${rand}`);
}

function findTransceiverByKind(
  pc: RTCPeerConnection,
  kind: 'audio' | 'video'
): RTCRtpTransceiver | null {
  const transceivers = pc.getTransceivers();
  for (const t of transceivers) {
    if (t.direction === 'stopped' || t.currentDirection === 'stopped') continue;
    if (t.receiver?.track?.kind === kind || t.sender?.track?.kind === kind) {
      return t;
    }
  }
  return null;
}

function preferHighQualityOpus(sdp: string): string {
  if (!sdp) return sdp;
  const opusMatch = sdp.match(/a=rtpmap:(\d+)\s+opus\/48000\/2/i);
  if (!opusMatch) return sdp;
  const pt = opusMatch[1];
  const fmtpRegex = new RegExp(`a=fmtp:${pt}\\s+([^\\r\\n]+)`, 'i');
  if (fmtpRegex.test(sdp)) {
    return sdp.replace(fmtpRegex, (_m, existing: string) => {
      const cleaned = existing
        .replace(/;?\s*usedtx=\d+/gi, '')
        .replace(/;?\s*useinbandfec=\d+/gi, '')
        .replace(/;?\s*maxaveragebitrate=\d+/gi, '')
        .replace(/;?\s*minptime=\d+/gi, '')
        .trim()
        .replace(/^;|;$/g, '');
      const prefix = cleaned ? `${cleaned};` : '';
      return `a=fmtp:${pt} ${prefix}minptime=10;useinbandfec=1;usedtx=0;maxaveragebitrate=64000`;
    });
  }
  return sdp.replace(
    new RegExp(`(a=rtpmap:${pt}\\s+opus\\/48000\\/2\\r?\\n)`, 'i'),
    `$1a=fmtp:${pt} minptime=10;useinbandfec=1;usedtx=0;maxaveragebitrate=64000\r\n`
  );
}

/**
 * Pure Built-in WebRTC Mesh & Broadcast Engine (Zero Agora / Zero SFU required).
 * Uses Firebase Firestore subcollections (`/rooms/{roomId}/rtc_peers` and
 * `/rooms/{roomId}/rtc_signals`) for real-time signaling, deterministic
 * Perfect Negotiation with single reusable audio/video transceivers, batched
 * Trickle ICE, ICE restart recovery, Smart Publisher/Listener topology,
 * real-time Voice Activity Detection, and front/back camera switching.
 */
export class WebRtcRoomClient {
  private readonly roomId: string;
  private readonly selfUid: string;
  private readonly displayName: string;
  private readonly sessionId: string;
  private readonly callbacks: WebRtcRoomCallbacks;

  private iceServers: RTCIceServer[] = DEFAULT_ICE_SERVERS;
  private peers = new Map<string, PeerEntry>();
  private firestorePeerDocs = new Map<string, RoomRtcPeerDoc>();
  private wsPeerDocs = new Map<string, RoomRtcPeerDoc>();
  private knownPeerDocs = new Map<string, RoomRtcPeerDoc>();
  private processedSignalIds = new Set<string>();

  private localStream: MediaStream | null = null;
  private localAudioTrack: MediaStreamTrack | null = null;
  private localVideoTrack: MediaStreamTrack | null = null;
  private voiceChangerPipeline: LiveVoiceChangerPipeline | null = null;
  private voiceChangerSettings: VoiceChangerSettings = {
    enabled: false,
    preset: 'off',
    pitchOffset: 0,
    warmth: 0,
  };
  private publishingAudio = false;
  private publishingVideo = false;
  private localMuted = false;
  private facingMode: 'user' | 'environment' = 'user';
  private speakerEnabled = true;

  private audioElements = new Map<string, HTMLAudioElement>();
  private audioStreams = new Map<string, MediaStream>();
  private audioContext: AudioContext | null = null;
  private analysers = new Map<string, { analyser: AnalyserNode; source: MediaStreamAudioSourceNode }>();
  private vadTimer: number | null = null;
  private lastSpeakingSignature = '';

  private unsubPeers: Unsubscribe | null = null;
  private unsubSignals: Unsubscribe | null = null;
  private unsubWsPeers: (() => void) | null = null;
  private unsubWsSignals: (() => void) | null = null;
  private unsubWsReconnect: (() => void) | null = null;
  private retryTimers: number[] = [];
  private startPromise: Promise<void> | null = null;
  private started = false;
  private destroyed = false;
  private iceLoadedPromise: Promise<void> | null = null;

  constructor(
    roomId: string,
    selfUid: string,
    displayName: string,
    callbacks: WebRtcRoomCallbacks = {}
  ) {
    this.roomId = roomId;
    this.selfUid = selfUid;
    this.displayName = clampString(displayName, 60) || 'Angel User';
    this.sessionId = createSessionId();
    this.callbacks = callbacks;
  }

  /**
   * Starts Firestore peer presence & targeted signaling listeners immediately.
   * Safe to call concurrently; all callers await the exact same initialization promise.
   */
  async start(): Promise<void> {
    if (this.destroyed) return;
    if (this.startPromise) return this.startPromise;

    this.startPromise = (async () => {
      this.callbacks.onStateChange?.('connecting');

      await this.loadIceServers();
      if (this.destroyed) return;

      // 1. Subscribe to real-time WebSocket signaling & peer snapshots first (sub-second latency + 1v1 cross-room bridging!)
      this.subscribeToWebSocketSignaling();

      // 2. Also keep Firestore signaling & peers active as automatic resilience fallback
      this.subscribeToSignals(0);

      // 3. Announce our presence on BOTH WebSocket and Firestore
      await this.announceSelfPresence(0);
      if (this.destroyed) return;

      // 4. Subscribe to Firestore peers in this room
      this.subscribeToPeers(0);

      this.started = true;
      this.startVoiceActivityLoop();
      this.callbacks.onStateChange?.('connected');
    })();

    return this.startPromise;
  }

  private mergeAndReconcilePeers(): void {
    const merged = new Map<string, RoomRtcPeerDoc>();
    for (const [uid, docData] of this.firestorePeerDocs.entries()) {
      if (uid !== this.selfUid) merged.set(uid, docData);
    }
    // WebSocket peers take priority (real-time + includes cross-room 1v1 Co-Host peers)
    for (const [uid, docData] of this.wsPeerDocs.entries()) {
      if (uid !== this.selfUid) merged.set(uid, docData);
    }
    this.knownPeerDocs = merged;
    this.reconcilePeers();
  }

  private subscribeToWebSocketSignaling(): void {
    this.unsubWsPeers?.();
    this.unsubWsSignals?.();
    this.unsubWsReconnect?.();

    this.unsubWsPeers = realtimeSocket.on('rtc:peers_snapshot', (payload) => {
      if (this.destroyed) return;
      if (payload.roomId !== this.roomId) return;
      const peers = Array.isArray(payload.peers) ? (payload.peers as WsRtcPeer[]) : [];
      const nextWs = new Map<string, RoomRtcPeerDoc>();
      for (const p of peers) {
        if (!p || !p.uid || p.uid === this.selfUid) continue;
        nextWs.set(p.uid, {
          id: p.uid,
          roomId: p.roomId || this.roomId,
          uid: p.uid,
          displayName: p.displayName || 'Angel User',
          sessionId: p.sessionId,
          publishingAudio: Boolean(p.publishingAudio),
          publishingVideo: Boolean(p.publishingVideo),
          isMuted: Boolean(p.isMuted),
        });
      }
      this.wsPeerDocs = nextWs;
      this.mergeAndReconcilePeers();
    });

    this.unsubWsSignals = realtimeSocket.on('rtc:signal', (payload) => {
      if (this.destroyed) return;
      const sig = payload as unknown as WsRtcSignal;
      if (!sig || !sig.fromUid || sig.toUid !== this.selfUid) return;
      void this.handleIncomingSignal(
        {
          id: `ws_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          roomId: sig.roomId || this.roomId,
          fromUid: sig.fromUid,
          toUid: sig.toUid,
          fromSessionId: sig.fromSessionId || '',
          toSessionId: sig.toSessionId || '',
          type: sig.signalType,
          payload: sig.payload,
        },
        false
      );
    });

    this.unsubWsReconnect = realtimeSocket.on('ws:connected', () => {
      if (this.destroyed) return;
      realtimeSocket.sendRtcPeerState({
        displayName: this.displayName,
        sessionId: this.sessionId,
        publishingAudio: this.publishingAudio,
        publishingVideo: this.publishingVideo,
        isMuted: this.localMuted,
      });
    });
  }

  private scheduleRetry(fn: () => void, delayMs: number): void {
    if (this.destroyed) return;
    const id = window.setTimeout(() => {
      this.retryTimers = this.retryTimers.filter((t) => t !== id);
      if (!this.destroyed) fn();
    }, delayMs);
    this.retryTimers.push(id);
  }

  private subscribeToSignals(attempt: number): void {
    if (this.destroyed) return;
    this.unsubSignals?.();
    const signalsCol = collection(db, 'rooms', this.roomId, 'rtc_signals');
    this.unsubSignals = onSnapshot(
      query(signalsCol, where('toUid', '==', this.selfUid), limit(100)),
      (snap) => {
        if (this.destroyed) return;
        for (const change of snap.docChanges()) {
          if (change.type !== 'added') continue;
          const signal = change.doc.data() as RoomRtcSignalDoc;
          if (!signal || !signal.id) continue;
          if (this.processedSignalIds.has(signal.id)) continue;
          this.processedSignalIds.add(signal.id);
          if (this.processedSignalIds.size > 400) {
            const first = this.processedSignalIds.values().next().value;
            if (first) this.processedSignalIds.delete(first);
          }
          void this.handleIncomingSignal(signal);
        }
      },
      () => {
        // Retry briefly in case room doc was still propagating to Firestore server on instant room entry
        if (attempt < 4 && !this.destroyed) {
          this.scheduleRetry(() => this.subscribeToSignals(attempt + 1), 650 * (attempt + 1));
        }
      }
    );
  }

  private subscribeToPeers(attempt: number): void {
    if (this.destroyed) return;
    this.unsubPeers?.();
    const peersCol = collection(db, 'rooms', this.roomId, 'rtc_peers');
    this.unsubPeers = onSnapshot(
      query(peersCol, limit(50)),
      (snap) => {
        if (this.destroyed) return;
        const nextDocs = new Map<string, RoomRtcPeerDoc>();
        for (const d of snap.docs) {
          const data = d.data() as RoomRtcPeerDoc;
          if (!data.uid || data.uid === this.selfUid) continue;
          nextDocs.set(data.uid, data);
        }
        this.firestorePeerDocs = nextDocs;
        this.mergeAndReconcilePeers();
      },
      () => {
        // Retry briefly in case room doc was still propagating to Firestore server on instant room entry
        if (attempt < 4 && !this.destroyed) {
          this.scheduleRetry(() => this.subscribeToPeers(attempt + 1), 650 * (attempt + 1));
        }
      }
    );
  }

  /**
   * Optional merge of any configured ICE/TURN servers from the Express backend
   * with a strict 2.5s timeout and 10-minute memory cache so room voice connects immediately.
   */
  private async loadIceServers(): Promise<void> {
    if (cachedIceServers && Date.now() - cachedIceFetchedAt < ICE_CACHE_TTL_MS) {
      this.iceServers = cachedIceServers;
      return;
    }
    if (this.iceLoadedPromise) return this.iceLoadedPromise;
    this.iceLoadedPromise = (async () => {
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 6000);
      try {
        const token = await auth.currentUser?.getIdToken().catch(() => null);
        const res = await fetch(apiUrl('/api/sfu/ice-servers'), {
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
          signal: controller.signal,
        });
        if (!res.ok) return;
        const json = (await res.json()) as { iceServers?: RTCIceServer[] };
        if (Array.isArray(json.iceServers) && json.iceServers.length > 0) {
          const merged = [...json.iceServers, ...DEFAULT_ICE_SERVERS];
          this.iceServers = merged;
          cachedIceServers = merged;
          cachedIceFetchedAt = Date.now();
        }
      } catch {
        // Built-in STUN servers already set as default
      } finally {
        window.clearTimeout(timeoutId);
      }
    })();
    return this.iceLoadedPromise;
  }

  private async announceSelfPresence(attempt = 0): Promise<void> {
    if (this.destroyed) return;
    // Always publish to WebSocket immediately (sub-second + supports 1v1 cross-room bridging)
    realtimeSocket.sendRtcPeerState({
      displayName: this.displayName,
      sessionId: this.sessionId,
      publishingAudio: this.publishingAudio,
      publishingVideo: this.publishingVideo,
      isMuted: this.localMuted,
    });
    try {
      await setDoc(doc(db, 'rooms', this.roomId, 'rtc_peers', this.selfUid), {
        id: this.selfUid,
        roomId: this.roomId,
        uid: this.selfUid,
        displayName: this.displayName,
        sessionId: this.sessionId,
        publishingAudio: this.publishingAudio,
        publishingVideo: this.publishingVideo,
        isMuted: this.localMuted,
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Retry briefly if room doc is still finishing server creation on instant entry
      if (attempt < 4 && !this.destroyed) {
        this.scheduleRetry(() => {
          void this.announceSelfPresence(attempt + 1);
        }, 500 * (attempt + 1));
      }
    }
  }

  /**
   * Publishes or updates local microphone & optional camera tracks across all connected peers.
   */
  async publishLocalMedia(options: {
    audio: boolean;
    video: boolean;
    initialMuted?: boolean;
    facingMode?: 'user' | 'environment';
    voiceChanger?: VoiceChangerSettings;
  }): Promise<MediaStream | null> {
    if (this.destroyed) return null;
    await this.start();
    if (this.destroyed) return null;

    if (options.voiceChanger) {
      this.voiceChangerSettings = options.voiceChanger;
    }

    const wantAudio = options.audio;
    const wantVideo = options.video;
    if (options.facingMode) {
      this.facingMode = options.facingMode;
    }

    // Acquire or keep audio track (rebuild if switching between raw mic and Voice Changer DSP pipeline)
    const wantVoicePipeline =
      Boolean(this.voiceChangerSettings.enabled) &&
      this.voiceChangerSettings.preset !== 'off';
    const pipelineMismatch = wantVoicePipeline && !this.voiceChangerPipeline;
    if (
      wantAudio &&
      (!this.localAudioTrack || this.localAudioTrack.readyState === 'ended' || pipelineMismatch)
    ) {
      if (this.localAudioTrack) {
        this.localAudioTrack.stop();
        this.localAudioTrack = null;
      }
      if (this.voiceChangerPipeline) {
        this.voiceChangerPipeline.dispose();
        this.voiceChangerPipeline = null;
      }
      const audioStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
        video: false,
      });
      if (this.destroyed) {
        audioStream.getTracks().forEach((t) => t.stop());
        return null;
      }
      let track = audioStream.getAudioTracks()[0] || null;
      if (
        track &&
        this.voiceChangerSettings.enabled &&
        this.voiceChangerSettings.preset !== 'off'
      ) {
        const pipeline = await createLiveVoiceChangerPipeline(
          audioStream,
          this.voiceChangerSettings,
          options.initialMuted ?? this.localMuted
        ).catch(() => null);
        if (this.destroyed) {
          pipeline?.dispose();
          audioStream.getTracks().forEach((t) => t.stop());
          return null;
        }
        if (pipeline) {
          this.voiceChangerPipeline = pipeline;
          track = pipeline.processedTrack;
        }
      }
      this.localAudioTrack = track;
    } else if (!wantAudio && this.localAudioTrack) {
      if (this.voiceChangerPipeline) {
        this.voiceChangerPipeline.dispose();
        this.voiceChangerPipeline = null;
      }
      this.localAudioTrack.stop();
      this.localAudioTrack = null;
      this.detachAnalyser(this.selfUid);
    }

    // Acquire, keep, or drop video track
    if (wantVideo) {
      const needNewVideo =
        !this.localVideoTrack || this.localVideoTrack.readyState === 'ended';
      if (needNewVideo) {
        try {
          const videoStream = await navigator.mediaDevices.getUserMedia({
            video: buildNaturalCameraConstraints(this.facingMode, false),
            audio: false,
          });
          const track = videoStream.getVideoTracks()[0] || null;
          if (this.destroyed) {
            videoStream.getTracks().forEach((t) => t.stop());
            return null;
          }
          await resetCameraZoomToNormal(track);
          this.localVideoTrack = track;
        } catch {
          // Gracefully continue with audio-only if camera permission is denied
          this.localVideoTrack = null;
        }
      }
    } else if (this.localVideoTrack) {
      this.localVideoTrack.stop();
      this.localVideoTrack = null;
    }

    // Apply mute state to local audio track
    const muted = options.initialMuted ?? this.localMuted;
    this.localMuted = muted;
    if (this.localAudioTrack) {
      this.localAudioTrack.enabled = !muted;
    }

    // Assemble unified local MediaStream
    const activeTracks: MediaStreamTrack[] = [];
    if (this.localAudioTrack) activeTracks.push(this.localAudioTrack);
    if (this.localVideoTrack) activeTracks.push(this.localVideoTrack);
    this.localStream = activeTracks.length > 0 ? new MediaStream(activeTracks) : null;

    this.publishingAudio = Boolean(this.localAudioTrack);
    this.publishingVideo = Boolean(this.localVideoTrack);

    // Attach VAD analyser to local voice
    if (this.localAudioTrack) {
      this.attachAnalyser(this.selfUid, new MediaStream([this.localAudioTrack]));
    } else {
      this.detachAnalyser(this.selfUid);
    }

    // Track which peer connections already existed BEFORE reconcilePeers()
    const preExistingPeerUids = new Set(this.peers.keys());

    await this.announceSelfPresence();
    this.reconcilePeers();

    // Sync local tracks ONLY onto already-established peer connections (brand-new peers created by
    // reconcilePeers follow deterministic initiator flow without simultaneous offer glare).
    for (const [uid, entry] of this.peers.entries()) {
      if (!preExistingPeerUids.has(uid)) continue;
      this.enqueuePeerOp(entry, async () => {
        const peerDoc = this.knownPeerDocs.get(entry.uid);
        const changed = await this.syncLocalTracksToPeer(entry, peerDoc, true);
        if (changed) {
          this.scheduleNegotiation(entry);
        }
      });
    }

    return this.localStream;
  }

  getFacingMode(): 'user' | 'environment' {
    return this.facingMode;
  }

  /**
   * Switches between Front (`user`) and Back (`environment`) camera smoothly without dropping the live call.
   */
  async flipCamera(): Promise<MediaStream | null> {
    if (this.destroyed || !this.publishingVideo) return this.localStream;
    const nextFacing: 'user' | 'environment' =
      this.facingMode === 'user' ? 'environment' : 'user';

    const acquireTrack = async (exact: boolean) => {
      const videoStream = await navigator.mediaDevices.getUserMedia({
        video: buildNaturalCameraConstraints(nextFacing, exact),
        audio: false,
      });
      const newTrack = videoStream.getVideoTracks()[0] || null;
      if (newTrack) {
        await resetCameraZoomToNormal(newTrack);
      }
      return newTrack;
    };

    try {
      let newTrack: MediaStreamTrack | null = null;
      try {
        newTrack = await acquireTrack(true);
      } catch {
        newTrack = await acquireTrack(false);
      }
      if (!newTrack) return this.localStream;

      this.facingMode = nextFacing;
      const oldTrack = this.localVideoTrack;
      this.localVideoTrack = newTrack;

      const activeTracks: MediaStreamTrack[] = [];
      if (this.localAudioTrack) activeTracks.push(this.localAudioTrack);
      activeTracks.push(newTrack);
      this.localStream = new MediaStream(activeTracks);

      for (const entry of this.peers.values()) {
        this.enqueuePeerOp(entry, async () => {
          const videoTransceiver = findTransceiverByKind(entry.pc, 'video');
          if (videoTransceiver) {
            await videoTransceiver.sender.replaceTrack(newTrack).catch(() => undefined);
          } else {
            const changed = await this.syncLocalTracksToPeer(
              entry,
              this.knownPeerDocs.get(entry.uid),
              true
            );
            if (changed) this.scheduleNegotiation(entry);
          }
        });
      }

      oldTrack?.stop();
      return this.localStream;
    } catch {
      return this.localStream;
    }
  }

  /**
   * Stops publishing local mic & camera (e.g., when stepping off a Party Seat),
   * while remaining connected as a listener to hear all other speakers.
   */
  async unpublishLocalMedia(): Promise<void> {
    if (this.voiceChangerPipeline) {
      this.voiceChangerPipeline.dispose();
      this.voiceChangerPipeline = null;
    }
    if (this.localAudioTrack) {
      this.localAudioTrack.stop();
      this.localAudioTrack = null;
    }
    if (this.localVideoTrack) {
      this.localVideoTrack.stop();
      this.localVideoTrack = null;
    }
    this.localStream = null;
    this.publishingAudio = false;
    this.publishingVideo = false;
    this.detachAnalyser(this.selfUid);

    await this.announceSelfPresence();
    this.reconcilePeers();

    for (const entry of this.peers.values()) {
      this.enqueuePeerOp(entry, async () => {
        const changed = await this.syncLocalTracksToPeer(
          entry,
          this.knownPeerDocs.get(entry.uid),
          true
        );
        if (changed) {
          this.scheduleNegotiation(entry);
        }
      });
    }
  }

  getLocalStream(): MediaStream | null {
    return this.localStream;
  }

  setVoiceChangerSettings(settings: VoiceChangerSettings): void {
    this.voiceChangerSettings = settings;
    this.voiceChangerPipeline?.updateSettings(settings);
  }

  setLocalAudioMuted(muted: boolean): void {
    this.localMuted = muted;
    this.voiceChangerPipeline?.setMuted(muted);
    if (this.localAudioTrack) {
      this.localAudioTrack.enabled = !muted;
    }
    if (this.started && !this.destroyed) {
      void this.announceSelfPresence();
    }
  }

  setSpeakerEnabled(enabled: boolean): void {
    this.speakerEnabled = enabled;
    for (const audioEl of this.audioElements.values()) {
      audioEl.muted = !enabled;
      audioEl.volume = 1.0;
      if (enabled && audioEl.paused) {
        void audioEl.play().catch(() => {
          this.callbacks.onAudioAutoplayBlocked?.();
        });
      }
    }
  }

  unlockAudioPlayback(): void {
    if (this.audioContext && this.audioContext.state === 'suspended') {
      void this.audioContext.resume().catch(() => undefined);
    }
    let anyUnblocked = false;
    for (const audioEl of this.audioElements.values()) {
      audioEl.muted = !this.speakerEnabled;
      audioEl.volume = 1.0;
      if (this.speakerEnabled) {
        void audioEl
          .play()
          .then(() => {
            if (!anyUnblocked) {
              anyUnblocked = true;
              this.callbacks.onAudioUnlocked?.();
            }
          })
          .catch(() => {
            this.callbacks.onAudioAutoplayBlocked?.();
          });
      }
    }
  }

  private enqueuePeerOp(entry: PeerEntry, task: () => Promise<void>): void {
    entry.opQueue = entry.opQueue
      .then(async () => {
        if (this.destroyed || this.peers.get(entry.uid) !== entry) return;
        if (entry.pc.signalingState === 'closed') return;
        await task();
      })
      .catch(() => {
        // Keep queue alive even if a transient SDP race fails
      });
  }

  /**
   * Reconciles active RTCPeerConnections against `/rooms/{roomId}/rtc_peers`.
   * Smart Topology: only connects pairs where at least one side is publishing media,
   * so silent viewers never waste connections with other silent viewers.
   */
  private reconcilePeers(): void {
    if (this.destroyed) return;
    const selfPublishing = this.publishingAudio || this.publishingVideo;

    // 1. Close peers that left the room or are no longer relevant
    for (const [remoteUid, entry] of this.peers.entries()) {
      const peerDoc = this.knownPeerDocs.get(remoteUid);
      const remotePublishing = Boolean(peerDoc?.publishingAudio || peerDoc?.publishingVideo);
      if (!peerDoc || (!selfPublishing && !remotePublishing)) {
        this.closePeer(remoteUid);
        continue;
      }
      // If remote peer refreshed / rejoined with a brand new sessionId, reset PC cleanly
      if (peerDoc.sessionId && peerDoc.sessionId !== entry.remoteSessionId) {
        this.closePeer(remoteUid);
      }
    }

    // 2. Open connections with active publishers (or all peers if we are publishing)
    for (const [remoteUid, peerDoc] of this.knownPeerDocs.entries()) {
      const remotePublishing = Boolean(peerDoc.publishingAudio || peerDoc.publishingVideo);
      if (!selfPublishing && !remotePublishing) continue;

      const existing = this.peers.get(remoteUid);
      if (existing) {
        // If remote peer started publishing video/audio after we connected, ensure we can receive it
        // (works for BOTH initiator and non-initiator so viewers never stay deaf/blank!)
        if (
          existing.pc.signalingState === 'stable' &&
          existing.pc.remoteDescription
        ) {
          const needsAudioRecv =
            peerDoc.publishingAudio && !findTransceiverByKind(existing.pc, 'audio');
          const needsVideoRecv =
            peerDoc.publishingVideo && !findTransceiverByKind(existing.pc, 'video');
          if (needsAudioRecv || needsVideoRecv) {
            this.enqueuePeerOp(existing, async () => {
              const changed = await this.syncLocalTracksToPeer(existing, peerDoc, true);
              if (changed) this.scheduleNegotiation(existing);
            });
          }
        }
        continue;
      }

      const entry = this.createPeerConnection(remoteUid, peerDoc.sessionId);
      const isInitiator = this.selfUid < remoteUid;

      // Deterministic initiation: ONLY the initiator (`selfUid < remoteUid`) attaches initial
      // transceivers and sends the first offer. The non-initiator waits for the offer, sets
      // remote description first, and then binds its local tracks onto the matched transceivers
      // before creating its answer — preventing duplicate audio m-lines and glare completely.
      if (isInitiator) {
        this.enqueuePeerOp(entry, async () => {
          await this.syncLocalTracksToPeer(entry, peerDoc, true);
          await this.sendOfferToPeer(entry, false);
        });
      } else {
        // Safety fallback: if the initiator never sent an offer within 2.4s (e.g., missed snapshot),
        // let the non-initiator kick off negotiation so voice NEVER stays silently stuck.
        entry.initialOfferTimer = window.setTimeout(() => {
          entry.initialOfferTimer = null;
          if (
            this.destroyed ||
            this.peers.get(remoteUid) !== entry ||
            entry.pc.signalingState !== 'stable' ||
            entry.pc.remoteDescription ||
            entry.pc.localDescription
          ) {
            return;
          }
          this.enqueuePeerOp(entry, async () => {
            if (entry.pc.remoteDescription || entry.pc.localDescription) return;
            const latestDoc = this.knownPeerDocs.get(remoteUid);
            await this.syncLocalTracksToPeer(entry, latestDoc, true);
            await this.sendOfferToPeer(entry, false);
          });
        }, 2400);
      }
    }

    this.callbacks.onPeerCountChange?.(this.knownPeerDocs.size + 1);
  }

  private createPeerConnection(remoteUid: string, remoteSessionId: string): PeerEntry {
    const pc = new RTCPeerConnection({
      iceServers: this.iceServers,
      bundlePolicy: 'max-bundle',
      iceCandidatePoolSize: 4,
    });

    const remoteStream = new MediaStream();
    const entry: PeerEntry = {
      uid: remoteUid,
      remoteSessionId,
      pc,
      makingOffer: false,
      ignoreOffer: false,
      isSettingRemoteAnswerPending: false,
      pendingRemoteIce: [],
      outgoingIceQueue: [],
      iceFlushTimer: null,
      disconnectTimer: null,
      checkingTimer: null,
      initialOfferTimer: null,
      iceRestartAttempts: 0,
      negotiationScheduled: false,
      opQueue: Promise.resolve(),
      remoteStream,
    };
    this.peers.set(remoteUid, entry);

    pc.onicecandidate = (event) => {
      if (this.destroyed || !event.candidate) return;
      entry.outgoingIceQueue.push(event.candidate.toJSON());
      if (entry.iceFlushTimer === null) {
        entry.iceFlushTimer = window.setTimeout(() => {
          entry.iceFlushTimer = null;
          void this.flushOutgoingIce(entry);
        }, 100);
      }
    };

    pc.ontrack = (event) => {
      if (this.destroyed) return;
      const track = event.track;
      const existingIds = new Set(entry.remoteStream.getTracks().map((t) => t.id));
      if (!existingIds.has(track.id)) {
        entry.remoteStream.addTrack(track);
      }

      if (track.kind === 'audio') {
        // NOTE: Do NOT call AudioContext.createMediaStreamSource on remote WebRTC tracks
        // (prevents Chromium/Android WebView audio ducking/muting bug). Remote speaking
        // is tracked via pc.getStats() audioLevel.
        this.attachRemoteAudio(remoteUid, entry.remoteStream);
        track.onunmute = () => {
          if (this.destroyed) return;
          this.attachRemoteAudio(remoteUid, entry.remoteStream);
        };
      }

      // Emit a fresh MediaStream wrapper so React video refs detect new video tracks reliably
      this.callbacks.onRemoteStream?.(remoteUid, new MediaStream(entry.remoteStream.getTracks()));

      if (track.kind === 'video') {
        track.onmute = () => {
          const activeVideos = entry.remoteStream
            .getVideoTracks()
            .filter((t) => !t.muted && t.readyState === 'live');
          if (activeVideos.length === 0) {
            this.callbacks.onRemoteStreamRemoved?.(remoteUid);
          }
        };
        track.onunmute = () => {
          if (this.destroyed) return;
          this.callbacks.onRemoteStream?.(
            remoteUid,
            new MediaStream(entry.remoteStream.getTracks())
          );
        };
      }

      track.onended = () => {
        entry.remoteStream.removeTrack(track);
        if (entry.remoteStream.getVideoTracks().length === 0) {
          this.callbacks.onRemoteStreamRemoved?.(remoteUid);
        }
        if (entry.remoteStream.getAudioTracks().length === 0) {
          this.detachRemoteAudio(remoteUid);
          this.detachAnalyser(remoteUid);
        }
      };
    };

    const clearWatchdogs = () => {
      if (entry.disconnectTimer !== null) {
        window.clearTimeout(entry.disconnectTimer);
        entry.disconnectTimer = null;
      }
      if (entry.checkingTimer !== null) {
        window.clearTimeout(entry.checkingTimer);
        entry.checkingTimer = null;
      }
    };

    const triggerIceRecovery = () => {
      if (this.destroyed || this.peers.get(remoteUid) !== entry) return;
      entry.iceRestartAttempts += 1;
      if (entry.iceRestartAttempts <= 2) {
        this.scheduleNegotiation(entry, true);
      } else {
        // After 2 failed ICE restarts, rebuild the peer connection cleanly
        this.closePeer(remoteUid);
        this.reconcilePeers();
      }
    };

    pc.oniceconnectionstatechange = () => {
      if (this.destroyed || this.peers.get(remoteUid) !== entry) return;
      const state = pc.iceConnectionState;

      if (state === 'connected' || state === 'completed') {
        clearWatchdogs();
        entry.iceRestartAttempts = 0;
        if (entry.remoteStream.getAudioTracks().length > 0) {
          this.attachRemoteAudio(remoteUid, entry.remoteStream);
        }
      } else if (state === 'checking') {
        // Recover connections stuck in ICE checking on strict mobile NATs
        if (entry.checkingTimer === null) {
          entry.checkingTimer = window.setTimeout(() => {
            entry.checkingTimer = null;
            if (
              !this.destroyed &&
              this.peers.get(remoteUid) === entry &&
              pc.iceConnectionState === 'checking'
            ) {
              triggerIceRecovery();
            }
          }, 6000);
        }
      } else if (state === 'disconnected') {
        if (entry.checkingTimer !== null) {
          window.clearTimeout(entry.checkingTimer);
          entry.checkingTimer = null;
        }
        if (entry.disconnectTimer === null) {
          entry.disconnectTimer = window.setTimeout(() => {
            entry.disconnectTimer = null;
            if (
              !this.destroyed &&
              this.peers.get(remoteUid) === entry &&
              (pc.iceConnectionState === 'disconnected' || pc.iceConnectionState === 'failed')
            ) {
              triggerIceRecovery();
            }
          }, 3000);
        }
      } else if (state === 'failed') {
        clearWatchdogs();
        triggerIceRecovery();
      }
    };

    pc.onconnectionstatechange = () => {
      if (this.destroyed || this.peers.get(remoteUid) !== entry) return;
      if (pc.connectionState === 'connected' && entry.remoteStream.getAudioTracks().length > 0) {
        this.attachRemoteAudio(remoteUid, entry.remoteStream);
      }
    };

    return entry;
  }

  /**
   * Synchronizes local mic & camera tracks onto a SINGLE reusable audio transceiver and
   * SINGLE reusable video transceiver per RTCPeerConnection.
   * Returns `true` if SDP renegotiation (new transceiver or direction change) is required.
   */
  private async syncLocalTracksToPeer(
    entry: PeerEntry,
    peerDoc: RoomRtcPeerDoc | undefined,
    allowCreateTransceivers: boolean
  ): Promise<boolean> {
    const { pc } = entry;
    if (pc.signalingState === 'closed') return false;

    let needsRenegotiation = false;
    const localAudio =
      this.localAudioTrack && this.localAudioTrack.readyState === 'live'
        ? this.localAudioTrack
        : null;
    const localVideo =
      this.localVideoTrack && this.localVideoTrack.readyState === 'live'
        ? this.localVideoTrack
        : null;

    // --- 1. AUDIO TRANSCEIVER (single reusable m-line) ---
    let audioTransceiver = findTransceiverByKind(pc, 'audio');
    if (localAudio) {
      if (audioTransceiver) {
        if (audioTransceiver.sender.track !== localAudio) {
          await audioTransceiver.sender.replaceTrack(localAudio).catch(() => undefined);
        }
        if (audioTransceiver.direction !== 'sendrecv') {
          audioTransceiver.direction = 'sendrecv';
          needsRenegotiation = true;
        }
      } else if (allowCreateTransceivers) {
        audioTransceiver = pc.addTransceiver(localAudio, {
          direction: 'sendrecv',
          streams: [this.localStream || new MediaStream([localAudio])],
        });
        needsRenegotiation = true;
      }
    } else if (audioTransceiver) {
      if (audioTransceiver.sender.track !== null) {
        await audioTransceiver.sender.replaceTrack(null).catch(() => undefined);
      }
      if (audioTransceiver.direction !== 'recvonly') {
        audioTransceiver.direction = 'recvonly';
        needsRenegotiation = true;
      }
    } else if (allowCreateTransceivers && peerDoc?.publishingAudio) {
      pc.addTransceiver('audio', { direction: 'recvonly' });
      needsRenegotiation = true;
    }

    // --- 2. VIDEO TRANSCEIVER (single reusable m-line) ---
    let videoTransceiver = findTransceiverByKind(pc, 'video');
    if (localVideo) {
      if (videoTransceiver) {
        if (videoTransceiver.sender.track !== localVideo) {
          await videoTransceiver.sender.replaceTrack(localVideo).catch(() => undefined);
        }
        if (videoTransceiver.direction !== 'sendrecv') {
          videoTransceiver.direction = 'sendrecv';
          needsRenegotiation = true;
        }
      } else if (allowCreateTransceivers) {
        videoTransceiver = pc.addTransceiver(localVideo, {
          direction: 'sendrecv',
          streams: [this.localStream || new MediaStream([localVideo])],
        });
        needsRenegotiation = true;
      }
    } else if (videoTransceiver) {
      if (videoTransceiver.sender.track !== null) {
        await videoTransceiver.sender.replaceTrack(null).catch(() => undefined);
      }
      if (videoTransceiver.direction !== 'recvonly') {
        videoTransceiver.direction = 'recvonly';
        needsRenegotiation = true;
      }
    } else if (allowCreateTransceivers && peerDoc?.publishingVideo) {
      pc.addTransceiver('video', { direction: 'recvonly' });
      needsRenegotiation = true;
    }

    return needsRenegotiation;
  }

  private scheduleNegotiation(entry: PeerEntry, iceRestart = false): void {
    if (this.destroyed || this.peers.get(entry.uid) !== entry) return;
    if (!iceRestart && entry.negotiationScheduled) return;
    entry.negotiationScheduled = true;

    this.enqueuePeerOp(entry, async () => {
      entry.negotiationScheduled = false;
      await this.sendOfferToPeer(entry, iceRestart);
    });
  }

  private async sendOfferToPeer(entry: PeerEntry, iceRestart: boolean): Promise<void> {
    const { pc } = entry;
    if (this.destroyed || this.peers.get(entry.uid) !== entry) return;
    if (pc.signalingState !== 'stable') return;
    if (pc.getTransceivers().length === 0) return;

    try {
      entry.makingOffer = true;
      const rawOffer = await pc.createOffer(iceRestart ? { iceRestart: true } : undefined);
      const offer: RTCSessionDescriptionInit = {
        type: rawOffer.type,
        sdp: preferHighQualityOpus(rawOffer.sdp || ''),
      };
      if (pc.signalingState !== 'stable') return;
      await pc.setLocalDescription(offer);
      if (pc.localDescription) {
        await this.sendSignal(entry.uid, entry.remoteSessionId, 'offer', {
          type: pc.localDescription.type,
          sdp: preferHighQualityOpus(pc.localDescription.sdp || ''),
        });
      }
    } catch {
      // Ignore transient negotiation error; Perfect Negotiation recovers automatically
    } finally {
      entry.makingOffer = false;
    }
  }

  private async flushOutgoingIce(entry: PeerEntry): Promise<void> {
    if (this.destroyed || entry.outgoingIceQueue.length === 0) return;
    const batch = entry.outgoingIceQueue.splice(0, 25);
    await this.sendSignal(entry.uid, entry.remoteSessionId, 'ice', batch);
    if (entry.outgoingIceQueue.length > 0 && !this.destroyed) {
      void this.flushOutgoingIce(entry);
    }
  }

  private async sendSignal(
    toUid: string,
    toSessionId: string,
    type: 'offer' | 'answer' | 'ice',
    data: unknown
  ): Promise<void> {
    if (this.destroyed) return;
    const serialized = JSON.stringify(data);
    if (serialized.length < 2 || serialized.length > 31500) return;

    // Primary path: Sub-second WebSocket signaling (works both in-room AND across linked 1v1 rooms!)
    if (realtimeSocket.isConnected()) {
      realtimeSocket.sendRtcSignal({
        toUid,
        fromSessionId: this.sessionId,
        toSessionId: clampString(toSessionId || '', 64),
        signalType: type,
        payload: serialized,
      });
      // If peer is known via WebSocket, no need to write redundant Firestore signal docs
      if (this.wsPeerDocs.has(toUid)) {
        return;
      }
    }

    // Fallback path: Firestore signaling (when WS is reconnecting or for same-room Firestore-only peer)
    if (serialized.length > 15800) return;
    const signalId = sanitizeId(
      `sig_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
    );
    try {
      await setDoc(doc(db, 'rooms', this.roomId, 'rtc_signals', signalId), {
        id: signalId,
        roomId: this.roomId,
        fromUid: this.selfUid,
        toUid: sanitizeId(toUid),
        fromSessionId: this.sessionId,
        toSessionId: clampString(toSessionId || '', 64),
        type,
        payload: serialized,
        createdAt: serverTimestamp(),
      });
    } catch {
      // Room may have ended or peer left
    }
  }

  private async handleIncomingSignal(
    signal: RoomRtcSignalDoc,
    fromFirestore = true
  ): Promise<void> {
    // Delete processed Firestore signaling doc after reading to keep subcollection lean
    const cleanupSignal = () => {
      if (!fromFirestore) return;
      void deleteDoc(doc(db, 'rooms', this.roomId, 'rtc_signals', signal.id)).catch(
        () => undefined
      );
    };

    if (this.destroyed) {
      cleanupSignal();
      return;
    }

    // Discard stale signals targeted at a previous tab session of ours
    if (signal.toSessionId && signal.toSessionId !== this.sessionId) {
      cleanupSignal();
      return;
    }

    const fromUid = signal.fromUid;
    if (!fromUid || fromUid === this.selfUid) {
      cleanupSignal();
      return;
    }

    let entry = this.peers.get(fromUid);
    if (!entry) {
      if (signal.type === 'ice') {
        cleanupSignal();
        return;
      }
      entry = this.createPeerConnection(fromUid, signal.fromSessionId);
    } else if (signal.fromSessionId && entry.remoteSessionId !== signal.fromSessionId) {
      // Remote peer started a fresh session; rebuild peer connection cleanly
      this.closePeer(fromUid);
      if (signal.type === 'ice') {
        cleanupSignal();
        return;
      }
      entry = this.createPeerConnection(fromUid, signal.fromSessionId);
    }

    const targetEntry = entry;
    this.enqueuePeerOp(targetEntry, async () => {
      const { pc } = targetEntry;
      const isPolite = this.selfUid > fromUid;

      try {
        if (signal.type === 'offer' || signal.type === 'answer') {
          const desc = JSON.parse(signal.payload) as RTCSessionDescriptionInit;
          const readyForOffer =
            !targetEntry.makingOffer &&
            (pc.signalingState === 'stable' || targetEntry.isSettingRemoteAnswerPending);
          const offerCollision = desc.type === 'offer' && !readyForOffer;

          targetEntry.ignoreOffer = !isPolite && offerCollision;
          if (targetEntry.ignoreOffer) {
            return;
          }

          if (offerCollision && isPolite && pc.signalingState !== 'stable') {
            await pc.setLocalDescription({ type: 'rollback' }).catch(() => undefined);
          }

          targetEntry.isSettingRemoteAnswerPending = desc.type === 'answer';
          await pc.setRemoteDescription(desc);
          targetEntry.isSettingRemoteAnswerPending = false;

          // Flush any buffered remote ICE candidates
          if (targetEntry.pendingRemoteIce.length > 0) {
            const queued = targetEntry.pendingRemoteIce.splice(0);
            for (const cand of queued) {
              await pc.addIceCandidate(cand).catch(() => undefined);
            }
          }

          if (desc.type === 'offer') {
            if (targetEntry.initialOfferTimer !== null) {
              window.clearTimeout(targetEntry.initialOfferTimer);
              targetEntry.initialOfferTimer = null;
            }
            // Attach our local tracks onto the MATCHED remote transceivers BEFORE creating the answer!
            // This guarantees immediate two-way voice on the exact same audio m-line.
            const peerDoc = this.knownPeerDocs.get(fromUid);
            await this.syncLocalTracksToPeer(targetEntry, peerDoc, false);

            const rawAnswer = await pc.createAnswer();
            const answer: RTCSessionDescriptionInit = {
              type: rawAnswer.type,
              sdp: preferHighQualityOpus(rawAnswer.sdp || ''),
            };
            await pc.setLocalDescription(answer);
            if (pc.localDescription) {
              await this.sendSignal(fromUid, targetEntry.remoteSessionId, 'answer', {
                type: pc.localDescription.type,
                sdp: preferHighQualityOpus(pc.localDescription.sdp || ''),
              });
            }

            // If we have a local media track that wasn't negotiated as sending (e.g., remote sent
            // a recvonly offer or audio-only offer while we also want to send), follow up cleanly.
            const audioT = findTransceiverByKind(pc, 'audio');
            const videoT = findTransceiverByKind(pc, 'video');
            const hasLiveAudio = Boolean(
              this.localAudioTrack && this.localAudioTrack.readyState === 'live'
            );
            const hasLiveVideo = Boolean(
              this.localVideoTrack && this.localVideoTrack.readyState === 'live'
            );
            const audioNotSending =
              hasLiveAudio &&
              (!audioT ||
                (audioT.currentDirection !== 'sendrecv' && audioT.currentDirection !== 'sendonly'));
            const videoNotSending =
              hasLiveVideo &&
              (!videoT ||
                (videoT.currentDirection !== 'sendrecv' && videoT.currentDirection !== 'sendonly'));
            if (audioNotSending || videoNotSending) {
              const added = await this.syncLocalTracksToPeer(targetEntry, peerDoc, true);
              if (added || audioNotSending || videoNotSending) {
                this.scheduleNegotiation(targetEntry);
              }
            }
          } else if (desc.type === 'answer') {
            // After receiving an answer, verify our local tracks are actually sending;
            // if a track was added while waiting for this answer, send a clean follow-up offer.
            const peerDoc = this.knownPeerDocs.get(fromUid);
            const audioT = findTransceiverByKind(pc, 'audio');
            const videoT = findTransceiverByKind(pc, 'video');
            const hasLiveAudio = Boolean(
              this.localAudioTrack && this.localAudioTrack.readyState === 'live'
            );
            const hasLiveVideo = Boolean(
              this.localVideoTrack && this.localVideoTrack.readyState === 'live'
            );
            const needsFollowUp =
              (hasLiveAudio &&
                (!audioT ||
                  (audioT.currentDirection !== 'sendrecv' &&
                    audioT.currentDirection !== 'sendonly'))) ||
              (hasLiveVideo &&
                (!videoT ||
                  (videoT.currentDirection !== 'sendrecv' &&
                    videoT.currentDirection !== 'sendonly')));
            if (needsFollowUp) {
              await this.syncLocalTracksToPeer(targetEntry, peerDoc, true);
              this.scheduleNegotiation(targetEntry);
            }
          }
        } else if (signal.type === 'ice') {
          if (targetEntry.ignoreOffer) {
            return;
          }
          const candidates = JSON.parse(signal.payload) as RTCIceCandidateInit[];
          if (Array.isArray(candidates)) {
            for (const cand of candidates) {
              if (pc.remoteDescription && pc.remoteDescription.type) {
                await pc.addIceCandidate(cand).catch(() => undefined);
              } else {
                targetEntry.pendingRemoteIce.push(cand);
              }
            }
          }
        }
      } catch {
        targetEntry.isSettingRemoteAnswerPending = false;
      } finally {
        cleanupSignal();
      }
    });
  }

  private closePeer(remoteUid: string): void {
    const entry = this.peers.get(remoteUid);
    if (!entry) return;
    if (entry.iceFlushTimer !== null) {
      window.clearTimeout(entry.iceFlushTimer);
      entry.iceFlushTimer = null;
    }
    if (entry.disconnectTimer !== null) {
      window.clearTimeout(entry.disconnectTimer);
      entry.disconnectTimer = null;
    }
    if (entry.checkingTimer !== null) {
      window.clearTimeout(entry.checkingTimer);
      entry.checkingTimer = null;
    }
    if (entry.initialOfferTimer !== null) {
      window.clearTimeout(entry.initialOfferTimer);
      entry.initialOfferTimer = null;
    }
    try {
      entry.pc.ontrack = null;
      entry.pc.onicecandidate = null;
      entry.pc.onnegotiationneeded = null;
      entry.pc.oniceconnectionstatechange = null;
      entry.pc.onconnectionstatechange = null;
      entry.pc.close();
    } catch {
      // Ignore
    }
    this.peers.delete(remoteUid);
    this.detachRemoteAudio(remoteUid);
    this.detachAnalyser(remoteUid);
    this.callbacks.onRemoteStreamRemoved?.(remoteUid);
  }

  private attachRemoteAudio(uid: string, stream: MediaStream): void {
    const audioTracks = stream.getAudioTracks().filter((t) => t.readyState !== 'ended');
    if (audioTracks.length === 0) return;

    // Keep ONE persistent audio MediaStream per peer and mutate tracks in place so mobile
    // Chrome / Android WebView never interrupt active playback by resetting srcObject.
    let persistentStream = this.audioStreams.get(uid);
    if (!persistentStream) {
      persistentStream = new MediaStream(audioTracks);
      this.audioStreams.set(uid, persistentStream);
    } else {
      const wantedIds = new Set(audioTracks.map((t) => t.id));
      for (const existing of persistentStream.getAudioTracks()) {
        if (!wantedIds.has(existing.id) || existing.readyState === 'ended') {
          persistentStream.removeTrack(existing);
        }
      }
      const currentIds = new Set(persistentStream.getAudioTracks().map((t) => t.id));
      for (const track of audioTracks) {
        if (!currentIds.has(track.id)) {
          persistentStream.addTrack(track);
        }
      }
    }

    let audioEl = this.audioElements.get(uid);
    if (!audioEl) {
      audioEl = document.createElement('audio');
      audioEl.autoplay = true;
      audioEl.setAttribute('playsinline', 'true');
      audioEl.setAttribute('webkit-playsinline', 'true');
      // Visually hidden WITHOUT display:none so mobile Safari/Chrome never suspend audio output
      audioEl.style.position = 'fixed';
      audioEl.style.width = '1px';
      audioEl.style.height = '1px';
      audioEl.style.opacity = '0';
      audioEl.style.pointerEvents = 'none';
      audioEl.style.top = '0';
      audioEl.style.left = '0';
      document.body.appendChild(audioEl);
      this.audioElements.set(uid, audioEl);
    }

    if (audioEl.srcObject !== persistentStream) {
      audioEl.srcObject = persistentStream;
    }
    audioEl.volume = 1.0;
    audioEl.muted = !this.speakerEnabled;
    if (this.speakerEnabled) {
      void audioEl
        .play()
        .then(() => {
          this.callbacks.onAudioUnlocked?.();
        })
        .catch(() => {
          this.callbacks.onAudioAutoplayBlocked?.();
        });
    }
  }

  private detachRemoteAudio(uid: string): void {
    const audioEl = this.audioElements.get(uid);
    if (audioEl) {
      audioEl.pause();
      audioEl.srcObject = null;
      audioEl.remove();
      this.audioElements.delete(uid);
    }
    this.audioStreams.delete(uid);
  }

  private attachAnalyser(uid: string, stream: MediaStream): void {
    const audioTracks = stream.getAudioTracks();
    if (audioTracks.length === 0) return;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      if (!this.audioContext) {
        this.audioContext = new AudioCtx();
      }
      this.detachAnalyser(uid);
      const audioOnlyStream = new MediaStream(audioTracks);
      const source = this.audioContext.createMediaStreamSource(audioOnlyStream);
      const analyser = this.audioContext.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.65;
      source.connect(analyser);
      this.analysers.set(uid, { analyser, source });
    } catch {
      // Ignore if AudioContext cannot be created before user gesture
    }
  }

  private detachAnalyser(uid: string): void {
    const existing = this.analysers.get(uid);
    if (!existing) return;
    try {
      existing.source.disconnect();
      existing.analyser.disconnect();
    } catch {
      // Ignore
    }
    this.analysers.delete(uid);
  }

  private startVoiceActivityLoop(): void {
    if (this.vadTimer !== null) return;
    const buffer = new Uint8Array(128);
    let polling = false;
    this.vadTimer = window.setInterval(() => {
      if (this.destroyed || polling) return;
      polling = true;
      void (async () => {
        try {
          const activeSet = new Set<string>();

          // 1. Local microphone analyser
          for (const [uid, { analyser }] of this.analysers.entries()) {
            if (uid === this.selfUid && this.localMuted) continue;
            analyser.getByteTimeDomainData(buffer);
            let sumSquares = 0;
            for (let i = 0; i < buffer.length; i++) {
              const normalized = (buffer[i] - 128) / 128;
              sumSquares += normalized * normalized;
            }
            const rms = Math.sqrt(sumSquares / buffer.length);
            if (rms > 0.028) {
              activeSet.add(uid);
            }
          }

          // 2. Remote speakers via WebRTC inbound-rtp audioLevel (avoids Chrome/Android AudioContext muting)
          const peerEntries = Array.from(this.peers.entries());
          await Promise.all(
            peerEntries.map(async ([remoteUid, entry]) => {
              if (entry.pc.connectionState === 'closed') return;
              try {
                const stats = await entry.pc.getStats();
                stats.forEach((report) => {
                  if (report.type === 'inbound-rtp' && report.kind === 'audio') {
                    const level =
                      typeof (report as { audioLevel?: unknown }).audioLevel === 'number'
                        ? (report as { audioLevel: number }).audioLevel
                        : 0;
                    if (level > 0.015) {
                      activeSet.add(remoteUid);
                    }
                  }
                });
              } catch {
                // Ignore transient getStats error
              }
            })
          );

          if (this.destroyed) return;
          const active = Array.from(activeSet).sort();
          const signature = active.join(',');
          if (signature !== this.lastSpeakingSignature) {
            this.lastSpeakingSignature = signature;
            this.callbacks.onSpeakingChange?.(active);
          }
        } finally {
          polling = false;
        }
      })();
    }, 200);
  }

  async destroy(): Promise<void> {
    if (this.destroyed) return;
    this.destroyed = true;

    for (const timerId of this.retryTimers) {
      window.clearTimeout(timerId);
    }
    this.retryTimers = [];

    if (this.vadTimer !== null) {
      window.clearInterval(this.vadTimer);
      this.vadTimer = null;
    }

    this.unsubPeers?.();
    this.unsubPeers = null;
    this.unsubSignals?.();
    this.unsubSignals = null;
    this.unsubWsPeers?.();
    this.unsubWsPeers = null;
    this.unsubWsSignals?.();
    this.unsubWsSignals = null;
    this.unsubWsReconnect?.();
    this.unsubWsReconnect = null;

    for (const remoteUid of Array.from(this.peers.keys())) {
      this.closePeer(remoteUid);
    }
    this.peers.clear();
    this.firestorePeerDocs.clear();
    this.wsPeerDocs.clear();
    this.knownPeerDocs.clear();

    if (this.voiceChangerPipeline) {
      this.voiceChangerPipeline.dispose();
      this.voiceChangerPipeline = null;
    }
    if (this.localAudioTrack) {
      this.localAudioTrack.stop();
      this.localAudioTrack = null;
    }
    if (this.localVideoTrack) {
      this.localVideoTrack.stop();
      this.localVideoTrack = null;
    }
    this.localStream = null;

    for (const uid of Array.from(this.audioElements.keys())) {
      this.detachRemoteAudio(uid);
    }
    for (const uid of Array.from(this.analysers.keys())) {
      this.detachAnalyser(uid);
    }

    if (this.audioContext) {
      void this.audioContext.close().catch(() => undefined);
      this.audioContext = null;
    }

    // Remove our presence doc from the room
    await deleteDoc(doc(db, 'rooms', this.roomId, 'rtc_peers', this.selfUid)).catch(
      () => undefined
    );
  }
}
