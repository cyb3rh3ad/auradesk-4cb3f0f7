import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';

interface TypingBubbleProps {
  names: string[];
  /** Profile picture of the first person typing. */
  avatarUrl?: string;
  showNames?: boolean;
}

const initials = (name: string) => name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);

/** The three bouncing dots shown at the bottom of a chat while someone is typing. */
export const TypingBubble = ({ names, avatarUrl, showNames }: TypingBubbleProps) => {
  if (names.length === 0) return null;
  const label = `${names.join(', ')} ${names.length > 1 ? 'are' : 'is'} typing`;

  return (
    <div className="flex items-end gap-2 md:gap-3 animate-fade-in" role="status" aria-label={label} data-testid="typing-bubble">
      <Avatar className="w-7 h-7 md:w-8 md:h-8 shrink-0">
        {avatarUrl && <AvatarImage src={avatarUrl} alt="" className="object-cover" />}
        <AvatarFallback className="text-xs font-medium bg-muted text-muted-foreground">
          {initials(names[0])}
        </AvatarFallback>
      </Avatar>
      <div className="flex flex-col gap-0.5 min-w-0">
        {showNames && <span className="text-[11px] text-muted-foreground truncate">{names.join(', ')}</span>}
        <div className="w-fit px-4 py-3 rounded-2xl rounded-bl-md bg-muted flex items-center gap-1">
          <span className="typing-dot" />
          <span className="typing-dot" style={{ animationDelay: '160ms' }} />
          <span className="typing-dot" style={{ animationDelay: '320ms' }} />
        </div>
      </div>
    </div>
  );
};
