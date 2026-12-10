import { useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useVoiceChannel, TeamChannel } from '@/hooks/useTeamChannels';
import { HybridCallRoom } from '@/components/call/HybridCallRoom';
import { Volume2, Users } from 'lucide-react';

interface VoiceChannelRoomProps {
  channel: TeamChannel;
  teamName: string;
  onLeave: () => void;
}

/**
 * A team voice channel. Sound and video run through the same call room as every other call;
 * this component only keeps the "who is in the channel" list up to date.
 */
export function VoiceChannelRoom({ channel, onLeave }: VoiceChannelRoomProps) {
  const { user } = useAuth();
  const { participants, joinChannel, leaveChannel } = useVoiceChannel(channel.id);
  const joinedRef = useRef(false);
  const leftRef = useRef(false);
  const [ready, setReady] = useState(false);

  // Join once on open.
  useEffect(() => {
    if (joinedRef.current) return;
    joinedRef.current = true;
    joinChannel()
      .catch((err) => console.error('[VoiceChannel] Error joining:', err))
      .finally(() => setReady(true));
  }, [joinChannel]);

  const handleLeave = useCallback(() => {
    if (leftRef.current) return;
    leftRef.current = true;
    leaveChannel().catch((err) => console.error('[VoiceChannel] Error leaving:', err));
    onLeave();
  }, [leaveChannel, onLeave]);

  // Leaving the screen any other way also takes you out of the channel list.
  const leaveChannelRef = useRef(leaveChannel);
  leaveChannelRef.current = leaveChannel;
  useEffect(() => {
    return () => {
      if (joinedRef.current && !leftRef.current) {
        leftRef.current = true;
        leaveChannelRef.current().catch(() => {});
      }
    };
  }, []);

  const others = participants.filter((p) => p.user_id !== user?.id).length;

  return (
    <div className="flex flex-col h-full bg-[hsl(var(--sidebar-background))]">
      <div className="flex items-center gap-2 px-4 py-3 border-b border-border/50">
        <Volume2 className="w-5 h-5 text-muted-foreground" />
        <div className="flex-1 min-w-0">
          <h3 className="font-semibold text-foreground truncate">{channel.name}</h3>
        </div>
        <div className="flex items-center gap-1 text-xs text-muted-foreground">
          <Users className="w-4 h-4" />
          <span>{others + 1}</span>
        </div>
      </div>

      <div className="flex-1 min-h-0">
        {ready && (
          <HybridCallRoom
            roomName={`voice-${channel.id}`}
            participantName={user?.email?.split('@')[0] || 'User'}
            onDisconnect={handleLeave}
            className="h-full"
            initialVideo={false}
            initialAudio={true}
          />
        )}
      </div>
    </div>
  );
}
