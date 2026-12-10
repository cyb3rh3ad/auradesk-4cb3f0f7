import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { takePendingInvite } from '@/lib/invite';

// After someone signs in from an invite link, add them to that team and take them there.
export const PendingInviteHandler = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();
  const handled = useRef(false);

  useEffect(() => {
    if (!user || handled.current) return;
    const code = takePendingInvite();
    if (!code) return;
    handled.current = true;

    (async () => {
      const { error } = await supabase.rpc('accept_team_invite', { _code: code });
      if (error) {
        toast({
          title: 'Could not join the team',
          description: 'That invite link is no longer valid. Ask for a new one.',
          variant: 'destructive',
        });
        return;
      }
      toast({ title: "You're in!", description: 'You joined the team.' });
      navigate('/teams', { replace: true });
    })();
  }, [user?.id]);

  return null;
};
