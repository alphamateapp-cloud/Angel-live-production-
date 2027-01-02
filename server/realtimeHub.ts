import type { IncomingMessage, Server as HttpServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';

export interface VerifiedWsUser {
  uid: string;
  email: string;
}

export type VerifyTokenFn = (token: string) => Promise<VerifiedWsUser | null>;

export interface RoomViewerPayload {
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

export interface SfuTrackPayload {
  uid: string;
  roomId: string;
  displayName: string;
  sfuSessionId: string;
  audioTrackName: string;
  videoTrackName: string;
  isMuted: boolean;
  updatedAt: number;
}

export interface RtcPeerPayload {
  uid: string;
  roomId: string;
  displayName: string;
  sessionId: string;
  publishingAudio: boolean;
  publishingVideo: boolean;
  isMuted: boolean;
  updatedAt: number;
}

interface ClientConn {
  ws: WebSocket;
  uid: string;
  email: string;
  roomId: string | null;
  profile: Omit<RoomViewerPayload, 'uid' | 'joinedAt'>;
  isAlive: boolean;
}

interface ServerRoomState {
  roomId: string;
  roomType: 'solo' | 'pk' | 'party';
  title: string;
  hostId: string;
  hostName: string;
  hostAvatar: string;
  hostLevel: number;
  coverUrl: string;
  viewers: Map<string, RoomViewerPayload>;
  sfuTracks: Map<string, SfuTrackPayload>;
  rtcPeers: Map<string, RtcPeerPayload>;
  linkId: string | null;
  heartsCount: number;
  updatedAt: number;
}

interface CoHostInvite {
  id: string;
  fromUid: string;
  fromName: string;
  fromAvatar: string;
  fromLevel: number;
  fromRoomId: string;
  toUid: string;
  toName: string;
  toAvatar: string;
  toRoomId: string;
  createdAt: number;
  expiresAt: number;
  timer: ReturnType<typeof setTimeout>;
}

interface PkPendingRequest {
  id: string;
  fromUid: string;
  fromName: string;
  toUid: string;
  createdAt: number;
  expiresAt: number;
  timer: ReturnType<typeof setTimeout>;
}

interface PkActiveBattle {
  id: string;
  startedAt: number;
  endsAt: number;
  hostAScore: number;
  hostBScore: number;
  timer: ReturnType<typeof setTimeout>;
}

interface PkResultSnapshot {
  winnerUid: string | null;
  winnerName: string;
  isDraw: boolean;
  hostAScore: number;
  hostBScore: number;
  endedAt: number;
}

interface CoHostLink {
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
  pkPending: PkPendingRequest | null;
  pkActive: PkActiveBattle | null;
  lastPkResult: PkResultSnapshot | null;
}

const COHOST_INVITE_TTL_MS = 30_000; // 30 seconds
const PK_REQUEST_TTL_MS = 30_000; // 30 seconds
const PK_BATTLE_DURATION_MS = 5 * 60 * 1000; // 5 minutes

function clampStr(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function clampNum(val: unknown, min: number, max: number, fallback = 0): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function safeSend(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState !== WebSocket.OPEN) return;
  try {
    ws.send(JSON.stringify(payload));
  } catch {
    // Ignore write failures on closing sockets
  }
}

export function attachRealtimeWebSocketServer(
  httpServer: HttpServer,
  verifyToken: VerifyTokenFn
): WebSocketServer {
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: 256 * 1024, // 256 KB max frame
  });

  const clientsByWs = new Map<WebSocket, ClientConn>();
  const socketsByUid = new Map<string, Set<WebSocket>>();
  const rooms = new Map<string, ServerRoomState>();
  const cohostInvites = new Map<string, CoHostInvite>();
  const cohostLinks = new Map<string, CoHostLink>();
  const hostDisconnectTimers = new Map<string, ReturnType<typeof setTimeout>>();
  const emptyPartyTimers = new Map<string, ReturnType<typeof setTimeout>>();
  const recentlyClosedPartyRooms = new Map<string, number>();
  const EMPTY_PARTY_AUTO_CLOSE_MS = 5_000;
  const CLOSED_PARTY_RETENTION_MS = 15 * 60 * 1000;

  const getRecentClosedPartyIds = (): string[] => {
    const cutoff = Date.now() - CLOSED_PARTY_RETENTION_MS;
    const ids: string[] = [];
    for (const [id, closedAt] of recentlyClosedPartyRooms.entries()) {
      if (closedAt < cutoff) {
        recentlyClosedPartyRooms.delete(id);
      } else {
        ids.push(id);
      }
    }
    return ids;
  };

  const cancelEmptyPartyTimer = (roomId: string) => {
    const existing = emptyPartyTimers.get(roomId);
    if (existing) {
      clearTimeout(existing);
      emptyPartyTimers.delete(roomId);
    }
  };

  const markPartyRoomClosed = (roomId: string) => {
    cancelEmptyPartyTimer(roomId);
    rooms.delete(roomId);
    const closedAt = Date.now();
    recentlyClosedPartyRooms.set(roomId, closedAt);
    broadcastToAll({
      type: 'party:empty_closed',
      roomId,
      closedAt,
    });
  };

  const addUserSocket = (uid: string, ws: WebSocket) => {
    let set = socketsByUid.get(uid);
    if (!set) {
      set = new Set();
      socketsByUid.set(uid, set);
    }
    set.add(ws);
  };

  const removeUserSocket = (uid: string, ws: WebSocket) => {
    const set = socketsByUid.get(uid);
    if (!set) return;
    set.delete(ws);
    if (set.size === 0) socketsByUid.delete(uid);
  };

  const sendToUid = (uid: string, payload: Record<string, unknown>, roomIdFilter?: string) => {
    const set = socketsByUid.get(uid);
    if (!set) return;
    for (const ws of set) {
      const conn = clientsByWs.get(ws);
      if (!conn) continue;
      if (roomIdFilter && conn.roomId !== roomIdFilter) continue;
      safeSend(ws, payload);
    }
  };

  const broadcastToRoom = (
    roomId: string,
    payload: Record<string, unknown>,
    excludeWs?: WebSocket
  ) => {
    for (const [ws, conn] of clientsByWs.entries()) {
      if (conn.roomId !== roomId) continue;
      if (excludeWs && ws === excludeWs) continue;
      safeSend(ws, payload);
    }
  };

  const broadcastToAll = (payload: Record<string, unknown>) => {
    for (const ws of clientsByWs.keys()) {
      safeSend(ws, payload);
    }
  };

  const serializeLinkForRoom = (link: CoHostLink) => ({
    linkId: link.linkId,
    roomAId: link.roomAId,
    hostAUid: link.hostAUid,
    hostAName: link.hostAName,
    hostAAvatar: link.hostAAvatar,
    hostALevel: link.hostALevel,
    roomBId: link.roomBId,
    hostBUid: link.hostBUid,
    hostBName: link.hostBName,
    hostBAvatar: link.hostBAvatar,
    hostBLevel: link.hostBLevel,
    createdAt: link.createdAt,
    pkPending: link.pkPending
      ? {
          id: link.pkPending.id,
          fromUid: link.pkPending.fromUid,
          fromName: link.pkPending.fromName,
          toUid: link.pkPending.toUid,
          createdAt: link.pkPending.createdAt,
          expiresAt: link.pkPending.expiresAt,
        }
      : null,
    pkActive: link.pkActive
      ? {
          id: link.pkActive.id,
          startedAt: link.pkActive.startedAt,
          endsAt: link.pkActive.endsAt,
          hostAScore: link.pkActive.hostAScore,
          hostBScore: link.pkActive.hostBScore,
        }
      : null,
    lastPkResult: link.lastPkResult,
    serverNow: Date.now(),
  });

  const buildGlobalLinksSummary = () =>
    Array.from(cohostLinks.values()).map((link) => ({
      linkId: link.linkId,
      roomAId: link.roomAId,
      hostAUid: link.hostAUid,
      hostAName: link.hostAName,
      hostAAvatar: link.hostAAvatar,
      roomBId: link.roomBId,
      hostBUid: link.hostBUid,
      hostBName: link.hostBName,
      hostBAvatar: link.hostBAvatar,
      pkActive: Boolean(link.pkActive),
      hostAScore: link.pkActive?.hostAScore || 0,
      hostBScore: link.pkActive?.hostBScore || 0,
    }));

  const broadcastGlobalLinks = () => {
    broadcastToAll({
      type: 'rooms:links_snapshot',
      links: buildGlobalLinksSummary(),
    });
  };

  const broadcastLinkState = (link: CoHostLink) => {
    const serialized = serializeLinkForRoom(link);
    broadcastToRoom(link.roomAId, { type: 'cohost:state', link: serialized });
    broadcastToRoom(link.roomBId, { type: 'cohost:state', link: serialized });
  };

  const getPartnerRoom = (room: ServerRoomState): ServerRoomState | null => {
    if (!room.linkId) return null;
    const link = cohostLinks.get(room.linkId);
    if (!link) return null;
    const partnerRoomId = link.roomAId === room.roomId ? link.roomBId : link.roomAId;
    return rooms.get(partnerRoomId) || null;
  };

  const getEffectiveSfuTracks = (roomId: string): SfuTrackPayload[] => {
    const room = rooms.get(roomId);
    if (!room) return [];
    const map = new Map<string, SfuTrackPayload>();
    for (const track of room.sfuTracks.values()) {
      map.set(track.uid, track);
    }
    const partner = getPartnerRoom(room);
    if (partner) {
      const partnerHostTrack = partner.sfuTracks.get(partner.hostId);
      if (partnerHostTrack) {
        map.set(partnerHostTrack.uid, partnerHostTrack);
      }
    }
    return Array.from(map.values());
  };

  const broadcastSfuTracksForRoom = (roomId: string) => {
    const tracks = getEffectiveSfuTracks(roomId);
    broadcastToRoom(roomId, {
      type: 'sfu:tracks_snapshot',
      roomId,
      tracks,
    });
  };

  const getEffectiveRtcPeersForUser = (roomId: string, uid: string): RtcPeerPayload[] => {
    const room = rooms.get(roomId);
    if (!room) return [];
    const map = new Map<string, RtcPeerPayload>();
    for (const peer of room.rtcPeers.values()) {
      map.set(peer.uid, peer);
    }
    const partner = getPartnerRoom(room);
    if (partner) {
      if (uid === room.hostId) {
        // Host connects to partner host AND all peers (viewers) in partner room so both audiences see/hear both hosts
        for (const peer of partner.rtcPeers.values()) {
          map.set(peer.uid, peer);
        }
      } else {
        // Viewers in Room A only need Host A (already in room) + Host B from partner room
        const partnerHostPeer = partner.rtcPeers.get(partner.hostId);
        if (partnerHostPeer) {
          map.set(partnerHostPeer.uid, partnerHostPeer);
        }
      }
    }
    return Array.from(map.values());
  };

  const broadcastRtcPeersForRoom = (roomId: string) => {
    for (const [ws, conn] of clientsByWs.entries()) {
      if (conn.roomId !== roomId) continue;
      safeSend(ws, {
        type: 'rtc:peers_snapshot',
        roomId,
        peers: getEffectiveRtcPeersForUser(roomId, conn.uid),
      });
    }
  };

  const broadcastRoomPresence = (roomId: string) => {
    const room = rooms.get(roomId);
    if (!room) return;
    const viewers = Array.from(room.viewers.values());
    broadcastToRoom(roomId, {
      type: 'room:presence',
      roomId,
      viewerCount: viewers.length,
      viewers,
    });
  };

  const isHostOnlineInRoom = (room: ServerRoomState): boolean => {
    for (const conn of clientsByWs.values()) {
      if (conn.roomId === room.roomId && conn.uid === room.hostId) {
        return true;
      }
    }
    return false;
  };

  const getEligibleSoloHosts = (requesterUid: string) => {
    const result: Array<{
      uid: string;
      roomId: string;
      displayName: string;
      avatarUrl: string;
      level: number;
      title: string;
      viewerCount: number;
    }> = [];
    for (const room of rooms.values()) {
      if (room.roomType !== 'solo') continue;
      if (room.linkId !== null) continue;
      if (room.hostId === requesterUid) continue;
      if (!isHostOnlineInRoom(room)) continue;
      // Exclude hosts who already have a pending incoming or outgoing invite? No, show them or let invite check handle conflicts
      result.push({
        uid: room.hostId,
        roomId: room.roomId,
        displayName: room.hostName,
        avatarUrl: room.hostAvatar,
        level: room.hostLevel,
        title: room.title,
        viewerCount: Math.max(1, room.viewers.size),
      });
    }
    return result;
  };

  const cancelInvitesForUid = (uid: string, reason: 'cancelled' | 'busy' = 'cancelled') => {
    for (const [inviteId, invite] of Array.from(cohostInvites.entries())) {
      if (invite.fromUid === uid || invite.toUid === uid) {
        clearTimeout(invite.timer);
        cohostInvites.delete(inviteId);
        const eventType = reason === 'busy' ? 'cohost:invite_cancelled' : 'cohost:invite_cancelled';
        sendToUid(invite.fromUid, { type: eventType, inviteId, reason });
        sendToUid(invite.toUid, { type: eventType, inviteId, reason });
      }
    }
  };

  const finishPkBattle = (linkId: string) => {
    const link = cohostLinks.get(linkId);
    if (!link || !link.pkActive) return;
    clearTimeout(link.pkActive.timer);
    const { hostAScore, hostBScore } = link.pkActive;
    const isDraw = hostAScore === hostBScore;
    const winnerUid = isDraw ? null : hostAScore > hostBScore ? link.hostAUid : link.hostBUid;
    const winnerName = isDraw
      ? 'Draw'
      : hostAScore > hostBScore
      ? link.hostAName
      : link.hostBName;

    link.lastPkResult = {
      winnerUid,
      winnerName,
      isDraw,
      hostAScore,
      hostBScore,
      endedAt: Date.now(),
    };
    link.pkActive = null;

    broadcastLinkState(link);
    broadcastToRoom(link.roomAId, { type: 'pk:ended', linkId, result: link.lastPkResult });
    broadcastToRoom(link.roomBId, { type: 'pk:ended', linkId, result: link.lastPkResult });
    broadcastGlobalLinks();
  };

  const endCoHostLink = (linkId: string, endedByName = 'Host') => {
    const link = cohostLinks.get(linkId);
    if (!link) return;
    if (link.pkPending) {
      clearTimeout(link.pkPending.timer);
      link.pkPending = null;
    }
    if (link.pkActive) {
      clearTimeout(link.pkActive.timer);
      link.pkActive = null;
    }
    cohostLinks.delete(linkId);

    const roomA = rooms.get(link.roomAId);
    const roomB = rooms.get(link.roomBId);
    if (roomA && roomA.linkId === linkId) roomA.linkId = null;
    if (roomB && roomB.linkId === linkId) roomB.linkId = null;

    broadcastToRoom(link.roomAId, {
      type: 'cohost:ended',
      linkId,
      endedByName,
    });
    broadcastToRoom(link.roomBId, {
      type: 'cohost:ended',
      linkId,
      endedByName,
    });

    // Re-sync media peers/tracks so each room cleanly drops the remote host stream
    broadcastSfuTracksForRoom(link.roomAId);
    broadcastSfuTracksForRoom(link.roomBId);
    broadcastRtcPeersForRoom(link.roomAId);
    broadcastRtcPeersForRoom(link.roomBId);
    broadcastGlobalLinks();
  };

  const leaveCurrentRoom = (conn: ClientConn, immediateDisconnect = false) => {
    const prevRoomId = conn.roomId;
    if (!prevRoomId) return;
    conn.roomId = null;

    const room = rooms.get(prevRoomId);
    if (!room) return;

    // Check if the same UID still has another active socket in this room
    let stillInRoom = false;
    for (const other of clientsByWs.values()) {
      if (other !== conn && other.uid === conn.uid && other.roomId === prevRoomId) {
        stillInRoom = true;
        break;
      }
    }

    if (!stillInRoom) {
      room.viewers.delete(conn.uid);
      const removedSfu = room.sfuTracks.delete(conn.uid);
      const removedRtc = room.rtcPeers.delete(conn.uid);

      broadcastRoomPresence(prevRoomId);
      const partner = getPartnerRoom(room);

      if (removedSfu) {
        broadcastSfuTracksForRoom(prevRoomId);
        if (partner) broadcastSfuTracksForRoom(partner.roomId);
      }
      if (removedRtc) {
        broadcastRtcPeersForRoom(prevRoomId);
        if (partner) broadcastRtcPeersForRoom(partner.roomId);
      }

      if (conn.uid === room.hostId) {
        cancelInvitesForUid(conn.uid, 'cancelled');
        const linkId = room.linkId;
        if (linkId) {
          if (immediateDisconnect) {
            endCoHostLink(linkId, room.hostName);
          } else {
            // Brief 8s reconnect grace window on flaky mobile networks
            const timerKey = `${prevRoomId}:${conn.uid}`;
            const existingTimer = hostDisconnectTimers.get(timerKey);
            if (existingTimer) clearTimeout(existingTimer);
            const timer = setTimeout(() => {
              hostDisconnectTimers.delete(timerKey);
              const r = rooms.get(prevRoomId);
              if (r && r.linkId === linkId && !isHostOnlineInRoom(r)) {
                endCoHostLink(linkId, r.hostName);
              }
            }, 8000);
            hostDisconnectTimers.set(timerKey, timer);
          }
        }
      }

      // Party room lifecycle: stays alive while ANY occupant remains; auto-closes within 5s once completely empty
      if (room.viewers.size === 0 && !room.linkId) {
        if (room.roomType === 'party') {
          cancelEmptyPartyTimer(prevRoomId);
          const timer = setTimeout(() => {
            emptyPartyTimers.delete(prevRoomId);
            const current = rooms.get(prevRoomId);
            if (!current || current.viewers.size === 0) {
              markPartyRoomClosed(prevRoomId);
            }
          }, EMPTY_PARTY_AUTO_CLOSE_MS);
          emptyPartyTimers.set(prevRoomId, timer);
        } else {
          rooms.delete(prevRoomId);
        }
      }
    }
  };

  // HTTP Upgrade handler for `/ws`
  httpServer.on('upgrade', (req: IncomingMessage, socket, head) => {
    try {
      const host = req.headers.host || 'localhost';
      const parsed = new URL(req.url || '/', `http://${host}`);
      if (parsed.pathname !== '/ws') {
        socket.destroy();
        return;
      }

      const token = (parsed.searchParams.get('token') || '').trim();
      if (!token) {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }

      void verifyToken(token)
        .then((verified) => {
          if (!verified) {
            socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
            socket.destroy();
            return;
          }

          wss.handleUpgrade(req, socket, head, (ws) => {
            wss.emit('connection', ws, req, verified);
          });
        })
        .catch(() => {
          socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
          socket.destroy();
        });
    } catch {
      socket.destroy();
    }
  });

  wss.on('connection', (ws: WebSocket, _req: IncomingMessage, verified: VerifiedWsUser) => {
    const conn: ClientConn = {
      ws,
      uid: verified.uid,
      email: verified.email,
      roomId: null,
      profile: {
        displayName: 'Angel User',
        username: '',
        avatarUrl: '',
        level: 1,
        vipLevel: 0,
        superVipLevel: 0,
        blueTick: false,
      },
      isAlive: true,
    };

    clientsByWs.set(ws, conn);
    addUserSocket(conn.uid, ws);

    safeSend(ws, {
      type: 'ws:connected',
      uid: conn.uid,
      serverNow: Date.now(),
      links: buildGlobalLinksSummary(),
      closedPartyRoomIds: getRecentClosedPartyIds(),
    });

    ws.on('pong', () => {
      conn.isAlive = true;
    });

    ws.on('message', (rawData) => {
      conn.isAlive = true;
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(rawData)) as Record<string, unknown>;
      } catch {
        return;
      }
      if (!msg || typeof msg.type !== 'string') return;

      switch (msg.type) {
        case 'ping': {
          safeSend(ws, { type: 'pong', ts: Date.now() });
          return;
        }

        case 'room:join': {
          const roomId = clampStr(msg.roomId, 128);
          if (!roomId) return;

          if (conn.roomId && conn.roomId !== roomId) {
            leaveCurrentRoom(conn, true);
          }

          const roomTypeRaw = msg.roomType;
          const roomType: 'solo' | 'pk' | 'party' =
            roomTypeRaw === 'party' ? 'party' : roomTypeRaw === 'pk' ? 'pk' : 'solo';

          const hostId = clampStr(msg.hostId, 128);
          const hostName = clampStr(msg.hostName, 60) || 'Host';
          const hostAvatar = clampStr(msg.hostAvatar, 500);
          const hostLevel = clampNum(msg.hostLevel, 0, 50, 1);
          const title = clampStr(msg.title, 100) || 'Angel Live';
          const coverUrl = clampStr(msg.coverUrl, 500);

          const profile = (msg.profile && typeof msg.profile === 'object'
            ? msg.profile
            : {}) as Record<string, unknown>;

          conn.profile = {
            displayName: clampStr(profile.displayName, 60) || 'Angel User',
            username: clampStr(profile.username, 30),
            avatarUrl: clampStr(profile.avatarUrl, 500),
            level: clampNum(profile.level, 0, 50, 1),
            vipLevel: clampNum(profile.vipLevel, 0, 12, 0),
            superVipLevel: clampNum(profile.superVipLevel, 0, 6, 0),
            blueTick: Boolean(profile.blueTick),
          };

          if (roomType === 'party') {
            cancelEmptyPartyTimer(roomId);
            recentlyClosedPartyRooms.delete(roomId);
          }

          let room = rooms.get(roomId);
          if (!room) {
            room = {
              roomId,
              roomType,
              title,
              hostId: hostId || conn.uid,
              hostName,
              hostAvatar,
              hostLevel,
              coverUrl,
              viewers: new Map(),
              sfuTracks: new Map(),
              rtcPeers: new Map(),
              linkId: null,
              heartsCount: 0,
              updatedAt: Date.now(),
            };
            rooms.set(roomId, room);
          } else {
            // Keep host metadata fresh if host reconnects
            if (conn.uid === room.hostId) {
              room.title = title || room.title;
              room.hostName = hostName || room.hostName;
              if (hostAvatar) room.hostAvatar = hostAvatar;
              room.hostLevel = hostLevel;
              room.updatedAt = Date.now();
              const timerKey = `${roomId}:${conn.uid}`;
              const pendingDisconnect = hostDisconnectTimers.get(timerKey);
              if (pendingDisconnect) {
                clearTimeout(pendingDisconnect);
                hostDisconnectTimers.delete(timerKey);
              }
            }
          }

          conn.roomId = roomId;
          room.viewers.set(conn.uid, {
            uid: conn.uid,
            ...conn.profile,
            joinedAt: Date.now(),
          });

          broadcastRoomPresence(roomId);

          // Sync current room hearts count to joiner immediately
          safeSend(ws, {
            type: 'room:hearts_snapshot',
            roomId,
            heartsCount: room.heartsCount,
          });

          // Send immediate SFU tracks + RTC peers + active Co-Host / PK state to the joiner
          safeSend(ws, {
            type: 'sfu:tracks_snapshot',
            roomId,
            tracks: getEffectiveSfuTracks(roomId),
          });
          safeSend(ws, {
            type: 'rtc:peers_snapshot',
            roomId,
            peers: getEffectiveRtcPeersForUser(roomId, conn.uid),
          });

          if (room.linkId) {
            const activeLink = cohostLinks.get(room.linkId);
            if (activeLink) {
              safeSend(ws, {
                type: 'cohost:state',
                link: serializeLinkForRoom(activeLink),
              });
            }
          }

          // Re-deliver any pending Co-Host invite targeting this host
          for (const inv of cohostInvites.values()) {
            if (inv.toUid === conn.uid && inv.toRoomId === roomId && inv.expiresAt > Date.now()) {
              safeSend(ws, {
                type: 'cohost:invite_received',
                invite: {
                  id: inv.id,
                  fromUid: inv.fromUid,
                  fromName: inv.fromName,
                  fromAvatar: inv.fromAvatar,
                  fromLevel: inv.fromLevel,
                  fromRoomId: inv.fromRoomId,
                  toUid: inv.toUid,
                  toRoomId: inv.toRoomId,
                  createdAt: inv.createdAt,
                  expiresAt: inv.expiresAt,
                  serverNow: Date.now(),
                },
              });
            }
          }
          return;
        }

        case 'room:leave': {
          leaveCurrentRoom(conn, true);
          return;
        }

        case 'room:chat': {
          if (!conn.roomId) return;
          const id = clampStr(msg.id, 128) || `wsmsg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
          const text = clampStr(msg.text, 300);
          if (!text) return;
          broadcastToRoom(conn.roomId, {
            type: 'room:chat',
            roomId: conn.roomId,
            message: {
              id,
              roomId: conn.roomId,
              senderId: conn.uid,
              senderName: clampStr(msg.senderName, 60) || conn.profile.displayName,
              senderVip: clampNum(msg.senderVip, 0, 12, conn.profile.vipLevel),
              senderSuperVip: clampNum(msg.senderSuperVip, 0, 6, conn.profile.superVipLevel),
              senderLevel: clampNum(msg.senderLevel, 0, 50, conn.profile.level),
              senderAvatar: clampStr(msg.senderAvatar, 500) || conn.profile.avatarUrl,
              senderBlueTick: Boolean(msg.senderBlueTick ?? conn.profile.blueTick),
              senderIsAdmin: Boolean(msg.senderIsAdmin),
              senderIsOfficial: Boolean(msg.senderIsOfficial),
              senderIsModerator: Boolean(msg.senderIsModerator),
              entryType: clampStr(msg.entryType, 16),
              edited: Boolean(msg.edited),
              text,
              giftId: '',
              giftName: '',
            },
          });
          return;
        }

        case 'room:heart': {
          if (!conn.roomId) return;
          const room = rooms.get(conn.roomId);
          if (room) {
            room.heartsCount = Math.min(100_000_000, room.heartsCount + 1);
          }
          broadcastToRoom(conn.roomId, {
            type: 'room:heart',
            roomId: conn.roomId,
            senderUid: conn.uid,
            senderName: conn.profile.displayName,
            heartsCount: room ? room.heartsCount : undefined,
          });
          return;
        }

        case 'party:force_close': {
          const targetRoomId = clampStr(msg.roomId, 128) || conn.roomId || '';
          if (!targetRoomId) return;
          const targetRoom = rooms.get(targetRoomId);
          if (!targetRoom || targetRoom.hostId === conn.uid) {
            markPartyRoomClosed(targetRoomId);
          }
          return;
        }

        case 'room:gift': {
          if (!conn.roomId) return;
          const room = rooms.get(conn.roomId);
          if (!room) return;

          const giftId = clampStr(msg.giftId, 64);
          const giftName = clampStr(msg.giftName, 64) || 'Stage Gift';
          const replayKey = clampStr(msg.replayKey, 128) || `wsgift_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
          const comboCount = clampNum(msg.comboCount, 1, 1000, 1);
          const coins = clampNum(msg.coins, 0, 100_000_000, 0);
          const charmValue = clampNum(msg.charmValue, 0, 100_000_000, coins);
          const recipientUid = clampStr(msg.recipientUid, 128) || room.hostId;
          const recipientUids = Array.isArray(msg.recipientUids)
            ? msg.recipientUids
                .slice(0, 20)
                .map((u: unknown) => clampStr(u, 128))
                .filter(Boolean)
            : [recipientUid];
          const recipientName = clampStr(msg.recipientName, 60) || room.hostName;

          // STRICT GIFT ISOLATION: Broadcast gift visual ONLY to this room (NEVER to partner Co-Host room!)
          broadcastToRoom(conn.roomId, {
            type: 'room:gift',
            roomId: conn.roomId,
            gift: {
              replayKey,
              giftId,
              giftName,
              senderUid: conn.uid,
              senderName: clampStr(msg.senderName, 60) || conn.profile.displayName,
              senderAvatar: clampStr(msg.senderAvatar, 500) || conn.profile.avatarUrl,
              recipientUid,
              recipientUids,
              recipientName,
              coins,
              charmValue,
              comboCount,
            },
          });

          // If this room is currently in an active 5-minute PK Battle, credit THIS room's host score
          // and sync the updated PK score bar to BOTH linked rooms immediately!
          if (room.linkId) {
            const link = cohostLinks.get(room.linkId);
            if (link && link.pkActive && link.pkActive.endsAt > Date.now()) {
              const pointsToAdd = Math.max(1, Math.round(charmValue || coins || 1));
              if (room.roomId === link.roomAId) {
                link.pkActive.hostAScore += pointsToAdd;
              } else if (room.roomId === link.roomBId) {
                link.pkActive.hostBScore += pointsToAdd;
              }
              broadcastLinkState(link);
              broadcastGlobalLinks();
            }
          }
          return;
        }

        case 'party:seats_sync': {
          if (!conn.roomId) return;
          broadcastToRoom(
            conn.roomId,
            {
              type: 'party:seats_sync',
              roomId: conn.roomId,
              updatedBy: conn.uid,
              ts: Date.now(),
            },
            ws
          );
          return;
        }

        // ---------------- Cloudflare SFU Real-Time Track Registry ----------------
        case 'sfu:publish': {
          if (!conn.roomId) return;
          const room = rooms.get(conn.roomId);
          if (!room) return;
          const sfuSessionId = clampStr(msg.sfuSessionId, 128);
          if (!sfuSessionId) return;
          const track: SfuTrackPayload = {
            uid: conn.uid,
            roomId: conn.roomId,
            displayName: clampStr(msg.displayName, 60) || conn.profile.displayName,
            sfuSessionId,
            audioTrackName: clampStr(msg.audioTrackName, 128),
            videoTrackName: clampStr(msg.videoTrackName, 128),
            isMuted: Boolean(msg.isMuted),
            updatedAt: Date.now(),
          };
          room.sfuTracks.set(conn.uid, track);
          broadcastSfuTracksForRoom(room.roomId);
          const partner = getPartnerRoom(room);
          if (partner && conn.uid === room.hostId) {
            broadcastSfuTracksForRoom(partner.roomId);
          }
          return;
        }

        case 'sfu:unpublish': {
          if (!conn.roomId) return;
          const room = rooms.get(conn.roomId);
          if (!room) return;
          if (room.sfuTracks.delete(conn.uid)) {
            broadcastSfuTracksForRoom(room.roomId);
            const partner = getPartnerRoom(room);
            if (partner && conn.uid === room.hostId) {
              broadcastSfuTracksForRoom(partner.roomId);
            }
          }
          return;
        }

        // ---------------- Built-in WebRTC Sub-Second WS Signaling ----------------
        case 'rtc:peer_state': {
          if (!conn.roomId) return;
          const room = rooms.get(conn.roomId);
          if (!room) return;
          const sessionId = clampStr(msg.sessionId, 64);
          if (!sessionId) return;
          room.rtcPeers.set(conn.uid, {
            uid: conn.uid,
            roomId: conn.roomId,
            displayName: clampStr(msg.displayName, 60) || conn.profile.displayName,
            sessionId,
            publishingAudio: Boolean(msg.publishingAudio),
            publishingVideo: Boolean(msg.publishingVideo),
            isMuted: Boolean(msg.isMuted),
            updatedAt: Date.now(),
          });
          broadcastRtcPeersForRoom(room.roomId);
          const partner = getPartnerRoom(room);
          if (partner) {
            broadcastRtcPeersForRoom(partner.roomId);
          }
          return;
        }

        case 'rtc:signal': {
          if (!conn.roomId) return;
          const room = rooms.get(conn.roomId);
          if (!room) return;
          const toUid = clampStr(msg.toUid, 128);
          const signalType = msg.signalType;
          if (
            !toUid ||
            toUid === conn.uid ||
            (signalType !== 'offer' && signalType !== 'answer' && signalType !== 'ice')
          ) {
            return;
          }
          const payload = clampStr(msg.payload, 32000);
          if (!payload) return;

          const partner = getPartnerRoom(room);
          const allowedRoomIds = new Set<string>([room.roomId]);
          if (partner) allowedRoomIds.add(partner.roomId);

          const targetSockets = socketsByUid.get(toUid);
          if (!targetSockets) return;
          for (const targetWs of targetSockets) {
            const targetConn = clientsByWs.get(targetWs);
            if (!targetConn || !targetConn.roomId || !allowedRoomIds.has(targetConn.roomId)) {
              continue;
            }
            safeSend(targetWs, {
              type: 'rtc:signal',
              roomId: targetConn.roomId,
              fromUid: conn.uid,
              toUid,
              fromSessionId: clampStr(msg.fromSessionId, 64),
              toSessionId: clampStr(msg.toSessionId, 64),
              signalType,
              payload,
            });
          }
          return;
        }

        // ---------------- Solo Live Co-Host 1v1 Invite System ----------------
        case 'cohost:list_eligible': {
          safeSend(ws, {
            type: 'cohost:eligible_list',
            hosts: getEligibleSoloHosts(conn.uid),
          });
          return;
        }

        case 'cohost:invite': {
          if (!conn.roomId) return;
          const fromRoom = rooms.get(conn.roomId);
          if (!fromRoom || fromRoom.hostId !== conn.uid) {
            safeSend(ws, { type: 'cohost:error', error: 'Only the active Solo Host can send Co-Host invites.' });
            return;
          }
          if (fromRoom.roomType !== 'solo' || fromRoom.linkId) {
            safeSend(ws, { type: 'cohost:error', error: 'You must be in a Solo Live broadcast to invite a Co-Host.' });
            return;
          }

          const targetRoomId = clampStr(msg.targetRoomId, 128);
          const targetRoom = rooms.get(targetRoomId);
          if (!targetRoom || targetRoom.roomType !== 'solo' || targetRoom.linkId || !isHostOnlineInRoom(targetRoom)) {
            safeSend(ws, { type: 'cohost:error', error: 'That host is no longer available in Solo Live.' });
            return;
          }
          if (targetRoom.hostId === conn.uid) return;

          // Check if target already has an active pending invite
          for (const inv of cohostInvites.values()) {
            if (inv.toUid === targetRoom.hostId && inv.expiresAt > Date.now()) {
              safeSend(ws, { type: 'cohost:error', error: `${targetRoom.hostName} already has a pending invite.` });
              return;
            }
          }

          // Cancel any previous outgoing invite from this host
          cancelInvitesForUid(conn.uid, 'cancelled');

          const now = Date.now();
          const inviteId = `ch_${now}_${Math.random().toString(36).slice(2, 7)}`;
          const expiresAt = now + COHOST_INVITE_TTL_MS;

          const timer = setTimeout(() => {
            const current = cohostInvites.get(inviteId);
            if (!current) return;
            cohostInvites.delete(inviteId);
            sendToUid(current.fromUid, {
              type: 'cohost:invite_expired',
              inviteId,
              toUid: current.toUid,
              toName: current.toName,
            });
            sendToUid(current.toUid, {
              type: 'cohost:invite_expired',
              inviteId,
              fromUid: current.fromUid,
              fromName: current.fromName,
            });
          }, COHOST_INVITE_TTL_MS);

          const invite: CoHostInvite = {
            id: inviteId,
            fromUid: conn.uid,
            fromName: fromRoom.hostName,
            fromAvatar: fromRoom.hostAvatar,
            fromLevel: fromRoom.hostLevel,
            fromRoomId: fromRoom.roomId,
            toUid: targetRoom.hostId,
            toName: targetRoom.hostName,
            toAvatar: targetRoom.hostAvatar,
            toRoomId: targetRoom.roomId,
            createdAt: now,
            expiresAt,
            timer,
          };
          cohostInvites.set(inviteId, invite);

          const payloadInvite = {
            id: invite.id,
            fromUid: invite.fromUid,
            fromName: invite.fromName,
            fromAvatar: invite.fromAvatar,
            fromLevel: invite.fromLevel,
            fromRoomId: invite.fromRoomId,
            toUid: invite.toUid,
            toName: invite.toName,
            toAvatar: invite.toAvatar,
            toRoomId: invite.toRoomId,
            createdAt: invite.createdAt,
            expiresAt: invite.expiresAt,
            serverNow: now,
          };

          sendToUid(invite.fromUid, { type: 'cohost:invite_sent', invite: payloadInvite });
          sendToUid(invite.toUid, { type: 'cohost:invite_received', invite: payloadInvite });
          return;
        }

        case 'cohost:cancel_invite': {
          const inviteId = clampStr(msg.inviteId, 128);
          const invite = cohostInvites.get(inviteId);
          if (!invite || invite.fromUid !== conn.uid) return;
          clearTimeout(invite.timer);
          cohostInvites.delete(inviteId);
          sendToUid(invite.fromUid, { type: 'cohost:invite_cancelled', inviteId });
          sendToUid(invite.toUid, { type: 'cohost:invite_cancelled', inviteId });
          return;
        }

        case 'cohost:respond': {
          const inviteId = clampStr(msg.inviteId, 128);
          const action = msg.action === 'accept' ? 'accept' : 'reject';
          const invite = cohostInvites.get(inviteId);
          if (!invite || invite.toUid !== conn.uid) return;

          clearTimeout(invite.timer);
          cohostInvites.delete(inviteId);

          if (action === 'reject') {
            sendToUid(invite.fromUid, {
              type: 'cohost:invite_rejected',
              inviteId,
              byUid: conn.uid,
              byName: invite.toName,
            });
            sendToUid(invite.toUid, {
              type: 'cohost:invite_rejected',
              inviteId,
              byUid: conn.uid,
              byName: invite.toName,
            });
            return;
          }

          // ACCEPT: verify both rooms are still solo & unlinked
          const roomA = rooms.get(invite.fromRoomId);
          const roomB = rooms.get(invite.toRoomId);
          if (
            !roomA ||
            !roomB ||
            roomA.roomType !== 'solo' ||
            roomB.roomType !== 'solo' ||
            roomA.linkId ||
            roomB.linkId
          ) {
            safeSend(ws, {
              type: 'cohost:error',
              error: 'The other host is no longer available for 1v1 Co-Host.',
            });
            return;
          }

          const linkId = `link_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
          const link: CoHostLink = {
            linkId,
            roomAId: roomA.roomId,
            hostAUid: roomA.hostId,
            hostAName: roomA.hostName,
            hostAAvatar: roomA.hostAvatar,
            hostALevel: roomA.hostLevel,
            roomBId: roomB.roomId,
            hostBUid: roomB.hostId,
            hostBName: roomB.hostName,
            hostBAvatar: roomB.hostAvatar,
            hostBLevel: roomB.hostLevel,
            createdAt: Date.now(),
            pkPending: null,
            pkActive: null,
            lastPkResult: null,
          };

          cohostLinks.set(linkId, link);
          roomA.linkId = linkId;
          roomB.linkId = linkId;

          // Broadcast 1v1 Co-Host session state to BOTH rooms (hosts + all viewers)
          broadcastLinkState(link);

          // Bridge BOTH Cloudflare SFU tracks and Built-in WebRTC peers across Room A & Room B!
          broadcastSfuTracksForRoom(roomA.roomId);
          broadcastSfuTracksForRoom(roomB.roomId);
          broadcastRtcPeersForRoom(roomA.roomId);
          broadcastRtcPeersForRoom(roomB.roomId);
          broadcastGlobalLinks();
          return;
        }

        case 'cohost:end': {
          if (!conn.roomId) return;
          const room = rooms.get(conn.roomId);
          if (!room || !room.linkId) return;
          if (room.hostId !== conn.uid) return;
          endCoHostLink(room.linkId, room.hostName);
          return;
        }

        // ---------------- 5-Minute PK Battle Inside 1v1 Co-Host ----------------
        case 'pk:request': {
          if (!conn.roomId) return;
          const room = rooms.get(conn.roomId);
          if (!room || !room.linkId || room.hostId !== conn.uid) return;
          const link = cohostLinks.get(room.linkId);
          if (!link) return;
          if (link.pkActive) {
            safeSend(ws, { type: 'cohost:error', error: 'A PK Battle is already running!' });
            return;
          }
          if (link.pkPending) {
            safeSend(ws, { type: 'cohost:error', error: 'A PK request is already pending.' });
            return;
          }

          const toUid = conn.uid === link.hostAUid ? link.hostBUid : link.hostAUid;
          const fromName = conn.uid === link.hostAUid ? link.hostAName : link.hostBName;
          const now = Date.now();
          const reqId = `pkreq_${now}_${Math.random().toString(36).slice(2, 6)}`;

          const timer = setTimeout(() => {
            const currentLink = cohostLinks.get(link.linkId);
            if (!currentLink || currentLink.pkPending?.id !== reqId) return;
            currentLink.pkPending = null;
            broadcastLinkState(currentLink);
            sendToUid(conn.uid, { type: 'pk:expired', requestId: reqId });
            sendToUid(toUid, { type: 'pk:expired', requestId: reqId });
          }, PK_REQUEST_TTL_MS);

          link.pkPending = {
            id: reqId,
            fromUid: conn.uid,
            fromName,
            toUid,
            createdAt: now,
            expiresAt: now + PK_REQUEST_TTL_MS,
            timer,
          };

          broadcastLinkState(link);
          sendToUid(toUid, {
            type: 'pk:request_received',
            linkId: link.linkId,
            request: {
              id: reqId,
              fromUid: conn.uid,
              fromName,
              toUid,
              createdAt: now,
              expiresAt: now + PK_REQUEST_TTL_MS,
              serverNow: now,
            },
          });
          return;
        }

        case 'pk:respond': {
          if (!conn.roomId) return;
          const room = rooms.get(conn.roomId);
          if (!room || !room.linkId || room.hostId !== conn.uid) return;
          const link = cohostLinks.get(room.linkId);
          if (!link || !link.pkPending || link.pkPending.toUid !== conn.uid) return;

          const pending = link.pkPending;
          clearTimeout(pending.timer);
          link.pkPending = null;

          const action = msg.action === 'accept' ? 'accept' : 'reject';
          if (action === 'reject') {
            broadcastLinkState(link);
            sendToUid(pending.fromUid, {
              type: 'pk:rejected',
              byName: room.hostName,
            });
            return;
          }

          // ACCEPT: Start authoritative 5-minute PK Battle!
          const now = Date.now();
          const endsAt = now + PK_BATTLE_DURATION_MS;
          const battleId = `pk_${now}_${Math.random().toString(36).slice(2, 6)}`;
          const timer = setTimeout(() => {
            finishPkBattle(link.linkId);
          }, PK_BATTLE_DURATION_MS);

          link.lastPkResult = null;
          link.pkActive = {
            id: battleId,
            startedAt: now,
            endsAt,
            hostAScore: 0,
            hostBScore: 0,
            timer,
          };

          broadcastLinkState(link);
          broadcastToRoom(link.roomAId, {
            type: 'pk:started',
            linkId: link.linkId,
            startedAt: now,
            endsAt,
          });
          broadcastToRoom(link.roomBId, {
            type: 'pk:started',
            linkId: link.linkId,
            startedAt: now,
            endsAt,
          });
          broadcastGlobalLinks();
          return;
        }

        default:
          return;
      }
    });

    ws.on('close', () => {
      leaveCurrentRoom(conn, false);
      clientsByWs.delete(ws);
      removeUserSocket(conn.uid, ws);
    });

    ws.on('error', () => {
      leaveCurrentRoom(conn, false);
      clientsByWs.delete(ws);
      removeUserSocket(conn.uid, ws);
    });
  });

  // Heartbeat sweep every 25 seconds to clean zombie mobile sockets cleanly
  const heartbeatInterval = setInterval(() => {
    for (const [ws, conn] of clientsByWs.entries()) {
      if (!conn.isAlive) {
        try {
          ws.terminate();
        } catch {
          // Ignore
        }
        continue;
      }
      conn.isAlive = false;
      try {
        ws.ping();
      } catch {
        // Ignore
      }
    }
  }, 25_000);
  heartbeatInterval.unref();

  wss.on('close', () => {
    clearInterval(heartbeatInterval);
  });

  return wss;
}
