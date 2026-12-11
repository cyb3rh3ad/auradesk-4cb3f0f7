import { Check, X } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { friendRequestName, type FriendRequest } from '@/lib/friendRequests';

interface Props {
  request: FriendRequest;
  busy: boolean;
  onAccept: (request: FriendRequest) => void;
  onRemove: (request: FriendRequest) => void;
}

/** One pending request with its actions; used in the bell and in the friend requests window. */
export const FriendRequestItem = ({ request, busy, onAccept, onRemove }: Props) => {
  const name = friendRequestName(request);
  const incoming = request.direction === 'incoming';
  return (
    <div className="flex items-center gap-3 p-3" data-testid="friend-request">
      <Avatar className="h-9 w-9 shrink-0">
        <AvatarImage src={request.avatar_url || undefined} alt="" />
        <AvatarFallback>{name.replace('@', '').charAt(0).toUpperCase()}</AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-foreground">{name}</p>
        <p className="truncate text-xs text-muted-foreground">
          {incoming ? 'Wants to be your friend' : 'Waiting for an answer'} · {formatDistanceToNow(new Date(request.created_at), { addSuffix: true })}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {incoming ? (
          <>
            <Button size="icon" className="h-8 w-8" disabled={busy} onClick={() => onAccept(request)} aria-label={`Accept ${name}`} title="Accept">
              <Check className="h-4 w-4" />
            </Button>
            <Button size="icon" variant="outline" className="h-8 w-8" disabled={busy} onClick={() => onRemove(request)} aria-label={`Decline ${name}`} title="Decline">
              <X className="h-4 w-4" />
            </Button>
          </>
        ) : (
          <Button size="sm" variant="outline" className="h-8" disabled={busy} onClick={() => onRemove(request)} aria-label={`Cancel request to ${name}`}>
            Cancel
          </Button>
        )}
      </div>
    </div>
  );
};
