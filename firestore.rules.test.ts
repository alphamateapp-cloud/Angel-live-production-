/**
 * Angel Live — Dirty Dozen Adversarial Security Test Specification
 * Verifies that all 12 adversarial payloads against firestore.rules are denied.
 */
export interface AdversarialPayloadCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  actorUid: string;
  emailVerified: boolean;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: AdversarialPayloadCase[] = [
  {
    id: 1,
    name: 'PII Leak Attempt on /users/{userId}',
    operation: 'get',
    path: '/users/user_victim',
    actorUid: 'user_attacker',
    emailVerified: true,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Identity Spoofing on Reel creation',
    operation: 'create',
    path: '/reels/reel_spoof',
    actorUid: 'user_attacker',
    emailVerified: true,
    payload: { id: 'reel_spoof', authorId: 'user_victim', visibility: 'public' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Shadow Field Injection on PublicProfile update',
    operation: 'update',
    path: '/public_profiles/user_attacker',
    actorUid: 'user_attacker',
    emailVerified: true,
    payload: { isSuperAdmin: true, displayName: 'Hacker' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'ID Poisoning on Room creation',
    operation: 'create',
    path: '/rooms/bad$id_with_invalid_chars',
    actorUid: 'user_attacker',
    emailVerified: true,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Kicked Member reading Group Chat messages',
    operation: 'list',
    path: '/chats/grp_vip/messages',
    actorUid: 'user_kicked',
    emailVerified: true,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Non-Sender editing another user chat message',
    operation: 'update',
    path: '/chats/grp_vip/messages/msg_1',
    actorUid: 'user_other',
    emailVerified: true,
    payload: { text: 'Forged edit', edited: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Timestamp Forgery on Reel create',
    operation: 'create',
    path: '/reels/reel_backdated',
    actorUid: 'user_attacker',
    emailVerified: true,
    payload: { createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Terminal State Mutation on Ended PK Room',
    operation: 'update',
    path: '/rooms/room_ended',
    actorUid: 'user_attacker',
    emailVerified: true,
    payload: { pkHostScore: 999999 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Array Bomb on PublicProfile badges',
    operation: 'update',
    path: '/public_profiles/user_attacker',
    actorUid: 'user_attacker',
    emailVerified: true,
    payload: { badges: Array.from({ length: 50 }, (_, i) => `b_${i}`) },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Non-Admin kicking member from Group Chat',
    operation: 'update',
    path: '/chats/grp_vip',
    actorUid: 'user_regular_member',
    emailVerified: true,
    payload: { participantIds: ['user_regular_member'], kickedIds: ['user_admin'] },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Unverified Email user attempting to create room',
    operation: 'create',
    path: '/rooms/room_unverified',
    actorUid: 'user_unverified',
    emailVerified: false,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Cross-Thread Chat List Scrape',
    operation: 'list',
    path: '/chats',
    actorUid: 'user_outsider',
    emailVerified: true,
    expected: 'PERMISSION_DENIED',
  },
];
