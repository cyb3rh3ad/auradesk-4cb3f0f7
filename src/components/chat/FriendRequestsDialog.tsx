import { useState } from 'react';
import { Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useFriendRequests } from '@/hooks/useFriendRequests';
import { FriendRequestItem } from './FriendRequestItem';
import type { FriendRequest } from '@/lib/friendRequests';

export const FriendRequestsDialog = () => {
  const [open, setOpen] = useState(false);
  const { incoming, outgoing, loading, busyId, accept, remove } = useFriendRequests();

  const list = (requests: FriendRequest[], empty: string) =>
    loading ? (
      <p className="py-8 text-center text-sm text-muted-foreground">Loading…</p>
    ) : requests.length === 0 ? (
      <p className="py-8 text-center text-sm text-muted-foreground">{empty}</p>
    ) : (
      <div className="divide-y divide-border/50 rounded-lg border border-border/50">
        {requests.map(request => (
          <FriendRequestItem key={request.id} request={request} busy={busyId === request.id} onAccept={accept} onRemove={remove} />
        ))}
      </div>
    );

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={incoming.length > 0 ? `Friend requests, ${incoming.length} waiting` : 'Friend requests'}
          title="Friend requests"
          className="relative h-9 w-9 shrink-0 rounded-xl text-muted-foreground hover:text-foreground"
        >
          <Users className="h-4 w-4" />
          {incoming.length > 0 && (
            <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold leading-none text-destructive-foreground">
              {incoming.length > 9 ? '9+' : incoming.length}
            </span>
          )}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Friend requests</DialogTitle>
          <DialogDescription>Accept or decline requests you received, and cancel ones you sent.</DialogDescription>
        </DialogHeader>
        <Tabs defaultValue="received" className="min-w-0">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="received">Received{incoming.length > 0 ? ` (${incoming.length})` : ''}</TabsTrigger>
            <TabsTrigger value="sent">Sent{outgoing.length > 0 ? ` (${outgoing.length})` : ''}</TabsTrigger>
          </TabsList>
          <TabsContent value="received">{list(incoming, 'No friend requests waiting for you.')}</TabsContent>
          <TabsContent value="sent">{list(outgoing, 'You have no requests waiting for an answer.')}</TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
};
