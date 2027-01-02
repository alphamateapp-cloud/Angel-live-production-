import { auth } from '../firebase';
import { wsUrl } from '../config/api';

export interface WsRoomViewer {
  uid: string;
  displayName: string;
  username: string;
  avatarUrl: string;
  level: number;
  vipLevel: number;
  superVipLevel: number;
  blueTick: boolean;
  joinedAt: number;
}

export interface WsSfuTrack {
  uid: string;
  roomId: string;
  displayName: string;
  sfuSessionId: string;
  audioTrackName: string;
  videoTrackName: string;
  isMuted: boolean;
  updatedAt: number;
}

export interface WsRtcPeer {
  uid: string;
  roomId: string;
  displayName: string;
  sessionId: string;
  publishingAudio: boolean;
  publishingVideo: boolean;
  isMuted: boolean;
  updatedAt: number;
}

export interface WsRtcSignal {
  roomId: string;
  fromUid: string;
  toUid: string;
  fromSessionId: string;
  toSessionId: string;
  signalType: 'offer' | 'answer' | 'ice';
  payload: string;
}

export interface WsEligibleCoHost {
  roomId: string;
  hostUid: string;
  hostName: string;
  hostAvatar: string;
  hostLevel: number;
  title: string;
  viewerCount: number;
}

export interface WsCoHostInvite {
  id: string;
  fromUid: string;
  fromName: string;
  fromAvatar: string;
  fromLevel: number;
  fromRoomId: string;
  toUid: string;
  toName?: string;
  toAvatar?: string;
  toRoomId: string;
  createdAt: number;
  expiresAt: number;
  serverNow: number;
}

export interface WsPkPending {
  id: string;
  fromUid: string;
  fromName: string;
  toUid: string;
  createdAt: number;
  expiresAt: number;
  serverNow?: number;
}

export interface WsPkActive {
  id: string;
  startedAt: number;
  endsAt: number;
  hostAScore: number;
  hostBScore: number;
}

export interface WsPkResult {
  winnerUid: string | null;
  winnerName: string;
  isDraw: boolean;
  hostAScore: number;
  hostBScore: number;
  endedAt: number;
}

export interface WsCoHostLinkState {
  linkId: string;
  roomAId: string;
  hostAUid: string;
  hostAName: string;
  hostAAvatar: string;
  hostALevel: number;
  roomBId: string;
  hostBUid: string;
  hostBName: string;
  hostBAvatar: string;
  hostBLevel: number;
  createdAt: number;
  pkPending: WsPkPending | null;
  pkActive: WsPkActive | null;
  lastPkResult: WsPkResult | null;
  serverNow: number;
}

export interface WsGlobalLinkSummary {
  linkId: string;
  roomAId: string;
  hostAUid: string;
  hostAName: string;
  hostAAvatar: string;
  roomBId: string;
  hostBUid: string;
  hostBName: string;
  hostBAvatar: string;
  pkActive: boolean;
  pkEndsAt: number | null;
  hostAScore: number;
  hostBScore: number;
}

export interface WsChatMessage {
  id: string;
  roomId: string;
  senderId: string;
  senderName: string;
  senderVip: number;
  senderSuperVip: number;
  senderLevel: number;
  senderAvatar: string;
  senderBlueTick: boolean;
  senderIsAdmin?: boolean;
  senderIsOfficial?: boolean;
  senderIsModerator?: boolean;
  entryType: string;
  edited: boolean;
  text: string;
  giftId: string;
  giftName: string;
}

export interface WsGiftBroadcast {
  replayKey: string;
  giftId: string;
  giftName: string;
  senderUid: string;
  senderName: string;
  senderAvatar: string;
  recipientUid: string;
  recipientUids?: string[];
  recipientName: string;
  coins: number;
  charmValue: number;
  comboCount: number;
}

export interface JoinRoomParams {
  roomId: string;
  roomType: 'solo' | 'pk' | 'party';
  title: string;
  hostId: string;
  hostName: string;
  hostAvatar: string;
  hostLevel: number;
  coverUrl: string;
  profile: {
    displayName: string;
    username: string;
    avatarUrl: string;
    level: number;
    vipLevel: number;
    superVipLevel: number;
    blueTick: boolean;
  };
}

type WsEventHandler = (payload: Record<string, unknown>) => void;

class RealtimeSocketClient {
  private ws: WebSocket | null = null;
  private connecting = false;
  private reconnectAttempts = 0;
  private reconnectTimer: number | null = null;
  private pingTimer: number | null = null;
  private listeners = new Map<string, Set<WsEventHandler>>();
  private outboundQueue: Array<Record<string, unknown>> = [];
  private activeRoomJoin: JoinRoomParams | null = null;
  private lastSfuPublish: Record<string, unknown> | null = null;
  private lastRtcPeerState: Record<string, unknown> | null = null;
  private globalLinks: WsGlobalLinkSummary[] = [];
  private globalLinkSubscribers = new Set<(links: WsGlobalLinkSummary[]) => void>();
  private closedPartyRoomIds = new Set<string>();
  private closedPartySubscribers = new Set<(ids: Set<string>) => void>();
  private serverTimeOffsetMs = 0;

  public isConnected(): boolean {
    return this.ws !== null && this.ws.readyState === WebSocket.OPEN;
  }

  public getServerNow(): number {
    return Date.now() + this.serverTimeOffsetMs;
  }

  public getGlobalLinks(): WsGlobalLinkSummary[] {
    return this.globalLinks;
  }

  public subscribeGlobalLinks(cb: (links: WsGlobalLinkSummary[]) => void): () => void {
    this.globalLinkSubscribers.add(cb);
    cb(this.globalLinks);
    return () => {
      this.globalLinkSubscribers.delete(cb);
    };
  }

  public subscribeClosedPartyRooms(cb: (ids: Set<string>) => void): () => void {
    this.closedPartySubscribers.add(cb);
    cb(new Set(this.closedPartyRoomIds));
    return () => {
      this.closedPartySubscribers.delete(cb);
    };
  }

  public clearClosedPartyRoomId(roomId: string): void {
    if (!this.closedPartyRoomIds.has(roomId)) return;
    this.closedPartyRoomIds.delete(roomId);
    const snapshot = new Set(this.closedPartyRoomIds);
    for (const cb of Array.from(this.closedPartySubscribers)) {
      try {
        cb(snapshot);
      } catch {
        // Ignore
      }
    }
  }

  public on(eventType: string, handler: WsEventHandler): () => void {
    let set = this.listeners.get(eventType);
    if (!set) {
      set = new Set();
      this.listeners.set(eventType, set);
    }
    set.add(handler);
    return () => {
      set?.delete(handler);
      if (set && set.size === 0) {
        this.listeners.delete(eventType);
      }
    };
  }

  private emit(eventType: string, payload: Record<string, unknown>): void {
    const set = this.listeners.get(eventType);
    if (!set) return;
    for (const handler of Array.from(set)) {
      try {
        handler(payload);
      } catch {
        // Isolate subscriber errors
      }
    }
  }

  public async ensureConnected(): Promise<void> {
    if (this.isConnected() || this.connecting) return;
    const user = auth.currentUser;
    if (!user) return;

    this.connecting = true;
    try {
      const token = await user.getIdToken();
      if (!token) {
        this.connecting = false;
        return;
      }

      if (this.ws) {
        try {
          this.ws.onopen = null;
          this.ws.onmessage = null;
          this.ws.onclose = null;
          this.ws.onerror = null;
          this.ws.close();
        } catch {
          // Ignore
        }
        this.ws = null;
      }

      const url = `${wsUrl('/ws')}?token=${encodeURIComponent(token)}`;
      const socket = new WebSocket(url);
      this.ws = socket;

      socket.onopen = () => {
        if (this.ws !== socket) return;
        this.connecting = false;
        this.reconnectAttempts = 0;
        this.startPingLoop();

        // Automatically rejoin active room and replay media registrations after any reconnect!
        if (this.activeRoomJoin) {
          this.sendRaw({ type: 'room:join', ...this.activeRoomJoin });
          if (this.lastSfuPublish) {
            this.sendRaw(this.lastSfuPublish);
          }
          if (this.lastRtcPeerState) {
            this.sendRaw(this.lastRtcPeerState);
          }
        }

        // Flush any queued messages
        if (this.outboundQueue.length > 0) {
          const queued = this.outboundQueue.splice(0, 60);
          for (const msg of queued) {
            this.sendRaw(msg);
          }
        }

        this.emit('ws:connected', { connected: true });
      };

      socket.onmessage = (event) => {
        if (this.ws !== socket) return;
        let data: Record<string, unknown>;
        try {
          data = JSON.parse(String(event.data || '{}')) as Record<string, unknown>;
        } catch {
          return;
        }
        const type = typeof data.type === 'string' ? data.type : '';
        if (!type) return;

        if (typeof data.serverNow === 'number' && Number.isFinite(data.serverNow)) {
          this.serverTimeOffsetMs = data.serverNow - Date.now();
        } else if (
          data.link &&
          typeof (data.link as { serverNow?: unknown }).serverNow === 'number'
        ) {
          this.serverTimeOffsetMs =
            ((data.link as { serverNow: number }).serverNow) - Date.now();
        }

        if (type === 'ws:connected') {
          if (Array.isArray(data.links)) {
            this.globalLinks = data.links as WsGlobalLinkSummary[];
            for (const cb of Array.from(this.globalLinkSubscribers)) {
              try {
                cb(this.globalLinks);
              } catch {
                // Ignore
              }
            }
          }
          if (Array.isArray(data.closedPartyRoomIds)) {
            this.closedPartyRoomIds = new Set(
              data.closedPartyRoomIds.filter((id): id is string => typeof id === 'string')
            );
            const snapshot = new Set(this.closedPartyRoomIds);
            for (const cb of Array.from(this.closedPartySubscribers)) {
              try {
                cb(snapshot);
              } catch {
                // Ignore
              }
            }
          }
        }

        if (type === 'party:empty_closed' && typeof data.roomId === 'string') {
          this.closedPartyRoomIds.add(data.roomId);
          const snapshot = new Set(this.closedPartyRoomIds);
          for (const cb of Array.from(this.closedPartySubscribers)) {
            try {
              cb(snapshot);
            } catch {
              // Ignore
            }
          }
        }

        if (type === 'rooms:links_snapshot' && Array.isArray(data.links)) {
          this.globalLinks = data.links as WsGlobalLinkSummary[];
          for (const cb of Array.from(this.globalLinkSubscribers)) {
            try {
              cb(this.globalLinks);
            } catch {
              // Ignore
            }
          }
        }

        this.emit(type, data);
      };

      socket.onclose = () => {
        if (this.ws !== socket) return;
        this.ws = null;
        this.connecting = false;
        this.stopPingLoop();
        this.emit('ws:disconnected', { connected: false });
        if (auth.currentUser) {
          this.scheduleReconnect();
        }
      };

      socket.onerror = () => {
        // onclose always follows and handles reconnection cleanly
      };
    } catch {
      this.connecting = false;
      if (auth.currentUser) {
        this.scheduleReconnect();
      }
    }
  }

  public reconnectNow(): void {
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.reconnectAttempts = 0;
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // Ignore
      }
      this.ws = null;
    }
    this.connecting = false;
    void this.ensureConnected();
  }

  public disconnect(): void {
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.stopPingLoop();
    this.activeRoomJoin = null;
    this.lastSfuPublish = null;
    this.lastRtcPeerState = null;
    this.outboundQueue = [];
    if (this.ws) {
      try {
        this.ws.onopen = null;
        this.ws.onmessage = null;
        this.ws.onclose = null;
        this.ws.onerror = null;
        this.ws.close();
      } catch {
        // Ignore
      }
      this.ws = null;
    }
    this.connecting = false;
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer !== null) return;
    const delay = Math.min(8000, 1000 * Math.pow(1.6, this.reconnectAttempts));
    this.reconnectAttempts += 1;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      void this.ensureConnected();
    }, delay);
  }

  private startPingLoop(): void {
    this.stopPingLoop();
    this.pingTimer = window.setInterval(() => {
      if (this.isConnected()) {
        this.sendRaw({ type: 'ping' });
      }
    }, 20_000);
  }

  private stopPingLoop(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private sendRaw(payload: Record<string, unknown>): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    try {
      this.ws.send(JSON.stringify(payload));
    } catch {
      // Ignore write failures
    }
  }

  public send(payload: Record<string, unknown>): void {
    if (this.isConnected()) {
      this.sendRaw(payload);
      return;
    }
    if (this.outboundQueue.length < 60) {
      this.outboundQueue.push(payload);
    }
    void this.ensureConnected();
  }

  // ---------------- Room Lifecycle ----------------
  public joinRoom(params: JoinRoomParams): void {
    this.activeRoomJoin = params;
    this.lastSfuPublish = null;
    this.lastRtcPeerState = null;
    this.send({ type: 'room:join', ...params });
  }

  public leaveRoom(): void {
    this.activeRoomJoin = null;
    this.lastSfuPublish = null;
    this.lastRtcPeerState = null;
    if (this.isConnected()) {
      this.sendRaw({ type: 'room:leave' });
    }
  }

  // ---------------- Room Interactions ----------------
  public sendRoomChat(payload: {
    id: string;
    text: string;
    senderName: string;
    senderVip?: number;
    senderSuperVip?: number;
    senderLevel?: number;
    senderAvatar?: string;
    senderBlueTick?: boolean;
    senderIsAdmin?: boolean;
    senderIsOfficial?: boolean;
    senderIsModerator?: boolean;
    entryType?: string;
    edited?: boolean;
  }): void {
    this.send({ type: 'room:chat', ...payload });
  }

  public sendRoomHeart(): void {
    this.send({ type: 'room:heart' });
  }

  public sendRoomGift(payload: {
    replayKey: string;
    giftId: string;
    giftName: string;
    senderName: string;
    senderAvatar?: string;
    recipientUid: string;
    recipientUids?: string[];
    recipientName: string;
    coins: number;
    charmValue?: number;
    comboCount: number;
  }): void {
    this.send({ type: 'room:gift', ...payload });
  }

  public syncPartySeats(): void {
    this.send({ type: 'party:seats_sync' });
  }

  public sendPartyForceClose(roomId: string): void {
    this.send({ type: 'party:force_close', roomId });
  }

  // ---------------- Cloudflare SFU Track Registry ----------------
  public publishSfuTrack(payload: {
    displayName: string;
    sfuSessionId: string;
    audioTrackName: string;
    videoTrackName: string;
    isMuted: boolean;
  }): void {
    const msg = { type: 'sfu:publish', ...payload };
    this.lastSfuPublish = msg;
    this.send(msg);
  }

  public unpublishSfuTrack(): void {
    this.lastSfuPublish = null;
    this.send({ type: 'sfu:unpublish' });
  }

  // ---------------- Built-in WebRTC Signaling ----------------
  public sendRtcPeerState(payload: {
    displayName: string;
    sessionId: string;
    publishingAudio: boolean;
    publishingVideo: boolean;
    isMuted: boolean;
  }): void {
    const msg = { type: 'rtc:peer_state', ...payload };
    this.lastRtcPeerState = msg;
    this.send(msg);
  }

  public sendRtcSignal(payload: {
    toUid: string;
    fromSessionId: string;
    toSessionId: string;
    signalType: 'offer' | 'answer' | 'ice';
    payload: string;
  }): void {
    this.send({ type: 'rtc:signal', ...payload });
  }

  // ---------------- Solo Live Co-Host 1v1 & 5-Min PK ----------------
  public listEligibleCoHosts(): void {
    this.send({ type: 'cohost:list_eligible' });
  }

  public sendCoHostInvite(targetRoomId: string): void {
    this.send({ type: 'cohost:invite', targetRoomId });
  }

  public cancelCoHostInvite(inviteId: string): void {
    this.send({ type: 'cohost:cancel_invite', inviteId });
  }

  public respondCoHostInvite(inviteId: string, action: 'accept' | 'reject'): void {
    this.send({ type: 'cohost:respond', inviteId, action });
  }

  public endCoHost(): void {
    this.send({ type: 'cohost:end' });
  }

  public requestPk(): void {
    this.send({ type: 'pk:request' });
  }

  public respondPk(action: 'accept' | 'reject'): void {
    this.send({ type: 'pk:respond', action });
  }
}

export const realtimeSocket = new RealtimeSocketClient();
