import { auth } from '../firebase';
import { apiUrl } from '../config/api';
import type { RoomSfuTrack } from '../types/angel';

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
}

interface RemotePulledMeta {
  uid: string;
  remoteSessionId: string;
  trackName: string;
  mid: string;
}

async function sfuFetch<T>(
  path: string,
  method: 'GET' | 'POST' | 'PUT',
  body?: unknown
): Promise<{ ok: boolean; status: number; data: T }> {
  const token = await auth.currentUser?.getIdToken();
  if (!token) {
    throw new Error('Authentication required for Cloudflare SFU.');
  }
  const res = await fetch(apiUrl(path), {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = (await res.json().catch(() => ({}))) as T;
  return { ok: res.ok, status: res.status, data };
}

/**
 * Complete end-to-end Cloudflare Realtime SFU (Calls) WebRTC client for Party & Live rooms.
 * - Publishes local microphone (and optional camera) tracks to Cloudflare SFU
 * - Pulls every other speaker's remote audio/video tracks via serialized SDP renegotiation
 * - Plays all remote audio streams cleanly with speaker mute & autoplay-unlock support
 * - Tracks live voice activity (speakingUids) using Web Audio API AnalyserNodes
 */
export class CloudflareRoomSfuClient {
  private pc: RTCPeerConnection | null = null;
  private sessionId: string | null = null;
  private localStream: MediaStream | null = null;
  private localAudioTransceiver: RTCRtpTransceiver | null = null;
  private localVideoTransceiver: RTCRtpTransceiver | null = null;
  private localAudioTrackName = '';
  private localVideoTrackName = '';

  private pulledByKey = new Map<string, RemotePulledMeta>(); // key = `${sessionId}:${trackName}`
  private midToUid = new Map<string, string>();
  private remoteStreams = new Map<string, MediaStream>();
  private remoteAudioEls = new Map<string, HTMLAudioElement>();

  private audioCtx: AudioContext | null = null;
  private analysers = new Map<string, { analyser: AnalyserNode; data: Uint8Array<ArrayBuffer> }>();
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

  private async ensureSession(): Promise<string | null> {
    if (this.destroyed) return null;
    if (this.pc && this.sessionId) return this.sessionId;

    this.callbacks.onStateChange?.('connecting');

    const iceRes = await sfuFetch<{ iceServers?: RTCIceServer[] }>(
      '/api/sfu/ice-servers',
      'GET'
    );
    const iceServers =
      iceRes.ok && Array.isArray(iceRes.data.iceServers) && iceRes.data.iceServers.length > 0
        ? iceRes.data.iceServers
        : [{ urls: ['stun:stun.cloudflare.com:3478'] }];

    const pc = new RTCPeerConnection({
      iceServers,
      bundlePolicy: 'max-bundle',
    });

    pc.ontrack = (event) => {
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
        this.attachRemoteAudio(uid, stream);
        this.attachVoiceMeter(uid, stream);
        event.track.onunmute = () => {
          if (this.destroyed) return;
          this.attachRemoteAudio(uid, stream!);
          this.attachVoiceMeter(uid, stream!);
        };
      }

      this.callbacks.onRemoteStream?.(uid, new MediaStream(stream.getTracks()));
    };

    pc.onconnectionstatechange = () => {
      if (this.destroyed) return;
      if (pc.connectionState === 'connected') {
        this.callbacks.onStateChange?.('connected');
      } else if (pc.connectionState === 'failed') {
        this.callbacks.onStateChange?.('error', 'Voice connection interrupted');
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

  /**
   * Publishes local microphone (and optional camera) to Cloudflare Realtime SFU.
   */
  public publishLocalMedia(options: {
    audio: boolean;
    video: boolean;
    initialMuted?: boolean;
  }): Promise<SfuPublishedInfo | null> {
    return this.enqueue(async () => {
      if (this.destroyed) return null;

      const sessionId = await this.ensureSession();
      if (!sessionId || !this.pc) return null;

      // Reuse already published tracks if matching
      if (this.localStream && this.localAudioTrackName) {
        const hasVideo = Boolean(this.localVideoTrackName);
        if (hasVideo === options.video) {
          this.setLocalAudioMuted(Boolean(options.initialMuted));
          return {
            sfuSessionId: sessionId,
            audioTrackName: this.localAudioTrackName,
            videoTrackName: this.localVideoTrackName,
          };
        }
      }

      // Stop any previous local media before republishing
      await this.unpublishLocalMediaInternal();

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

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: options.audio
          ? {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            }
          : false,
        video: options.video ? naturalVideoConstraints : false,
      });

      if (this.destroyed) {
        stream.getTracks().forEach((t) => t.stop());
        return null;
      }

      this.localStream = stream;
      const audioTrack = stream.getAudioTracks()[0];
      const videoTrack = stream.getVideoTracks()[0];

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

      if (audioTrack) {
        audioTrack.enabled = !options.initialMuted;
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

      const offer = await this.pc.createOffer();
      await this.pc.setLocalDescription(offer);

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
      }>(`/api/sfu/sessions/${encodeURIComponent(sessionId)}/tracks/new`, 'POST', {
        sessionDescription: {
          type: this.pc.localDescription?.type || 'offer',
          sdp: this.pc.localDescription?.sdp || offer.sdp,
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
      this.callbacks.onStateChange?.('connected');

      return {
        sfuSessionId: sessionId,
        audioTrackName: this.localAudioTrackName,
        videoTrackName: this.localVideoTrackName,
      };
    });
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
      await this.unpublishLocalMediaInternal();
    });
  }

  private async unpublishLocalMediaInternal(): Promise<void> {
    const midsToClose: Array<{ mid: string }> = [];
    if (this.localAudioTransceiver?.mid) {
      midsToClose.push({ mid: this.localAudioTransceiver.mid });
    }
    if (this.localVideoTransceiver?.mid) {
      midsToClose.push({ mid: this.localVideoTransceiver.mid });
    }

    if (this.localStream) {
      this.localStream.getTracks().forEach((t) => t.stop());
      this.localStream = null;
    }

    this.analysers.delete(this.selfUid);
    this.localAudioTrackName = '';
    this.localVideoTrackName = '';

    if (this.pc && this.sessionId && midsToClose.length > 0) {
      try {
        this.localAudioTransceiver?.stop();
        this.localVideoTransceiver?.stop();
      } catch {
        // Ignore transceiver stop errors during teardown
      }
      this.localAudioTransceiver = null;
      this.localVideoTransceiver = null;

      try {
        await sfuFetch(
          `/api/sfu/sessions/${encodeURIComponent(this.sessionId)}/tracks/close`,
          'PUT',
          { tracks: midsToClose, force: true }
        );
      } catch {
        // Ignore network errors on close
      }
    }
  }

  public getLocalStream(): MediaStream | null {
    return this.localStream;
  }

  public setLocalAudioMuted(muted: boolean): void {
    if (!this.localStream) return;
    this.localStream.getAudioTracks().forEach((track) => {
      track.enabled = !muted;
    });
  }

  public setSpeakerEnabled(enabled: boolean): void {
    this.speakerEnabled = enabled;
    this.remoteAudioEls.forEach((audio) => {
      audio.muted = !enabled;
      if (enabled && audio.paused) {
        void audio.play().catch(() => {
          this.callbacks.onAudioAutoplayBlocked?.();
        });
      }
    });
  }

  public unlockAudioPlayback(): void {
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      void this.audioCtx.resume();
    }
    this.remoteAudioEls.forEach((audio) => {
      audio.muted = !this.speakerEnabled;
      void audio.play().catch(() => undefined);
    });
  }

  /**
   * Synchronizes remote speakers from Firestore `/rooms/{roomId}/sfu_tracks`.
   * Automatically pulls every new remote audio/video track into this participant's WebRTC connection
   * and cleans up tracks for speakers who left.
   */
  public syncRemoteTracks(remoteDocs: RoomSfuTrack[]): Promise<void> {
    return this.enqueue(async () => {
      if (this.destroyed) return;

      const others = remoteDocs.filter(
        (doc) => doc.uid !== this.selfUid && Boolean(doc.sfuSessionId)
      );

      const desiredKeys = new Set<string>();
      const tracksToPull: Array<{
        uid: string;
        key: string;
        remoteSessionId: string;
        trackName: string;
      }> = [];

      for (const doc of others) {
        if (doc.audioTrackName) {
          const key = `${doc.sfuSessionId}:${doc.audioTrackName}`;
          desiredKeys.add(key);
          if (!this.pulledByKey.has(key)) {
            tracksToPull.push({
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
            tracksToPull.push({
              uid: doc.uid,
              key,
              remoteSessionId: doc.sfuSessionId,
              trackName: doc.videoTrackName,
            });
          }
        }
      }

      // Remove stale remote tracks whose publishers left
      const staleMids: Array<{ mid: string }> = [];
      for (const [key, meta] of Array.from(this.pulledByKey.entries())) {
        if (!desiredKeys.has(key)) {
          this.pulledByKey.delete(key);
          this.midToUid.delete(meta.mid);
          staleMids.push({ mid: meta.mid });

          const stillHasTracksForUid = Array.from(this.pulledByKey.values()).some(
            (m) => m.uid === meta.uid
          );
          if (!stillHasTracksForUid) {
            this.removeRemoteUserAudio(meta.uid);
          }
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

      if (tracksToPull.length === 0) return;

      const sessionId = await this.ensureSession();
      if (!sessionId || !this.pc) return;

      const pullRes = await sfuFetch<{
        requiresImmediateRenegotiation?: boolean;
        sessionDescription?: RTCSessionDescriptionInit;
        tracks?: Array<{ mid?: string; trackName?: string; sessionId?: string; errorCode?: string }>;
        error?: string;
      }>(`/api/sfu/sessions/${encodeURIComponent(sessionId)}/tracks/new`, 'POST', {
        tracks: tracksToPull.map((t) => ({
          location: 'remote',
          sessionId: t.remoteSessionId,
          trackName: t.trackName,
        })),
      });

      if (!pullRes.ok) return;

      const returnedTracks = pullRes.data.tracks || [];
      returnedTracks.forEach((rt, idx) => {
        const reqMeta = tracksToPull[idx];
        if (!reqMeta || !rt.mid || rt.errorCode) return;
        this.midToUid.set(rt.mid, reqMeta.uid);
        this.pulledByKey.set(reqMeta.key, {
          uid: reqMeta.uid,
          remoteSessionId: reqMeta.remoteSessionId,
          trackName: reqMeta.trackName,
          mid: rt.mid,
        });
      });

      if (pullRes.data.requiresImmediateRenegotiation && pullRes.data.sessionDescription) {
        await this.pc.setRemoteDescription(pullRes.data.sessionDescription);
        const answer = await this.pc.createAnswer();
        await this.pc.setLocalDescription(answer);

        await sfuFetch(`/api/sfu/sessions/${encodeURIComponent(sessionId)}/renegotiate`, 'PUT', {
          sessionDescription: {
            type: 'answer',
            sdp: answer.sdp || '',
          },
        });
      }

      this.callbacks.onStateChange?.('connected');
    });
  }

  private attachRemoteAudio(uid: string, stream: MediaStream): void {
    const audioTracks = stream.getAudioTracks();
    if (audioTracks.length === 0) return;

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
    audio.srcObject = new MediaStream(audioTracks);
    audio.volume = 1.0;
    audio.muted = !this.speakerEnabled;
    void audio.play().catch(() => {
      this.callbacks.onAudioAutoplayBlocked?.();
    });
  }

  private removeRemoteUserAudio(uid: string): void {
    const audio = this.remoteAudioEls.get(uid);
    if (audio) {
      audio.pause();
      audio.srcObject = null;
      audio.remove();
      this.remoteAudioEls.delete(uid);
    }
    this.remoteStreams.delete(uid);
    this.analysers.delete(uid);
    this.callbacks.onRemoteStreamRemoved?.(uid);
  }

  private attachVoiceMeter(uid: string, stream: MediaStream): void {
    try {
      const AudioContextCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioContextCtor) return;
      if (!this.audioCtx) {
        this.audioCtx = new AudioContextCtor();
      }
      const source = this.audioCtx.createMediaStreamSource(stream);
      const analyser = this.audioCtx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const data = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      this.analysers.set(uid, { analyser, data });
    } catch {
      // Ignore Web Audio restrictions
    }
  }

  private startVoiceMeterLoop(): void {
    if (this.meterInterval !== null) return;
    this.meterInterval = window.setInterval(() => {
      if (this.destroyed) return;
      const speaking = new Set<string>();
      this.analysers.forEach(({ analyser, data }, uid) => {
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i += 1) {
          sum += data[i];
        }
        const avg = data.length > 0 ? sum / data.length : 0;
        if (avg > 16) {
          speaking.add(uid);
        }
      });

      const sig = Array.from(speaking).sort().join(',');
      if (sig !== this.lastSpeakingSignature) {
        this.lastSpeakingSignature = sig;
        this.callbacks.onSpeakingChange?.(speaking);
      }
    }, 180);
  }

  public async destroy(): Promise<void> {
    this.destroyed = true;
    if (this.meterInterval !== null) {
      window.clearInterval(this.meterInterval);
      this.meterInterval = null;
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
    this.remoteStreams.clear();
    this.analysers.clear();
    this.pulledByKey.clear();
    this.midToUid.clear();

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
