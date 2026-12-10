import { useNavigate } from 'react-router-dom';
import { MessageSquare, Calendar, FolderOpen, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';

const actions = [
  { icon: MessageSquare, label: 'Open chats', path: '/chat' },
  { icon: Calendar, label: 'Meetings', path: '/meetings' },
  { icon: FolderOpen, label: 'My files', path: '/files' },
  { icon: Sparkles, label: 'Ask AI', path: '/ai' },
];

export const QuickActions = () => {
  const navigate = useNavigate();
  return (
    <nav aria-label="Home shortcuts" className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
      {actions.map((action, index) => (
        <Button key={action.path} variant={index === 0 ? 'default' : 'secondary'} onClick={() => navigate(action.path)} className="justify-start sm:justify-center">
          <action.icon />{action.label}
        </Button>
      ))}
    </nav>
  );
};
