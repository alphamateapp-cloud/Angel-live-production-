import type { LiveRoom } from '../types/angel';

/**
 * Computes total gifting coins received across a Live or Party room
 * (checking contributors ledger, per-seat gift counters, and 1v1 PK scores).
 */
export function getRoomTotalGifts(room: LiveRoom): number {
  const contributorCoins = (room.contributors ?? []).reduce(
    (sum, c) => sum + Math.max(0, Number(c.totalCoins) || 0),
    0
  );
  const seatCoins = (room.seats ?? []).reduce(
    (sum, s) => sum + Math.max(0, Number(s.giftsReceived) || 0),
    0
  );
  const pkCoins =
    Math.max(0, Number(room.pkHostScore) || 0) +
    Math.max(0, Number(room.pkChallengerScore) || 0);

  return Math.max(contributorCoins, seatCoins, pkCoins);
}

/**
 * Effective viewership count (never lower than seated participants).
 */
export function getRoomEffectiveViewers(room: LiveRoom): number {
  const viewers = Math.max(0, Number(room.viewerCount) || 0);
  const seated = room.seats?.length ?? 0;
  return Math.max(viewers, seated);
}

/**
 * Combined Top Broad ranking score used across both Live (Solo + 1v1 PK)
 * and Party Rooms: rewards higher viewership (including seated members)
 * as well as higher gifting coins received in the room.
 */
export function getRoomRankScore(room: LiveRoom): number {
  const totalGifts = getRoomTotalGifts(room);
  const effectiveViewers = getRoomEffectiveViewers(room);
  const seatedCount = room.seats?.length ?? 0;

  return totalGifts + effectiveViewers * 150 + seatedCount * 50;
}

/**
 * Sorts rooms descending by combined Viewership + Gifting rank score.
 */
export function sortRoomsByTopCriteria(rooms: LiveRoom[]): LiveRoom[] {
  return [...rooms].sort((a, b) => {
    const scoreDiff = getRoomRankScore(b) - getRoomRankScore(a);
    if (scoreDiff !== 0) return scoreDiff;

    const giftDiff = getRoomTotalGifts(b) - getRoomTotalGifts(a);
    if (giftDiff !== 0) return giftDiff;

    return getRoomEffectiveViewers(b) - getRoomEffectiveViewers(a);
  });
}

/**
 * Maps the top 3 rooms in a sorted list to their rank (1, 2, or 3).
 */
export function buildTopThreeRankMap(sortedRooms: LiveRoom[]): Map<string, 1 | 2 | 3> {
  const map = new Map<string, 1 | 2 | 3>();
  sortedRooms.slice(0, 3).forEach((room, idx) => {
    map.set(room.id, (idx + 1) as 1 | 2 | 3);
  });
  return map;
}
