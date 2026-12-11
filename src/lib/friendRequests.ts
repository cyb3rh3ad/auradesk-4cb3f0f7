export interface FriendRequest {
  id: string;
  direction: 'incoming' | 'outgoing';
  other_id: string;
  username: string | null;
  full_name: string | null;
  avatar_url: string | null;
  created_at: string;
}

export interface FriendshipRow {
  user_id: string;
  friend_id: string;
  status: string;
}

export function friendRequestName(request: Pick<FriendRequest, 'full_name' | 'username'>) {
  return request.full_name?.trim() || (request.username ? `@${request.username}` : 'Someone');
}

export function splitFriendRequests(requests: FriendRequest[]) {
  return {
    incoming: requests.filter(request => request.direction === 'incoming'),
    outgoing: requests.filter(request => request.direction === 'outgoing'),
  };
}

/** Incoming requests that were not in the previously seen list; these are announced. */
export function newIncomingRequests(seenIds: string[], requests: FriendRequest[]) {
  return requests.filter(request => request.direction === 'incoming' && !seenIds.includes(request.id));
}

export type AddFriendState = 'send' | 'already-friends' | 'they-asked-you' | 'you-asked-them';

/** What "Add" means for a person, given the rows that already link the two of you. */
export function addFriendState(rows: FriendshipRow[], me: string, other: string): AddFriendState {
  const between = rows.filter(row =>
    (row.user_id === me && row.friend_id === other) || (row.user_id === other && row.friend_id === me));
  if (between.some(row => row.status === 'accepted')) return 'already-friends';
  if (between.some(row => row.status === 'pending' && row.user_id === other)) return 'they-asked-you';
  if (between.some(row => row.status === 'pending' && row.user_id === me)) return 'you-asked-them';
  return 'send';
}
