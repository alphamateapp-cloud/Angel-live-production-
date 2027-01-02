import { auth } from '../firebase';
import { apiUrl } from '../config/api';
import type { RoomSfuTrack } from '../types/angel';
import {
  createLiveVoiceChangerPipeline,
  type LiveVoiceChangerPipeline,
  type VoiceChangerSettings,
} from '../utils/voiceChangerEngine';

export interface SfuPublishedInfo {
  sfuSessionId: string;
  audioTrackName: string;
  videoTrackName: string;
}

export type SfuConnectionState =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'unconfigured'
  | 'error';

interface SfuCallbacks {
  onStateChange?: (state: SfuConnectionState, message?: string) => void;
  onRemoteStream?: (uid: string, stream: MediaStream) => void;
  onRemoteStreamRemoved?: (uid: string) => void;
  onSpeakingChange?: (speakingUids: Set<string>) => void;
  onAudioAutoplayBlocked?: () => void;
  onAudioUnlocked?: () => void;
  onSessionRepublished?: (info: SfuPublishedInfo) => void;
}

interface RemotePulledMeta {
  uid: string;
  remoteSessionId: string;
  trackName: string;
  mid: string;
}

const DEFAULT_SFU_ICE_SERVERS: RTCIceServer[] = [
  { urls: ['stun:stun.cloudflare.com:3478'] },
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
];

let cachedSfuIceServers: RTCIceServer[] | null = null;
let cachedSfuIceFetchedAt = 0;
const SFU_ICE_CACHE_TTL_MS = 10 * 60 * 1000;

/**
 * Enhances Opus SDP fmtp parameters for crisp, warm, uninterrupted live voice
 * (enables in-band FEC, disables aggressive DTX voice clipping, targets 64kbps).
 */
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

async function waitForIceGatheringBrief(pc: RTCPeerConnection, maxMs = 600): Promise<void> {
  if (pc.iceGatheringState === 'complete') return;
  await new Promise<void>((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      pc.removeEventListener('icegatheringstatechange', onState);
      resolve();
    };
    const onState = () => {
      if (pc.iceGatheringState === 'complete') done();
    };
    const timer = window.setTimeout(done, maxMs);
    pc.addEventListener('icegatheringstatechange', onState);
  });
}

async function sfuFetch<T>(
  path: string,
  method: 'GET' | 'POST' | 'PUT',
  body?: unknown,
  timeoutMs = 11000
): Promise<{ ok: boolean; status: number; data: T }> {
  const token = await auth.currentUser?.getIdToken();
  if (!token) {
    throw new Error('Authentication required for Cloudflare SFU.');
  }
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(apiUrl(path), {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    const data = (await res.json().catch(() => ({}))) as T;
    return { ok: res.ok, status: res.status, data };
  } catch {
    return { ok: false, status: 0, data: {} as T };
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * Complete end-to-end Cloudflare Realtime SFU (Calls) WebRTC client for Party & Live rooms.
 * - Publishes local microphone (and optional camera) tracks to Cloudflare SFU
 * - Pulls every other speaker's remote audio/video tracks per-publisher with automatic retry backoff
 * - Plays all remote audio streams cleanly with persistent MediaStreams, speaker mute & autoplay-unlock
 * - Tracks live voice activity (speakingUids) using Web Audio API AnalyserNodes
 */
export class CloudflareRoomSfuClient {
  private pc: RTCPeerConnection | null = null;
  private sessionId: string | null = null;
  private localStream: MediaStream | null = null;
  private voiceChangerPipeline: LiveVoiceChangerPipeline | null = null;
  private voiceChangerSettings: VoiceChangerSettings = {
    enabled: false,
    preset: 'off',
    pitchOffset: 0,
    warmth: 0,
  };
  private localAudioTransceiver: RTCRtpTransceiver | null = null;
  private localVideoTransceiver: RTCRtpTransceiver | null = null;
  private localAudioTrackName = '';
  private localVideoTrackName = '';
  private localMuted = false;
  private lastPublishOptions: {
    audio: boolean;
    video: boolean;
    voiceChanger?: VoiceChangerSettings;
  } | null = null;

  private pulledByKey = new Map<string, RemotePulledMeta>(); // key = `${sessionId}:${trackName}`
  private midToUid = new Map<string, string>();
  private latestRemoteDocs: RoomSfuTrack[] = [];
  private pullRetryCounts = new Map<string, number>();
  private pullRetryTimer: number | null = null;
  private recoveryInProgress = false;

  private remoteStreams = new Map<string, MediaStream>();
  private remoteAudioStreams = new Map<string, MediaStream>();
  private remoteAudioEls = new Map<string, HTMLAudioElement>();

  private audioCtx: AudioContext | null = null;
  private analysers = new Map<
    string,
    { analyser: AnalyserNode; source: MediaStreamAudioSourceNode; data: Uint8Array<ArrayBuffer> }
  >();
  private meterInterval: number | null = null;
  private lastSpeakingSignature = '';

  private speakerEnabled = true;
  private facingMode: 'user' | 'environment' = 'user';
  private destroyed = false;
  private opQueue: Promise<void> = Promise.resolve();

  private readonly selfUid: string;
  private readonly callbacks: SfuCallbacks;

  constructor(selfUid: string, callbacks: SfuCallbacks) {
    this.selfUid = selfUid;
    this.callbacks = callbacks;
  }

  private enqueue<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.opQueue.then(fn, fn);
    this.opQueue = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }

  private async getIceServers(): Promise<RTCIceServer[]> {
    if (cachedSfuIceServers && Date.now() - cachedSfuIceFetchedAt < SFU_ICE_CACHE_TTL_MS) {
      return cachedSfuIceServers;
    }
    const iceRes = await sfuFetch<{ iceServers?: RTCIceServer[] }>(
      '/api/sfu/ice-servers',
      'GET',
      undefined,
      6000
    );
    if (iceRes.ok && Array.isArray(iceRes.data.iceServers) && iceRes.data.iceServers.length > 0) {
      const merged = [...iceRes.data.iceServers, ...DEFAULT_SFU_ICE_SERVERS];
      cachedSfuIceServers = merged;
      cachedSfuIceFetchedAt = Date.now();
      return merged;
    }
    return DEFAULT_SFU_ICE_SERVERS;
  }

  private async ensureSession(): Promise<string | null> {
    if (this.destroyed) return null;
    if (this.pc && this.sessionId && this.pc.signalingState !== 'closed') return this.sessionId;

    this.callbacks.onStateChange?.('connecting');

    const iceServers = await this.getIceServers();
    if (this.destroyed) return null;

    const pc = new RTCPeerConnection({
      iceServers,
      bundlePolicy: 'max-bundle',
      iceCandidatePoolSize: 4,
    });

    pc.ontrack = (event) => {
      if (this.destroyed) return;
      const mid = event.transceiver?.mid || '';
      const uid = this.midToUid.get(mid);
      if (!uid) return;

      let stream = this.remoteStreams.get(uid);
      if (!stream) {
        stream = new MediaStream();
        this.remoteStreams.set(uid, stream);
      }
      if (!stream.getTracks().some((t) => t.id === event.track.id)) {
        stream.addTrack(event.track);
      }

      if (event.track.kind === 'audio') {
        // NOTE: Never bind remote WebRTC audio tracks to AudioContext.createMediaStreamSource
        // (known Chromium / Android WebView bug that ducks or silences remote <audio> playback).
        // Remote speaking detection is computed cleanly via pc.getStats() audioLevel below.
        this.attachRemoteAudio(uid, stream);
        event.track.onunmute = () => {
          if (this.destroyed) return;
          this.attachRemoteAudio(uid, stream!);
        };
      }

      this.callbacks.onRemoteStream?.(uid, new MediaStream(stream.getTracks()));
    };

    pc.oniceconnectionstatechange = () => {
      if (this.destroyed || this.pc !== pc) return;
      const state = pc.iceConnectionState;
      if (state === 'connected' || state === 'completed') {
        this.callbacks.onStateChange?.('connected');
        // Ensure all remote audio elements play once media transport is live
        this.remoteStreams.forEach((stream, uid) => {
          if (stream.getAudioTracks().length > 0) {
            this.attachRemoteAudio(uid, stream);
          }
        });
      } else if (state === 'failed') {
        void this.recoverSession();
      }
    };

    pc.onconnectionstatechange = () => {
      if (this.destroyed || this.pc !== pc) return;
      if (pc.connectionState === 'connected') {
        this.callbacks.onStateChange?.('connected');
      } else if (pc.connectionState === 'failed') {
        void this.recoverSession();
      }
    };

    // Create Cloudflare SFU session (empty session first, tracks added via /tracks/new)
    const sessionRes = await sfuFetch<{
      sessionId?: string;
      configured?: boolean;
      error?: string;
    }>('/api/sfu/sessions/new', 'POST', {});

    if (sessionRes.status === 503 || sessionRes.data.configured === false) {
      pc.close();
      this.callbacks.onStateChange?.(
        'unconfigured',
        'Cloudflare SFU keys not configured yet'
      );
      return null;
    }

    if (!sessionRes.ok || !sessionRes.data.sessionId) {
      pc.close();
      this.callbacks.onStateChange?.(
        'error',
        sessionRes.data.error || 'Could not initialize Cloudflare SFU session'
      );
      return null;
    }

    this.pc = pc;
    this.sessionId = sessionRes.data.sessionId;
    this.startVoiceMeterLoop();
    return this.sessionId;
  }

  private async waitForIceConnectedBrief(pc: RTCPeerConnection, maxMs = 1100): Promise<void> {
    if (pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed') return;
    await new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        pc.removeEventListener('iceconnectionstatechange', onState);
        resolve();
      };
      const onState = () => {
        if (
          pc.iceConnectionState === 'connected' ||
          pc.iceConnectionState === 'completed' ||
          pc.iceConnectionState === 'failed' ||
          pc.iceConnectionState === 'closed'
        ) {
          done();
        }
      };
      const timer = window.setTimeout(done, maxMs);
      pc.addEventListener('iceconnectionstatechange', onState);
    });
  }

  private async recoverSession(): Promise<void> {
    if (this.destroyed || this.recoveryInProgress) return;
    this.recoveryInProgress = true;
    try {
      await this.enqueue(async () => {
        if (this.destroyed) return;
        await this.resetPeerSessionInternal();
        const prevPub = this.lastPublishOptions;
        if (prevPub && (prevPub.audio || prevPub.video)) {
          const info = await this.publishLocalMediaInternal({
            audio: prevPub.audio,
            video: prevPub.video,
            initialMuted: this.localMuted,
          });
          if (info) {
            this.callbacks.onSessionRepublished?.(info);
          }
        }
        if (this.latestRemoteDocs.length > 0) {
          await this.syncRemoteTracksInternal(this.latestRemoteDocs);
        }
      });
    } finally {
      this.recoveryInProgress = false;
    }
  }

  private async resetPeerSessionInternal(): Promise<void> {
    if (this.pc) {
      try {
        this.pc.ontrack = null;
        this.pc.oniceconnectionstatechange = null;
        this.pc.onconnectionstatechange = null;
        this.pc.close();
      } catch {
        // Ignore
      }
      this.pc = null;
    }
    this.sessionId = null;
    this.localAudioTransceiver = null;
    this.localVideoTransceiver = null;
    this.localAudioTrackName = '';
    this.localVideoTrackName = '';
    this.pulledByKey.clear();
    this.midToUid.clear();
    this.pullRetryCounts.clear();
    for (const uid of Array.from(this.remoteAudioEls.keys())) {
      this.removeRemoteUserAudio(uid);
    }
  }

  /**
   * Publishes local microphone (and optional camera) to Cloudflare Realtime SFU.
   */
  public publishLocalMedia(options: {
    audio: boolean;
    video: boolean;
    initialMuted?: boolean;
    voiceChanger?: VoiceChangerSettings;
  }): Promise<SfuPublishedInfo | null> {
    return this.enqueue(() => this.publishLocalMediaInternal(options));
  }

  private async publishLocalMediaInternal(options: {
    audio: boolean;
    video: boolean;
    initialMuted?: boolean;
    voiceChanger?: VoiceChangerSettings;
  }): Promise<SfuPublishedInfo | null> {
    if (this.destroyed) return null;

    if (options.voiceChanger) {
      this.voiceChangerSettings = options.voiceChanger;
    }

    const sessionId = await this.ensureSession();
    if (!sessionId || !this.pc) return null;

    this.lastPublishOptions = {
      audio: options.audio,
      video: options.video,
      voiceChanger: this.voiceChangerSettings,
    };

    // Reuse already published tracks if matching (republish if turning Voice Changer DSP on from raw mic)
    const wantVoicePipeline =
      Boolean(this.voiceChangerSettings.enabled) &&
      this.voiceChangerSettings.preset !== 'off';
    const pipelineMismatch = wantVoicePipeline && !this.voiceChangerPipeline;
    if (this.localStream && this.localAudioTrackName && !pipelineMismatch) {
      const hasVideo = Boolean(this.localVideoTrackName);
      if (hasVideo === options.video) {
        this.setLocalAudioMuted(Boolean(options.initialMuted));
        this.voiceChangerPipeline?.updateSettings(this.voiceChangerSettings);
        return {
          sfuSessionId: sessionId,
          audioTrackName: this.localAudioTrackName,
          videoTrackName: this.localVideoTrackName,
        };
      }
    }

    // Stop any previous local media cleanly before republishing
    await this.unpublishLocalMediaInternal(false);

    const activeSessionId = await this.ensureSession();
    if (!activeSessionId || !this.pc) return null;

    const isPortraitViewport =
      typeof window !== 'undefined' && window.innerHeight > window.innerWidth;
    const naturalVideoConstraints: MediaTrackConstraints = isPortraitViewport
      ? {
          facingMode: this.facingMode,
          frameRate: { ideal: 24, max: 30 },
        }
      : {
          facingMode: this.facingMode,
          width: { ideal: 1280 },
          height: { ideal: 720 },
          frameRate: { ideal: 24, max: 30 },
        };

    const rawStream = await navigator.mediaDevices.getUserMedia({
      audio: options.audio
        ? {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
            channelCount: 1,
          }
        : false,
      video: options.video ? naturalVideoConstraints : false,
    });

    if (this.destroyed || !this.pc) {
      rawStream.getTracks().forEach((t) => t.stop());
      return null;
    }

    let audioTrack = rawStream.getAudioTracks()[0];
    const videoTrack = rawStream.getVideoTracks()[0];

    if (
      audioTrack &&
      this.voiceChangerSettings.enabled &&
      this.voiceChangerSettings.preset !== 'off'
    ) {
      const pipeline = await createLiveVoiceChangerPipeline(
        new MediaStream([audioTrack]),
        this.voiceChangerSettings,
        Boolean(options.initialMuted)
      ).catch(() => null);
      if (this.destroyed || !this.pc) {
        pipeline?.dispose();
        rawStream.getTracks().forEach((t) => t.stop());
        return null;
      }
      if (pipeline) {
        this.voiceChangerPipeline = pipeline;
        audioTrack = pipeline.processedTrack;
      }
    }

    const assembledTracks: MediaStreamTrack[] = [];
    if (audioTrack) assembledTracks.push(audioTrack);
    if (videoTrack) assembledTracks.push(videoTrack);
    this.localStream = assembledTracks.length > 0 ? new MediaStream(assembledTracks) : null;

    if (videoTrack && typeof videoTrack.getCapabilities === 'function') {
      try {
        const caps = videoTrack.getCapabilities() as { zoom?: { min?: number; max?: number } };
        if (caps?.zoom && typeof caps.zoom.min === 'number') {
          await videoTrack.applyConstraints({
            advanced: [{ zoom: caps.zoom.min } as MediaTrackConstraintSet],
          });
        }
      } catch {
        // Safe fallback if zoom constraint unsupported
      }
    }

    this.localMuted = Boolean(options.initialMuted);
    if (audioTrack) {
      audioTrack.enabled = !this.localMuted;
      this.localAudioTransceiver = this.pc.addTransceiver(audioTrack, {
        direction: 'sendonly',
      });
      this.attachVoiceMeter(this.selfUid, new MediaStream([audioTrack]));
    }
    if (videoTrack) {
      this.localVideoTransceiver = this.pc.addTransceiver(videoTrack, {
        direction: 'sendonly',
      });
    }

    const rawOffer = await this.pc.createOffer();
    const offer: RTCSessionDescriptionInit = {
      type: rawOffer.type,
      sdp: preferHighQualityOpus(rawOffer.sdp || ''),
    };
    await this.pc.setLocalDescription(offer);
    await waitForIceGatheringBrief(this.pc, 600);

    const tracksPayload: Array<{ location: 'local'; mid: string; trackName: string }> = [];
    const nonce = Date.now().toString(36);

    if (audioTrack && this.localAudioTransceiver?.mid) {
      this.localAudioTrackName = `aud_${this.selfUid}_${nonce}`;
      tracksPayload.push({
        location: 'local',
        mid: this.localAudioTransceiver.mid,
        trackName: this.localAudioTrackName,
      });
    }
    if (videoTrack && this.localVideoTransceiver?.mid) {
      this.localVideoTrackName = `vid_${this.selfUid}_${nonce}`;
      tracksPayload.push({
        location: 'local',
        mid: this.localVideoTransceiver.mid,
        trackName: this.localVideoTrackName,
      });
    }

    if (tracksPayload.length === 0) return null;

    const pubRes = await sfuFetch<{
      sessionDescription?: RTCSessionDescriptionInit;
      error?: string;
    }>(`/api/sfu/sessions/${encodeURIComponent(activeSessionId)}/tracks/new`, 'POST', {
      sessionDescription: {
        type: this.pc.localDescription?.type || 'offer',
        sdp: preferHighQualityOpus(this.pc.localDescription?.sdp || offer.sdp || ''),
      },
      tracks: tracksPayload,
    });

    if (!pubRes.ok || !pubRes.data.sessionDescription) {
      this.callbacks.onStateChange?.(
        'error',
        pubRes.data.error || 'Failed to publish voice to SFU'
      );
      return null;
    }

    await this.pc.setRemoteDescription(pubRes.data.sessionDescription);
    // Wait briefly (max 1.1s) for DTLS/ICE to reach Cloudflare edge so viewers pulling this
    // track immediately get live audio on their very first pull.
    await this.waitForIceConnectedBrief(this.pc, 1100);
    this.callbacks.onStateChange?.('connected');

    return {
      sfuSessionId: activeSessionId,
      audioTrackName: this.localAudioTrackName,
      videoTrackName: this.localVideoTrackName,
    };
  }

  public getFacingMode(): 'user' | 'environment' {
    return this.facingMode;
  }

  public async flipCamera(): Promise<MediaStream | null> {
    if (this.destroyed || !this.localVideoTransceiver?.sender) return this.localStream;
    const nextFacing: 'user' | 'environment' =
      this.facingMode === 'user' ? 'environment' : 'user';
    const isPortraitViewport =
      typeof window !== 'undefined' && window.innerHeight > window.innerWidth;
    const buildConstraints = (exact: boolean): MediaTrackConstraints =>
      isPortraitViewport
        ? {
            facingMode: exact ? { exact: nextFacing } : nextFacing,
            frameRate: { ideal: 24, max: 30 },
          }
        : {
            facingMode: exact ? { exact: nextFacing } : nextFacing,
            width: { ideal: 1280 },
            height: { ideal: 720 },
            frameRate: { ideal: 24, max: 30 },
          };

    try {
      let videoStream: MediaStream;
      try {
        videoStream = await navigator.mediaDevices.getUserMedia({
          video: buildConstraints(true),
          audio: false,
        });
      } catch {
        videoStream = await navigator.mediaDevices.getUserMedia({
          video: buildConstraints(false),
          audio: false,
        });
      }
      const newTrack = videoStream.getVideoTracks()[0];
      if (!newTrack) return this.localStream;

      if (typeof newTrack.getCapabilities === 'function') {
        try {
          const caps = newTrack.getCapabilities() as { zoom?: { min?: number; max?: number } };
          if (caps?.zoom && typeof caps.zoom.min === 'number') {
            await newTrack.applyConstraints({
              advanced: [{ zoom: caps.zoom.min } as MediaTrackConstraintSet],
            });
          }
        } catch {
          // Ignore unsupported zoom constraint
        }
      }

      const oldTracks = this.localStream?.getVideoTracks() || [];
      await this.localVideoTransceiver.sender.replaceTrack(newTrack);
      this.facingMode = nextFacing;
      const audioTracks = this.localStream?.getAudioTracks() || [];
      this.localStream = new MediaStream([...audioTracks, newTrack]);
      oldTracks.forEach((t) => t.stop());
      return this.localStream;
    } catch {
      return this.localStream;
    }
  }

  public unpublishLocalMedia(): Promise<void> {
    return this.enqueue(async () => {
      await this.unpublishLocalMediaInternal(true);
    });
  }

  private async unpublishLocalMediaInternal(clearLastOptions = true): Promise<void> {
    if (clearLastOptions) {
      this.lastPublishOptions = null;
    }

    const midsToClose: Array<{ mid: string }> = [];
    if (this.localAudioTransceiver?.mid) {
      midsToClose.push({ mid: this.localAudioTransceiver.mid });
    }
    if (this.localVideoTransceiver?.mid) {
      midsToClose.push({ mid: this.localVideoTransceiver.mid });
    }

    if (this.voiceChangerPipeline) {
      this.voiceChangerPipeline.dispose();
      this.voiceChangerPipeline = null;
    }
    if (this.localStream) {
      this.localStream.getTracks().forEach((t) => t.stop());
      this.localStream = null;
    }

    this.detachVoiceMeter(this.selfUid);
    this.localAudioTrackName = '';
    this.localVideoTrackName = '';

    if (this.pc && this.sessionId && midsToClose.length > 0) {
      try {
        if (this.localAudioTransceiver) {
          this.localAudioTransceiver.direction = 'inactive';
          await this.localAudioTransceiver.sender.replaceTrack(null).catch(() => undefined);
        }
        if (this.localVideoTransceiver) {
          this.localVideoTransceiver.direction = 'inactive';
          await this.localVideoTransceiver.sender.replaceTrack(null).catch(() => undefined);
        }
      } catch {
        // Ignore transceiver mute errors during teardown
      }
      this.localAudioTransceiver = null;
      this.localVideoTransceiver = null;

      try {
        // Properly renegotiate track closure with Cloudflare SFU so local & remote SDP stay 100% synced
        const offer = await this.pc.createOffer();
        await this.pc.setLocalDescription(offer);
        const closeRes = await sfuFetch<{ sessionDescription?: RTCSessionDescriptionInit }>(
          `/api/sfu/sessions/${encodeURIComponent(this.sessionId)}/tracks/close`,
          'PUT',
          {
            tracks: midsToClose,
            sessionDescription: {
              type: this.pc.localDescription?.type || 'offer',
              sdp: this.pc.localDescription?.sdp || offer.sdp,
            },
            force: false,
          }
        );
        if (closeRes.ok && closeRes.data.sessionDescription) {
          await this.pc.setRemoteDescription(closeRes.data.sessionDescription);
        } else {
          // Fallback: force close and rebuild session cleanly so future seat joins never fail SDP sync
          await sfuFetch(
            `/api/sfu/sessions/${encodeURIComponent(this.sessionId)}/tracks/close`,
            'PUT',
            { tracks: midsToClose, force: true }
          );
          await this.resetPeerSessionInternal();
          if (clearLastOptions && this.latestRemoteDocs.length > 0) {
            await this.syncRemoteTracksInternal(this.latestRemoteDocs);
          }
        }
      } catch {
        // Rebuild session cleanly if close renegotiation failed
        await this.resetPeerSessionInternal();
        if (clearLastOptions && this.latestRemoteDocs.length > 0) {
          await this.syncRemoteTracksInternal(this.latestRemoteDocs);
        }
      }
    } else {
      this.localAudioTransceiver = null;
      this.localVideoTransceiver = null;
    }
  }

  public getLocalStream(): MediaStream | null {
    return this.localStream;
  }

  public setVoiceChangerSettings(settings: VoiceChangerSettings): void {
    this.voiceChangerSettings = settings;
    this.voiceChangerPipeline?.updateSettings(settings);
  }

  public setLocalAudioMuted(muted: boolean): void {
    this.localMuted = muted;
    this.voiceChangerPipeline?.setMuted(muted);
    if (!this.localStream) return;
    this.localStream.getAudioTracks().forEach((track) => {
      track.enabled = !muted;
    });
  }

  public setSpeakerEnabled(enabled: boolean): void {
    this.speakerEnabled = enabled;
    this.remoteAudioEls.forEach((audio) => {
      audio.muted = !enabled;
      audio.volume = 1.0;
      if (enabled && audio.paused) {
        void audio
          .play()
          .then(() => {
            this.callbacks.onAudioUnlocked?.();
          })
          .catch(() => {
            this.callbacks.onAudioAutoplayBlocked?.();
          });
      }
    });
  }

  public unlockAudioPlayback(): void {
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      void this.audioCtx.resume().catch(() => undefined);
    }
    let anyUnblocked = false;
    this.remoteAudioEls.forEach((audio) => {
      audio.muted = !this.speakerEnabled;
      audio.volume = 1.0;
      if (this.speakerEnabled) {
        void audio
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
    });
  }

  /**
   * Synchronizes remote speakers from Firestore `/rooms/{roomId}/sfu_tracks`.
   * Pulls tracks per-publisher so one stale/expired speaker doc can NEVER silence other active speakers,
   * and retries transient `track_not_found` errors with backoff while the publisher's ICE finishes connecting.
   */
  public syncRemoteTracks(remoteDocs: RoomSfuTrack[]): Promise<void> {
    this.latestRemoteDocs = remoteDocs;
    return this.enqueue(() => this.syncRemoteTracksInternal(remoteDocs));
  }

  private schedulePullRetry(): void {
    if (this.destroyed || this.pullRetryTimer !== null) return;
    this.pullRetryTimer = window.setTimeout(() => {
      this.pullRetryTimer = null;
      if (!this.destroyed && this.latestRemoteDocs.length > 0) {
        void this.enqueue(() => this.syncRemoteTracksInternal(this.latestRemoteDocs));
      }
    }, 1400);
  }

  private async syncRemoteTracksInternal(remoteDocs: RoomSfuTrack[]): Promise<void> {
    if (this.destroyed) return;

    const others = remoteDocs.filter(
      (doc) => doc.uid !== this.selfUid && Boolean(doc.sfuSessionId)
    );

    const desiredKeys = new Set<string>();
    const pendingByPublisher = new Map<
      string,
      Array<{
        uid: string;
        key: string;
        remoteSessionId: string;
        trackName: string;
      }>
    >();

    for (const doc of others) {
      const pubTracks: Array<{
        uid: string;
        key: string;
        remoteSessionId: string;
        trackName: string;
      }> = [];

      if (doc.audioTrackName) {
        const key = `${doc.sfuSessionId}:${doc.audioTrackName}`;
        desiredKeys.add(key);
        if (!this.pulledByKey.has(key)) {
          pubTracks.push({
            uid: doc.uid,
            key,
            remoteSessionId: doc.sfuSessionId,
            trackName: doc.audioTrackName,
          });
        }
      }
      if (doc.videoTrackName) {
        const key = `${doc.sfuSessionId}:${doc.videoTrackName}`;
        desiredKeys.add(key);
        if (!this.pulledByKey.has(key)) {
          pubTracks.push({
            uid: doc.uid,
            key,
            remoteSessionId: doc.sfuSessionId,
            trackName: doc.videoTrackName,
          });
        }
      }
      if (pubTracks.length > 0) {
        pendingByPublisher.set(doc.uid, pubTracks);
      }
    }

    // Remove stale remote tracks whose publishers left
    const staleMids: Array<{ mid: string }> = [];
    for (const [key, meta] of Array.from(this.pulledByKey.entries())) {
      if (!desiredKeys.has(key)) {
        this.pulledByKey.delete(key);
        this.midToUid.delete(meta.mid);
        this.pullRetryCounts.delete(key);
        staleMids.push({ mid: meta.mid });

        const stillHasTracksForUid = Array.from(this.pulledByKey.values()).some(
          (m) => m.uid === meta.uid
        );
        if (!stillHasTracksForUid) {
          this.removeRemoteUserAudio(meta.uid);
        }
      }
    }

    // Clear retry counts for disappeared tracks
    for (const key of Array.from(this.pullRetryCounts.keys())) {
      if (!desiredKeys.has(key)) {
        this.pullRetryCounts.delete(key);
      }
    }

    if (staleMids.length > 0 && this.sessionId) {
      try {
        await sfuFetch(
          `/api/sfu/sessions/${encodeURIComponent(this.sessionId)}/tracks/close`,
          'PUT',
          { tracks: staleMids, force: true }
        );
      } catch {
        // Ignore stale close errors
      }
    }

    if (pendingByPublisher.size === 0) return;

    const sessionId = await this.ensureSession();
    if (!sessionId || !this.pc) return;

    let needsRetry = false;

    // Pull per publisher so a single stale/expired speaker doc NEVER blocks active speakers!
    for (const tracksToPull of pendingByPublisher.values()) {
      if (this.destroyed || !this.pc || !this.sessionId) break;

      const eligible = tracksToPull.filter((t) => (this.pullRetryCounts.get(t.key) || 0) < 5);
      if (eligible.length === 0) continue;

      const pullRes = await sfuFetch<{
        requiresImmediateRenegotiation?: boolean;
        sessionDescription?: RTCSessionDescriptionInit;
        tracks?: Array<{ mid?: string; trackName?: string; sessionId?: string; errorCode?: string }>;
        error?: string;
      }>(`/api/sfu/sessions/${encodeURIComponent(this.sessionId)}/tracks/new`, 'POST', {
        tracks: eligible.map((t) => ({
          location: 'remote',
          sessionId: t.remoteSessionId,
          trackName: t.trackName,
        })),
      });

      if (!pullRes.ok) {
        for (const t of eligible) {
          const attempts = (this.pullRetryCounts.get(t.key) || 0) + 1;
          this.pullRetryCounts.set(t.key, attempts);
          if (attempts < 5) needsRetry = true;
        }
        continue;
      }

      const returnedTracks = pullRes.data.tracks || [];
      let pulledAny = false;
      returnedTracks.forEach((rt, idx) => {
        const reqMeta = eligible[idx];
        if (!reqMeta) return;
        if (!rt || !rt.mid || rt.errorCode) {
          const attempts = (this.pullRetryCounts.get(reqMeta.key) || 0) + 1;
          this.pullRetryCounts.set(reqMeta.key, attempts);
          if (attempts < 5) needsRetry = true;
          return;
        }
        pulledAny = true;
        this.pullRetryCounts.delete(reqMeta.key);
        this.midToUid.set(rt.mid, reqMeta.uid);
        this.pulledByKey.set(reqMeta.key, {
          uid: reqMeta.uid,
          remoteSessionId: reqMeta.remoteSessionId,
          trackName: reqMeta.trackName,
          mid: rt.mid,
        });
      });

      if (
        pulledAny &&
        pullRes.data.requiresImmediateRenegotiation &&
        pullRes.data.sessionDescription &&
        this.pc
      ) {
        try {
          await this.pc.setRemoteDescription(pullRes.data.sessionDescription);
          const rawAnswer = await this.pc.createAnswer();
          const answer: RTCSessionDescriptionInit = {
            type: rawAnswer.type,
            sdp: preferHighQualityOpus(rawAnswer.sdp || ''),
          };
          await this.pc.setLocalDescription(answer);
          await waitForIceGatheringBrief(this.pc, 500);

          const renegRes = await sfuFetch<{ error?: string }>(
            `/api/sfu/sessions/${encodeURIComponent(this.sessionId)}/renegotiate`,
            'PUT',
            {
              sessionDescription: {
                type: this.pc.localDescription?.type || 'answer',
                sdp: preferHighQualityOpus(this.pc.localDescription?.sdp || answer.sdp || ''),
              },
            }
          );

          if (!renegRes.ok) {
            for (const t of eligible) {
              this.pulledByKey.delete(t.key);
              const attempts = (this.pullRetryCounts.get(t.key) || 0) + 1;
              this.pullRetryCounts.set(t.key, attempts);
              if (attempts < 5) needsRetry = true;
            }
          }
        } catch {
          // If SDP renegotiation collided, allow retry on next cycle
          for (const t of eligible) {
            this.pulledByKey.delete(t.key);
            const attempts = (this.pullRetryCounts.get(t.key) || 0) + 1;
            this.pullRetryCounts.set(t.key, attempts);
            if (attempts < 5) needsRetry = true;
          }
        }
      }
    }

    if (needsRetry) {
      this.schedulePullRetry();
    }

    this.callbacks.onStateChange?.('connected');
  }

  private attachRemoteAudio(uid: string, stream: MediaStream): void {
    const audioTracks = stream.getAudioTracks().filter((t) => t.readyState !== 'ended');
    if (audioTracks.length === 0) return;

    // Maintain ONE persistent MediaStream per remote speaker so Chrome / Android WebView
    // never interrupt active playback by reassigning srcObject.
    let persistentStream = this.remoteAudioStreams.get(uid);
    if (!persistentStream) {
      persistentStream = new MediaStream(audioTracks);
      this.remoteAudioStreams.set(uid, persistentStream);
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

    let audio = this.remoteAudioEls.get(uid);
    if (!audio) {
      audio = document.createElement('audio');
      audio.autoplay = true;
      audio.setAttribute('playsinline', 'true');
      audio.setAttribute('webkit-playsinline', 'true');
      audio.style.position = 'fixed';
      audio.style.width = '1px';
      audio.style.height = '1px';
      audio.style.opacity = '0';
      audio.style.pointerEvents = 'none';
      audio.style.top = '0';
      audio.style.left = '0';
      document.body.appendChild(audio);
      this.remoteAudioEls.set(uid, audio);
    }

    if (audio.srcObject !== persistentStream) {
      audio.srcObject = persistentStream;
    }
    audio.volume = 1.0;
    audio.muted = !this.speakerEnabled;
    if (this.speakerEnabled) {
      void audio
        .play()
        .then(() => {
          this.callbacks.onAudioUnlocked?.();
        })
        .catch(() => {
          this.callbacks.onAudioAutoplayBlocked?.();
        });
    }
  }

  private removeRemoteUserAudio(uid: string): void {
    const audio = this.remoteAudioEls.get(uid);
    if (audio) {
      audio.pause();
      audio.srcObject = null;
      audio.remove();
      this.remoteAudioEls.delete(uid);
    }
    this.remoteAudioStreams.delete(uid);
    this.remoteStreams.delete(uid);
    this.detachVoiceMeter(uid);
    this.callbacks.onRemoteStreamRemoved?.(uid);
  }

  private attachVoiceMeter(uid: string, stream: MediaStream): void {
    const audioTracks = stream.getAudioTracks().filter((t) => t.readyState !== 'ended');
    if (audioTracks.length === 0) return;
    try {
      const AudioContextCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioContextCtor) return;
      if (!this.audioCtx) {
        this.audioCtx = new AudioContextCtor();
      }
      this.detachVoiceMeter(uid);
      const source = this.audioCtx.createMediaStreamSource(new MediaStream(audioTracks));
      const analyser = this.audioCtx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const data = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      this.analysers.set(uid, { analyser, source, data });
    } catch {
      // Ignore Web Audio restrictions
    }
  }

  private detachVoiceMeter(uid: string): void {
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

  private startVoiceMeterLoop(): void {
    if (this.meterInterval !== null) return;
    let polling = false;
    this.meterInterval = window.setInterval(() => {
      if (this.destroyed || polling) return;
      polling = true;
      void (async () => {
        try {
          const speaking = new Set<string>();

          // 1. Local microphone meter (safe to use Web Audio AnalyserNode on local mic track)
          this.analysers.forEach(({ analyser, data }, uid) => {
            if (uid === this.selfUid && this.localMuted) return;
            analyser.getByteFrequencyData(data);
            let sum = 0;
            for (let i = 0; i < data.length; i += 1) {
              sum += data[i];
            }
            const avg = data.length > 0 ? sum / data.length : 0;
            if (avg > 15) {
              speaking.add(uid);
            }
          });

          // 2. Remote speakers via WebRTC inbound-rtp audioLevel (zero AudioContext ducking on Android/Chrome!)
          if (this.pc && this.pc.connectionState !== 'closed' && this.remoteStreams.size > 0) {
            const trackIdToUid = new Map<string, string>();
            this.remoteStreams.forEach((stream, uid) => {
              stream.getAudioTracks().forEach((t) => trackIdToUid.set(t.id, uid));
            });
            try {
              const stats = await this.pc.getStats();
              stats.forEach((report) => {
                if (report.type === 'inbound-rtp' && report.kind === 'audio') {
                  const audioLevel =
                    typeof (report as { audioLevel?: unknown }).audioLevel === 'number'
                      ? (report as { audioLevel: number }).audioLevel
                      : 0;
                  if (audioLevel > 0.015) {
                    const mid =
                      typeof (report as { mid?: unknown }).mid === 'string'
                        ? (report as { mid: string }).mid
                        : '';
                    const trackId =
                      typeof (report as { trackIdentifier?: unknown }).trackIdentifier === 'string'
                        ? (report as { trackIdentifier: string }).trackIdentifier
                        : '';
                    const uid =
                      (mid ? this.midToUid.get(mid) : undefined) ||
                      (trackId ? trackIdToUid.get(trackId) : undefined);
                    if (uid) speaking.add(uid);
                  }
                }
              });
            } catch {
              // Ignore transient getStats error
            }
          }

          if (this.destroyed) return;
          const sig = Array.from(speaking).sort().join(',');
          if (sig !== this.lastSpeakingSignature) {
            this.lastSpeakingSignature = sig;
            this.callbacks.onSpeakingChange?.(speaking);
          }
        } finally {
          polling = false;
        }
      })();
    }, 200);
  }

  public async destroy(): Promise<void> {
    this.destroyed = true;
    if (this.pullRetryTimer !== null) {
      window.clearTimeout(this.pullRetryTimer);
      this.pullRetryTimer = null;
    }
    if (this.meterInterval !== null) {
      window.clearInterval(this.meterInterval);
      this.meterInterval = null;
    }

    if (this.voiceChangerPipeline) {
      this.voiceChangerPipeline.dispose();
      this.voiceChangerPipeline = null;
    }
    if (this.localStream) {
      this.localStream.getTracks().forEach((t) => t.stop());
      this.localStream = null;
    }

    this.remoteAudioEls.forEach((audio) => {
      audio.pause();
      audio.srcObject = null;
      audio.remove();
    });
    this.remoteAudioEls.clear();
    this.remoteAudioStreams.clear();
    this.remoteStreams.clear();
    for (const uid of Array.from(this.analysers.keys())) {
      this.detachVoiceMeter(uid);
    }
    this.pulledByKey.clear();
    this.midToUid.clear();
    this.pullRetryCounts.clear();
    this.latestRemoteDocs = [];

    if (this.audioCtx) {
      try {
        await this.audioCtx.close();
      } catch {
        // ignore
      }
      this.audioCtx = null;
    }

    if (this.pc) {
      this.pc.close();
      this.pc = null;
    }
    this.sessionId = null;
  }
}
