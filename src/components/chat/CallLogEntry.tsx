import { Phone, PhoneMissed, PhoneOff, Video } from 'lucide-react';
import { format } from 'date-fns';
import { cn } from '@/lib/utils';
import { CallLog, callLogText, isMissedCall } from '@/lib/callLog';

interface CallLogEntryProps {
  log: CallLog;
  /** True when the viewer placed the call. */
  fromViewer: boolean;
  at: string;
  onCallBack?: () => void;
}

/** A past call shown in the conversation; tapping it calls back. */
export const CallLogEntry = ({ log, fromViewer, at, onCallBack }: CallLogEntryProps) => {
  const missed = isMissedCall(log, fromViewer);
  const Icon = missed ? PhoneMissed : log.outcome !== 'completed' ? PhoneOff : log.isVideo ? Video : Phone;

  return (
    <div className="flex justify-center" data-testid="call-log-entry">
      <button
        type="button"
        onClick={onCallBack}
        title="Call back"
        className={cn(
          'max-w-full flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs transition-colors',
          missed
            ? 'border-destructive/30 bg-destructive/10 text-destructive hover:bg-destructive/15'
            : 'border-border/50 bg-card/70 text-muted-foreground hover:bg-muted',
        )}
      >
        <Icon className="w-3.5 h-3.5 shrink-0" />
        <span className="font-medium truncate">{callLogText(log, fromViewer)}</span>
        <span className="opacity-70 shrink-0">{format(new Date(at), 'HH:mm')}</span>
      </button>
    </div>
  );
};
