/** What a call tile shows for a person: their profile picture and the name they use in the app. */
export interface CallPerson {
  name: string;
  avatarUrl: string | null;
}

export interface CallProfileRow {
  id: string;
  full_name: string | null;
  username: string | null;
  avatar_url: string | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Call identities are account ids; anything else (old clients, guests) has no profile to look up. */
export const profileIdsToLoad = (identities: string[], known: Record<string, unknown>) =>
  [...new Set(identities)].filter((id) => UUID.test(id) && !(id in known));

/** The profile wins over the name the call was joined with; a missing profile keeps that name. */
export const callPerson = (profile: CallProfileRow | undefined, joinedAs: string | undefined): CallPerson => ({
  name: profile?.full_name?.trim() || profile?.username?.trim() || joinedAs?.trim() || 'User',
  avatarUrl: profile?.avatar_url?.trim() || null,
});

export const callInitials = (name: string) =>
  name.split(/\s+/).filter(Boolean).map((part) => part[0]).join('').toUpperCase().slice(0, 2) || 'U';
