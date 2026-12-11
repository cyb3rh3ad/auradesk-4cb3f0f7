import { useEffect, useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from '@/hooks/use-toast';
import { friendRequestName, newIncomingRequests, splitFriendRequests, type FriendRequest } from '@/lib/friendRequests';

const key = (userId?: string) => ['friend-requests', userId];

/** Pending friend requests for the signed-in person, with accept, decline and cancel. */
export const useFriendRequests = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: key(user?.id),
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('my_friend_requests');
      if (error) throw error;
      return (data ?? []) as FriendRequest[];
    },
  });

  const drop = (id: string) =>
    queryClient.setQueryData<FriendRequest[]>(key(user?.id), old => (old ?? []).filter(r => r.id !== id));
  const refresh = () => queryClient.invalidateQueries({ queryKey: key(user?.id) });

  const accept = useMutation({
    mutationFn: async (request: FriendRequest) => {
      const { error } = await supabase.rpc('accept_friend_request', { _request_id: request.id });
      if (error) throw error;
      return request;
    },
    onSuccess: request => {
      drop(request.id);
      toast({ title: 'Friend added', description: `You and ${friendRequestName(request)} are now friends.` });
    },
    onError: () => {
      toast({ title: 'Could not accept', description: 'This request is no longer available.', variant: 'destructive' });
    },
    onSettled: refresh,
  });

  // Declining a received request and cancelling a sent one both remove it.
  const remove = useMutation({
    mutationFn: async (request: FriendRequest) => {
      const { error } = await supabase.from('friendships').delete().eq('id', request.id).eq('status', 'pending');
      if (error) throw error;
      return request;
    },
    onSuccess: request => {
      drop(request.id);
      toast({ title: request.direction === 'incoming' ? 'Request declined' : 'Request cancelled' });
    },
    onError: () => {
      toast({ title: 'Something went wrong', description: 'Please try again.', variant: 'destructive' });
    },
    onSettled: refresh,
  });

  const { incoming, outgoing } = splitFriendRequests(query.data ?? []);
  const busyId = accept.isPending ? accept.variables?.id : remove.isPending ? remove.variables?.id : undefined;

  return {
    all: query.data,
    incoming,
    outgoing,
    loading: query.isLoading,
    busyId,
    accept: (request: FriendRequest) => accept.mutate(request),
    remove: (request: FriendRequest) => remove.mutate(request),
    refresh,
  };
};

/** Keeps the list live and announces a request the moment it arrives. Mount once (the bell). */
export const useFriendRequestsLive = (data: FriendRequest[] | undefined) => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const seen = useRef<string[] | null>(null);

  useEffect(() => { seen.current = null; }, [user?.id]);

  useEffect(() => {
    if (!data) return;
    if (seen.current) {
      for (const request of newIncomingRequests(seen.current, data)) {
        toast({ title: 'New friend request', description: `${friendRequestName(request)} wants to be your friend.` });
      }
    }
    seen.current = data.map(request => request.id);
  }, [data]);

  useEffect(() => {
    if (!user) return;
    const channel = supabase
      .channel(`friend-requests-${user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'friendships' }, () => {
        queryClient.invalidateQueries({ queryKey: key(user.id) });
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [user, queryClient]);
};
