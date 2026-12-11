import { useEffect, useRef, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { profileIdsToLoad, type CallProfileRow } from '@/lib/callPeople';

/** Profiles (picture and name) of the people in a call, loaded once per person as they join. */
export function useCallPeople(identities: string[]) {
  const [profiles, setProfiles] = useState<Record<string, CallProfileRow | undefined>>({});
  const requested = useRef<Record<string, true>>({});
  const key = [...identities].sort().join(',');

  useEffect(() => {
    const ids = profileIdsToLoad(key ? key.split(',') : [], requested.current);
    if (!ids.length) return;
    ids.forEach((id) => { requested.current[id] = true; });

    let cancelled = false;
    supabase
      .from('profiles')
      .select('id, full_name, username, avatar_url')
      .in('id', ids)
      .then(({ data, error }) => {
        if (error) {
          // Let a later join try again.
          ids.forEach((id) => { delete requested.current[id]; });
          return;
        }
        if (cancelled || !data?.length) return;
        setProfiles((prev) => ({ ...prev, ...Object.fromEntries(data.map((p) => [p.id, p])) }));
      });
    return () => { cancelled = true; };
  }, [key]);

  return profiles;
}
