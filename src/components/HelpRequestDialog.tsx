import { useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useTeams } from '@/hooks/useTeams';
import { Loader2, Check, Search } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { cn } from '@/lib/utils';
import { useHelpContacts } from '@/hooks/useHelpContacts';
import { helpAudienceProblem, helpTarget, helpSentText, MAX_HELP_RECIPIENTS, type HelpAudience } from '@/lib/helpAudience';

const AUDIENCES: { value: HelpAudience; label: string }[] = [
  { value: 'everyone', label: 'Everyone' },
  { value: 'team', label: 'A team' },
  { value: 'people', label: 'Specific people' },
];

interface HelpRequestDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export const HelpRequestDialog = ({ open, onOpenChange }: HelpRequestDialogProps) => {
  const { user } = useAuth();
  const { toast } = useToast();
  const { teams } = useTeams();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [selectedTeam, setSelectedTeam] = useState<string>('');
  const [audience, setAudience] = useState<HelpAudience>('everyone');
  const [peopleIds, setPeopleIds] = useState<string[]>([]);
  const [peopleSearch, setPeopleSearch] = useState('');
  const contacts = useHelpContacts(open && audience === 'people');
  const shownContacts = (contacts.data || []).filter((c) => {
    const q = peopleSearch.trim().toLowerCase();
    return !q || c.name.toLowerCase().includes(q) || (c.username || '').toLowerCase().includes(q);
  });
  const togglePerson = (id: string) =>
    setPeopleIds((prev) => (prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]));
  const [loading, setLoading] = useState(false);

  const handleSubmit = async () => {
    if (!user || !title.trim() || !description.trim()) {
      toast({
        title: 'Missing Information',
        description: 'Please provide both a title and description',
        variant: 'destructive',
      });
      return;
    }

    const problem = helpAudienceProblem(audience, selectedTeam, peopleIds);
    if (problem) {
      toast({ title: 'Who should be asked?', description: problem, variant: 'destructive' });
      return;
    }

    try {
      setLoading(true);
      
      const { error } = await supabase.from('help_requests').insert({
        requester_id: user.id,
        ...helpTarget(audience, selectedTeam, peopleIds),
        title: title.trim(),
        description: description.trim(),
        status: 'pending',
      });

      if (error) throw error;

      toast({
        title: 'Help Request Sent',
        description: helpSentText(audience, teams.find((t) => t.id === selectedTeam)?.name, peopleIds.length),
      });

      setTitle('');
      setDescription('');
      setSelectedTeam('');
      setAudience('everyone');
      setPeopleIds([]);
      setPeopleSearch('');
      onOpenChange(false);
    } catch (error: any) {
      console.error('Error creating help request:', error);
      toast({
        title: 'Error',
        description: 'Failed to send help request',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>Request Help</DialogTitle>
          <DialogDescription>
            Describe your problem and choose who to ask. The first person to accept is connected to you by voice and can see your screen once you share it — or your camera, on a device that can't share its screen.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-4">
          <div className="space-y-2">
            <Label id="help-audience-label">Send to</Label>
            <div role="radiogroup" aria-labelledby="help-audience-label" className="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1">
              {AUDIENCES.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={audience === option.value}
                  onClick={() => setAudience(option.value)}
                  className={cn(
                    'min-h-10 rounded-md px-2 text-sm font-medium transition-colors',
                    audience === option.value ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {option.label}
                </button>
              ))}
            </div>

            {audience === 'everyone' && (
              <p className="text-xs text-muted-foreground">All your friends and teammates see the request.</p>
            )}

            {audience === 'team' && (
              teams.length === 0 ? (
                <p className="text-xs text-muted-foreground">You are not in a team yet.</p>
              ) : (
                <Select value={selectedTeam} onValueChange={setSelectedTeam}>
                  <SelectTrigger id="team" aria-label="Team">
                    <SelectValue placeholder="Select a team" />
                  </SelectTrigger>
                  <SelectContent>
                    {teams.map((team) => (
                      <SelectItem key={team.id} value={team.id}>
                        {team.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )
            )}

            {audience === 'people' && (
              <div className="space-y-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    aria-label="Search people"
                    placeholder="Search friends and teammates"
                    value={peopleSearch}
                    onChange={(e) => setPeopleSearch(e.target.value)}
                    className="pl-9"
                  />
                </div>
                <div className="max-h-44 overflow-y-auto rounded-lg border" data-testid="help-people">
                  {contacts.isLoading ? (
                    <p className="flex items-center justify-center gap-2 p-4 text-xs text-muted-foreground">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading people...
                    </p>
                  ) : contacts.isError ? (
                    <p className="p-4 text-center text-xs text-destructive">
                      Couldn't load your people.{' '}
                      <button type="button" className="underline" onClick={() => contacts.refetch()}>Try again</button>
                    </p>
                  ) : shownContacts.length === 0 ? (
                    <p className="p-4 text-center text-xs text-muted-foreground">
                      {contacts.data?.length ? 'Nobody matches that search.' : 'Add a friend or join a team to ask someone directly.'}
                    </p>
                  ) : (
                    shownContacts.map((person) => {
                      const chosen = peopleIds.includes(person.id);
                      return (
                        <button
                          key={person.id}
                          type="button"
                          role="checkbox"
                          aria-checked={chosen}
                          onClick={() => togglePerson(person.id)}
                          className={cn('flex min-h-11 w-full items-center gap-3 px-3 py-1.5 text-left transition-colors hover:bg-accent/10', chosen && 'bg-primary/10')}
                        >
                          <Avatar className="h-7 w-7 shrink-0">
                            {person.avatarUrl && <AvatarImage src={person.avatarUrl} alt="" className="object-cover" />}
                            <AvatarFallback className="text-xs">{person.name.slice(0, 2).toUpperCase()}</AvatarFallback>
                          </Avatar>
                          <span className="min-w-0 flex-1 truncate text-sm">{person.name}</span>
                          <span className={cn('flex h-5 w-5 shrink-0 items-center justify-center rounded-full border', chosen ? 'border-primary bg-primary text-primary-foreground' : 'border-border')}>
                            {chosen && <Check className="h-3 w-3" />}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
                <p className="text-xs text-muted-foreground">
                  {peopleIds.length === 0
                    ? 'Only the people you choose see the request.'
                    : `${peopleIds.length} of up to ${MAX_HELP_RECIPIENTS} chosen. Only they see the request.`}
                </p>
              </div>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="title">Issue Title</Label>
            <Input
              id="title"
              placeholder="Brief description of the problem"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="description">Detailed Description</Label>
            <Textarea
              id="description"
              placeholder="Provide details about what's happening, what you've tried, error messages, etc."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={5}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={loading}>
            Cancel
          </Button>
          <Button onClick={handleSubmit} disabled={loading}>
            {loading ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Sending...
              </>
            ) : (
              'Send Help Request'
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
