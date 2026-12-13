import { useState } from 'react';
import { Timer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { cn } from '@/lib/utils';
import { CLEAR_CHOICES, clearChoice, clearWarning, type ClearAfter } from '@/lib/chatClearance';

interface ChatClearanceMenuProps {
  hours: ClearAfter | null;
  onChange: (hours: ClearAfter | null) => void;
}

/** Header button for choosing when a chat clears itself. Switching a timer on asks first. */
export const ChatClearanceMenu = ({ hours, onChange }: ChatClearanceMenuProps) => {
  const [asking, setAsking] = useState<ClearAfter | null>(null);
  const current = clearChoice(hours);

  const pick = (value: string) => {
    const next = clearChoice(value === 'never' ? null : Number(value)).hours;
    if (next === hours) return;
    if (next === null) onChange(null);
    else setAsking(next);
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size={current.short ? 'sm' : 'icon'}
            aria-label={`Disappearing messages: ${current.label}`}
            className={cn('shrink-0 gap-1', current.short ? 'px-2 text-primary' : 'text-muted-foreground hover:text-foreground')}
          >
            <Timer className="w-4 h-4" />
            {current.short && <span className="text-xs font-medium">{current.short}</span>}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          <DropdownMenuLabel>Messages disappear</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={hours === null ? 'never' : String(hours)} onValueChange={pick}>
            {CLEAR_CHOICES.map((choice) => (
              <DropdownMenuRadioItem key={choice.label} value={choice.hours === null ? 'never' : String(choice.hours)} className="py-2.5">
                {choice.label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
          <p className="px-2 py-1.5 text-xs text-muted-foreground">Applies to everyone in this chat. Saved messages always stay.</p>
        </DropdownMenuContent>
      </DropdownMenu>

      <AlertDialog open={asking !== null} onOpenChange={(open) => !open && setAsking(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Clear this chat {asking ? clearChoice(asking).label.toLowerCase() : ''}?</AlertDialogTitle>
            <AlertDialogDescription>{asking ? clearWarning(asking) : ''}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (asking) onChange(asking);
                setAsking(null);
              }}
            >
              Turn on
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
};
