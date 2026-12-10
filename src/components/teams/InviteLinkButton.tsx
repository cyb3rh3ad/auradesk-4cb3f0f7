import { useState } from 'react';
import { Link2, Check, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { buildInviteLink } from '@/lib/invite';

interface InviteLinkButtonProps {
  teamId: string;
  teamName: string;
  showLabel?: boolean;
}

export const InviteLinkButton = ({ teamId, teamName, showLabel = true }: InviteLinkButtonProps) => {
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const { toast } = useToast();

  const handleClick = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (busy) return;
    setBusy(true);
    try {
      const { data: code, error } = await supabase.rpc('get_or_create_team_invite', { _team_id: teamId });
      if (error || !code) throw error || new Error('No invite code');
      const link = buildInviteLink(code);

      // Phones: open the share sheet so the link can go straight to WhatsApp etc.
      if (typeof navigator.share === 'function' && /Android|iPhone|iPad/i.test(navigator.userAgent)) {
        try {
          await navigator.share({ title: `Join ${teamName} on AuraDesk`, text: `Join ${teamName} on AuraDesk`, url: link });
          return;
        } catch (err) {
          // Share sheet closed: fall through to copying.
        }
      }

      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      toast({ title: 'Invite link copied', description: `Send it to anyone you want in ${teamName}.` });
    } catch (err) {
      console.error('Invite link error:', err);
      toast({ title: 'Could not create invite link', description: 'Please try again.', variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button variant="ghost" size="sm" onClick={handleClick} disabled={busy} aria-label={`Copy invite link for ${teamName}`} className="gap-1.5">
      {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : copied ? <Check className="w-4 h-4 text-primary" /> : <Link2 className="w-4 h-4" />}
      {showLabel && <span className="text-xs">{copied ? 'Copied' : 'Invite link'}</span>}
    </Button>
  );
};
