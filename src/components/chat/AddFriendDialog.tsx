import { useState } from 'react';
import { UserPlus, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useQueryClient } from '@tanstack/react-query';
import { addFriendState } from '@/lib/friendRequests';

export const AddFriendDialog = ({ compact = false }: { compact?: boolean }) => {
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [searchResults, setSearchResults] = useState<any[]>([]);

  const handleSearch = async () => {
    const searchTerm = email.trim();
    if (!searchTerm) return;
    
    // Require minimum 3 characters
    if (searchTerm.length < 3) {
      toast({
        title: 'Search too short',
        description: 'Please enter at least 3 characters to search.',
        variant: 'destructive',
      });
      return;
    }
    
    setLoading(true);

    // Use secure RPC function that only returns safe fields (no email exposure)
    const { data: profiles, error } = await supabase
      .rpc('search_profiles', { search_query: searchTerm });

    if (error) {
      console.error('Search error:', error);
      toast({
        title: 'Search failed',
        description: 'Could not search for users. Please try again.',
        variant: 'destructive',
      });
    }

    setSearchResults(profiles || []);
    setLoading(false);
  };

  const handleAddFriend = async (friendId: string) => {
    if (!user) return;
    setLoading(true);

    // Check if friendship already exists
    const { data: existing } = await supabase
      .from('friendships')
      .select('*')
      .or(`and(user_id.eq.${user.id},friend_id.eq.${friendId}),and(user_id.eq.${friendId},friend_id.eq.${user.id})`);

    const state = addFriendState(existing ?? [], user.id, friendId);
    if (state !== 'send') {
      toast(
        state === 'already-friends'
          ? { title: 'Already friends', description: 'You are already friends with this user.', variant: 'destructive' }
          : state === 'they-asked-you'
            ? { title: 'They already asked you', description: 'Open Friend requests or the bell to accept.' }
            : { title: 'Request pending', description: 'You already sent this user a friend request.', variant: 'destructive' },
      );
      setLoading(false);
      return;
    }

    // Create friend request
    const { error } = await supabase.from('friendships').insert([
      { user_id: user.id, friend_id: friendId, status: 'pending' },
    ]);

    if (error) {
      toast({
        title: 'Error',
        description: 'Failed to send friend request.',
        variant: 'destructive',
      });
    } else {
      toast({
        title: 'Friend request sent!',
        description: 'Your friend request has been sent.',
      });
      queryClient.invalidateQueries({ queryKey: ['friend-requests', user.id] });
      // The server writes the alert text itself; it only goes out for a real pending request.
      supabase.functions
        .invoke('send-push-notification', { body: { userId: friendId, kind: 'friend_request' } })
        .catch(() => {});
      setOpen(false);
      setEmail('');
      setSearchResults([]);
    }
    setLoading(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {compact ? (
          <Button
            variant="ghost"
            size="icon"
            aria-label="Add Friend"
            title="Add Friend"
            className="h-9 w-9 shrink-0 rounded-xl text-muted-foreground hover:text-foreground"
          >
            <UserPlus className="w-4 h-4" />
          </Button>
        ) : (
          <Button variant="outline" size="sm" className="gap-2 shrink-0">
            <UserPlus className="w-4 h-4" />
            Add Friend
          </Button>
        )}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add Friend</DialogTitle>
          <DialogDescription>
            Search for users by name or username to send a friend request.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="flex gap-2">
            <Input
              placeholder="Enter name or username (min 3 characters)..."
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
            />
            <Button onClick={handleSearch} disabled={loading}>
              <Search className="w-4 h-4" />
            </Button>
          </div>
          <div className="space-y-2">
            {searchResults.map((profile) => (
              <div
                key={profile.id}
                className="flex items-center justify-between p-3 rounded-lg border border-border/50 bg-card/50"
              >
                <div>
                  <p className="font-medium">@{profile.username || 'Unknown'}</p>
                  {profile.full_name && (
                    <p className="text-sm text-muted-foreground">{profile.full_name}</p>
                  )}
                </div>
                <Button
                  size="sm"
                  onClick={() => handleAddFriend(profile.id)}
                  disabled={loading}
                >
                  Add
                </Button>
              </div>
            ))}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
