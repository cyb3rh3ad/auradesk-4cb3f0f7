import { useEffect, useState } from 'react';
import { ArrowRight, Calendar, CheckCheck, Clock, Home, MessageSquare, RefreshCw, Search, Users, Video, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { format, formatDistanceToNow, isToday, isTomorrow } from 'date-fns';
import { useAuth } from '@/contexts/AuthContext';
import { useMeetings } from '@/hooks/useMeetings';
import { useTeams } from '@/hooks/useTeams';
import { useConversations } from '@/hooks/useConversations';
import { useHomeContacts } from '@/hooks/useHomeContacts';
import { useUnreadMessages } from '@/hooks/useUnreadMessages';
import { usePresenceContext } from '@/contexts/PresenceContext';
import { PresenceIndicator } from '@/components/PresenceIndicator';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { QuickActions } from '@/components/dashboard/QuickActions';
import { conversationDetails, homeAgenda, homeConversations } from '@/lib/dashboard';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';

const Dashboard = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { meetings, loading: meetingsLoading, refetch: refetchMeetings } = useMeetings();
  const { teams, loading: teamsLoading, refetch: refetchTeams } = useTeams();
  const { conversations: allConversations, loading: conversationsLoading, refetch: refetchChats } = useConversations();
  const { friendIds, blockedIds, loading: contactsLoading } = useHomeContacts();
  const conversations = homeConversations(allConversations, user?.id, friendIds, blockedIds);
  const chatsLoading = conversationsLoading || contactsLoading;
  const { getUnreadCount, refetch: refetchUnread } = useUnreadMessages();
  const { getStatus } = usePresenceContext();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('recent');
  const [refreshing, setRefreshing] = useState(false);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const agenda = homeAgenda(meetings, now);
  const unreadChats = conversations.filter(chat => getUnreadCount(chat.id) > 0).length;
  const matchingChats = conversations.filter(chat => {
    const details = conversationDetails(chat, user?.id);
    return (filter !== 'unread' || getUnreadCount(chat.id) > 0) &&
      `${details.name} ${details.preview}`.toLowerCase().includes(query.trim().toLowerCase());
  });
  const visibleChats = matchingChats.slice(0, 6);
  const nextMeeting = agenda[0];
  const todayCount = agenda.filter(meeting => isToday(new Date(meeting.scheduled_at))).length;

  const refresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await Promise.all([refetchMeetings(), refetchTeams(), refetchChats(), refetchUnread()]);
      setNow(Date.now());
    } catch {
      toast.error('Could not refresh everything. Please try again.');
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-7 p-4 pb-8 md:p-8">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <p className="text-xs font-medium uppercase text-muted-foreground">{format(new Date(now), 'EEEE, MMMM d')}</p>
          <h1 className="flex items-center gap-2 text-2xl font-bold md:text-3xl"><Home className="h-6 w-6 text-primary" />Your home</h1>
          <p className="text-sm text-muted-foreground">{unreadChats > 0 ? `${unreadChats} conversation${unreadChats === 1 ? '' : 's'} waiting for you.` : 'A little room to catch up.'}</p>
        </div>
        <Button variant="outline" size="icon" aria-label="Refresh home" title="Refresh home" onClick={refresh} disabled={refreshing}>
          <RefreshCw className={cn(refreshing && 'animate-spin')} />
        </Button>
      </header>

      <QuickActions />

      <div className="grid grid-cols-3 divide-x divide-border border-y border-border py-4">
        {[
          { label: 'Unread messages', value: conversations.reduce((sum, chat) => sum + getUnreadCount(chat.id), 0), icon: MessageSquare, path: '/chat' },
          { label: 'Meetings today', value: todayCount, icon: Calendar, path: '/meetings' },
          { label: 'Your teams', value: teams.length, icon: Users, path: '/teams' },
        ].map(item => (
          <Button key={item.label} variant="ghost" onClick={() => item.label === 'Unread messages' ? setFilter('unread') : navigate(item.path)} className="h-auto min-w-0 flex-col gap-1 whitespace-normal rounded-none px-2 py-2 hover:bg-muted hover:text-foreground">
            <span className="flex items-center gap-2"><item.icon className="text-muted-foreground" /><span className="text-2xl font-semibold">{(chatsLoading || meetingsLoading || teamsLoading) ? '—' : item.value}</span></span>
            <span className="text-center text-xs text-muted-foreground sm:text-sm">{item.label}</span>
          </Button>
        ))}
      </div>

      {nextMeeting && !meetingsLoading && (
        <section aria-label="Next meeting" className="flex flex-col justify-between gap-4 border-l-2 border-primary bg-primary/5 px-4 py-4 sm:flex-row sm:items-center">
          <div className="min-w-0">
            <p className="mb-1 flex items-center gap-2 text-xs font-medium text-primary"><Video className="h-4 w-4" />{Date.parse(nextMeeting.scheduled_at) <= now ? 'Happening now' : 'Up next'}</p>
            <h2 className="break-words font-semibold">{nextMeeting.title}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{format(new Date(nextMeeting.scheduled_at), 'MMM d · h:mm a')} · {nextMeeting.duration_minutes} min{nextMeeting.team_name ? ` · ${nextMeeting.team_name}` : ''}</p>
          </div>
          <Button className="shrink-0" onClick={() => navigate(`/meetings?room=${nextMeeting.id}`)}><Video />Join meeting</Button>
        </section>
      )}

      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <section aria-labelledby="conversations-heading" className="min-w-0 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 id="conversations-heading" className="text-lg font-semibold">Conversations</h2>
            <Button variant="ghost" size="sm" onClick={() => navigate('/chat')}>All chats<ArrowRight /></Button>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Tabs value={filter} onValueChange={setFilter}>
              <TabsList aria-label="Conversation filter">
                <TabsTrigger value="recent">Recent</TabsTrigger>
                <TabsTrigger value="unread">Unread{unreadChats > 0 && <span className="ml-1.5 text-xs">{unreadChats}</span>}</TabsTrigger>
              </TabsList>
            </Tabs>
            <div className="relative min-w-0 flex-1 basis-56">
              <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
              <Input aria-label="Search home conversations" placeholder="Search conversations…" value={query} onChange={event => setQuery(event.target.value)} className="pl-9 pr-10" />
              {query && <Button variant="ghost" size="icon" className="absolute right-0 top-0" aria-label="Clear search" onClick={() => setQuery('')}><X /></Button>}
            </div>
          </div>
          <div className="min-h-40 divide-y divide-border/60">
            {chatsLoading ? Array.from({ length: 3 }, (_, i) => <div key={i} className="flex gap-3 py-4"><Skeleton className="h-10 w-10 rounded-full" /><div className="flex-1 space-y-2"><Skeleton className="h-4 w-1/3" /><Skeleton className="h-3 w-2/3" /></div></div>) : visibleChats.length === 0 ? (
              <div className="flex flex-col items-center gap-3 py-10 text-center">
                {filter === 'unread' && !query ? <CheckCheck className="h-7 w-7 text-primary" /> : <MessageSquare className="h-7 w-7 text-muted-foreground" />}
                <p className="font-medium">{query ? 'No matching conversations' : filter === 'unread' ? 'All caught up' : 'No conversations yet'}</p>
                <Button variant="outline" onClick={() => query || filter === 'unread' ? (setQuery(''), setFilter('recent')) : navigate('/chat')}>{query || filter === 'unread' ? 'Show recent chats' : 'Open chats'}</Button>
              </div>
            ) : visibleChats.map(chat => {
              const details = conversationDetails(chat, user?.id);
              const unread = getUnreadCount(chat.id);
              const timestamp = chat.last_message?.created_at || chat.updated_at;
              return (
                <Button key={chat.id} variant="ghost" aria-label={`Open conversation with ${details.name}`} onClick={() => navigate(`/chat?conversation=${chat.id}`)} className="h-auto w-full justify-start gap-3 whitespace-normal rounded-md px-2 py-4 text-left hover:bg-muted hover:text-foreground">
                  <div className="relative shrink-0">
                    <Avatar className="h-10 w-10"><AvatarImage src={details.avatar} /><AvatarFallback className="bg-secondary text-secondary-foreground">{chat.is_group ? <Users className="h-4 w-4" /> : details.name.slice(0, 2).toUpperCase()}</AvatarFallback></Avatar>
                    {details.userId && <span className="absolute -bottom-0.5 -right-0.5"><PresenceIndicator status={getStatus(details.userId)} size="sm" /></span>}
                  </div>
                  <div className="min-w-0 flex-1"><p className="truncate font-semibold">{details.name}</p><p className={cn('mt-1 truncate text-xs text-muted-foreground', unread > 0 && 'font-medium text-foreground')}>{chat.last_message?.sender_id === user?.id && 'You: '}{details.preview}</p></div>
                  <div className="flex shrink-0 flex-col items-end gap-1.5"><span className="text-xs text-muted-foreground">{formatDistanceToNow(new Date(timestamp), { addSuffix: true })}</span>{unread > 0 && <Badge className="px-2 py-0 text-xs">{unread}</Badge>}</div>
                </Button>
              );
            })}
          </div>
          {matchingChats.length > 6 && <Button variant="link" className="px-0" onClick={() => navigate('/chat')}>See all {conversations.length} conversations<ArrowRight /></Button>}
        </section>

        <div className="min-w-0 space-y-8">
          <section aria-labelledby="agenda-heading" className="space-y-3">
            <div className="flex items-center justify-between gap-2"><h2 id="agenda-heading" className="text-lg font-semibold">Your agenda</h2><Button variant="ghost" size="sm" onClick={() => navigate('/meetings')}>View all<ArrowRight /></Button></div>
            {meetingsLoading ? <Skeleton className="h-24 w-full" /> : agenda.length === 0 ? <div className="space-y-3 border-y border-border py-5"><p className="text-sm text-muted-foreground">Nothing scheduled.</p><Button variant="outline" size="sm" onClick={() => navigate('/meetings')}><Calendar />Open meetings</Button></div> : (
              <div className="divide-y divide-border/60">{agenda.slice(0, 3).map(meeting => {
                const date = new Date(meeting.scheduled_at);
                return <div key={meeting.id} className="flex items-center gap-3 py-3">
                  <div className="flex w-12 shrink-0 flex-col items-center rounded-md bg-secondary py-2"><span className="text-xs uppercase text-muted-foreground">{format(date, 'MMM')}</span><span className="text-lg font-semibold">{format(date, 'd')}</span></div>
                  <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{meeting.title}</p><p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground"><Clock className="h-3 w-3" />{isToday(date) ? 'Today' : isTomorrow(date) ? 'Tomorrow' : format(date, 'EEE')} · {format(date, 'h:mm a')}</p></div>
                  <Button variant="outline" size="icon" aria-label={`Join ${meeting.title}`} title={`Join ${meeting.title}`} onClick={() => navigate(`/meetings?room=${meeting.id}`)}><Video /></Button>
                </div>;
              })}</div>
            )}
          </section>
          <section aria-labelledby="teams-heading" className="space-y-3">
            <div className="flex items-center justify-between gap-2"><h2 id="teams-heading" className="text-lg font-semibold">Your teams</h2><Button variant="ghost" size="sm" onClick={() => navigate('/teams')}>View all<ArrowRight /></Button></div>
            {teamsLoading ? <Skeleton className="h-24 w-full" /> : teams.length === 0 ? <div className="space-y-3 border-y border-border py-5"><p className="text-sm text-muted-foreground">No teams yet.</p><Button variant="outline" size="sm" onClick={() => navigate('/teams')}><Users />Find your people</Button></div> : <div className="divide-y divide-border/60">{teams.slice(0, 4).map(team => <Button key={team.id} variant="ghost" aria-label={`Open team ${team.name}`} onClick={() => navigate(`/teams?team=${team.id}`)} className="h-auto w-full justify-start gap-3 whitespace-normal px-2 py-3 text-left hover:bg-muted hover:text-foreground"><Avatar className="h-9 w-9 rounded-md"><AvatarImage src={team.avatar_url || undefined} /><AvatarFallback className="rounded-md bg-secondary text-xs">{team.name.slice(0, 2).toUpperCase()}</AvatarFallback></Avatar><div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{team.name}</p><p className="text-xs text-muted-foreground">{team.member_count} {team.member_count === 1 ? 'member' : 'members'}</p></div><ArrowRight className="text-muted-foreground" /></Button>)}</div>}
          </section>
        </div>
      </div>
    </div>
  );
};

export default Dashboard;
