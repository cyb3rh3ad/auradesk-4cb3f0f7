import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Loader2, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { AuroraLogo } from '@/components/icons/AuroraLogo';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { setPendingInvite } from '@/lib/invite';

const Join = () => {
  const { code = '' } = useParams();
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const { toast } = useToast();
  const [joining, setJoining] = useState(false);

  const { data: invite, isLoading } = useQuery({
    queryKey: ['team-invite-preview', code],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_team_invite_preview', { _code: code });
      if (error) throw error;
      return data?.[0] ?? null;
    },
    enabled: !!code,
    retry: 1,
  });

  const handleJoin = async () => {
    if (!user) {
      setPendingInvite(code);
      navigate('/auth');
      return;
    }
    setJoining(true);
    const { error } = await supabase.rpc('accept_team_invite', { _code: code });
    setJoining(false);
    if (error) {
      toast({ title: 'Could not join the team', description: 'That invite link is no longer valid. Ask for a new one.', variant: 'destructive' });
      return;
    }
    toast({ title: "You're in!", description: `You joined ${invite?.team_name}.` });
    navigate('/teams', { replace: true });
  };

  return (
    <div className="absolute inset-0 overflow-y-auto bg-background flex items-center justify-center p-6">
      <div className="w-full max-w-md glass-cosmic rounded-2xl p-8 text-center space-y-6 animate-fade-in">
        <div className="flex items-center justify-center gap-2">
          <AuroraLogo size={32} animated={false} />
          <span className="text-xl font-bold text-cosmic">AuraDesk</span>
        </div>

        {isLoading || authLoading ? (
          <Loader2 className="w-8 h-8 animate-spin text-primary mx-auto" />
        ) : !invite ? (
          <>
            <h1 className="text-2xl font-bold">This invite link doesn't work</h1>
            <p className="text-muted-foreground">It may have been reset or typed wrong. Ask whoever sent it for a fresh one.</p>
            <Button variant="outline" onClick={() => navigate('/')}>Go to AuraDesk</Button>
          </>
        ) : (
          <>
            <Avatar className="w-20 h-20 mx-auto">
              <AvatarImage src={invite.team_avatar_url || undefined} alt={invite.team_name} />
              <AvatarFallback className="text-2xl bg-primary/20 text-primary">
                {invite.team_name.slice(0, 2).toUpperCase()}
              </AvatarFallback>
            </Avatar>
            <div className="space-y-2">
              <p className="text-sm text-muted-foreground">
                {invite.inviter_name ? `${invite.inviter_name} invited you to join` : "You've been invited to join"}
              </p>
              <h1 className="text-3xl font-bold">{invite.team_name}</h1>
              <p className="text-sm text-muted-foreground flex items-center justify-center gap-1.5">
                <Users className="w-4 h-4" />
                {invite.member_count} {Number(invite.member_count) === 1 ? 'member' : 'members'}
              </p>
            </div>
            <Button size="lg" className="w-full" onClick={handleJoin} disabled={joining}>
              {joining && <Loader2 className="w-4 h-4 animate-spin mr-2" />}
              {user ? `Join ${invite.team_name}` : 'Accept invite'}
            </Button>
            {!user && (
              <p className="text-xs text-muted-foreground">
                You'll sign in or make a free account first, then land straight in the team.
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default Join;
