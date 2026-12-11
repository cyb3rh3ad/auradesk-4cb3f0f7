import { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Bell, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { triggerHaptic } from '@/utils/haptics';
import { useIsMobile } from '@/hooks/use-mobile';
import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerDescription,
} from '@/components/ui/drawer';
import { useFriendRequests, useFriendRequestsLive } from '@/hooks/useFriendRequests';
import { FriendRequestItem } from '@/components/chat/FriendRequestItem';
import type { FriendRequest } from '@/lib/friendRequests';

interface Notification {
  id: string;
  title: string;
  message: string;
  time: string;
  read: boolean;
}

const NotificationsList = ({
  notifications,
  unreadCount,
  onClearAll,
  onRemove,
  onMarkAsRead,
  onClose,
  requests,
  busyId,
  onAccept,
  onDecline,
}: {
  notifications: Notification[];
  unreadCount: number;
  onClearAll: () => void;
  onRemove: (id: string, e: React.MouseEvent) => void;
  onMarkAsRead: (id: string) => void;
  onClose: () => void;
  requests: FriendRequest[];
  busyId?: string;
  onAccept: (request: FriendRequest) => void;
  onDecline: (request: FriendRequest) => void;
}) => (
  <>
    {/* Header */}
    <div className="flex items-center justify-between px-4 py-3 border-b border-border">
      <span className="font-semibold text-foreground">Notifications</span>
      <div className="flex items-center gap-2">
        {notifications.length > 0 && (
          <Button
            variant="ghost"
            size="sm"
            className="text-xs h-7 px-2 text-muted-foreground hover:text-destructive"
            onClick={onClearAll}
          >
            Clear all
          </Button>
        )}
        {unreadCount + requests.length > 0 && (
          <Badge variant="secondary" className="text-xs">
            {unreadCount + requests.length} new
          </Badge>
        )}
      </div>
    </div>

    {/* Notifications List */}
    <div className="py-1 max-h-[60vh] overflow-y-auto">
      {requests.length > 0 && (
        <div className="border-b border-border/60 pb-1">
          <p className="px-4 pt-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">Friend requests</p>
          {requests.map(request => (
            <FriendRequestItem
              key={request.id}
              request={request}
              busy={busyId === request.id}
              onAccept={onAccept}
              onRemove={onDecline}
            />
          ))}
        </div>
      )}
      {notifications.length === 0 ? (
        requests.length > 0 ? null :
        <div className="p-6 text-center text-muted-foreground text-sm">
          <Bell className="w-8 h-8 mx-auto mb-2 opacity-30" />
          <p>No notifications</p>
          <p className="text-xs mt-1 opacity-70">You're all caught up!</p>
        </div>
      ) : (
        notifications.map((notification) => (
          <div key={notification.id} className="relative group">
            <button
              className="w-full flex flex-col items-start gap-1 p-3 pr-10 hover:bg-accent/30 transition-colors text-left"
              onClick={() => {
                onMarkAsRead(notification.id);
                onClose();
              }}
            >
              <div className="flex items-center gap-2 w-full">
                <span className="font-medium text-foreground">{notification.title}</span>
                {!notification.read && (
                  <span className="h-2 w-2 rounded-full bg-primary flex-shrink-0" />
                )}
              </div>
              <p className="text-xs text-muted-foreground line-clamp-2">{notification.message}</p>
              <span className="text-xs text-muted-foreground/60">{notification.time}</span>
            </button>
            
            <Button
              variant="ghost"
              size="icon"
              className="absolute right-2 top-1/2 -translate-y-1/2 h-7 w-7 opacity-0 group-hover:opacity-100 md:group-hover:opacity-100 opacity-100 md:opacity-0 transition-opacity text-muted-foreground hover:text-destructive hover:bg-destructive/10"
              onClick={(e) => onRemove(notification.id, e)}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        ))
      )}
    </div>
  </>
);

export const NotificationsDropdown = () => {
  const [open, setOpen] = useState(false);
  const [menuPosition, setMenuPosition] = useState({ top: 0, right: 0 });
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const isMobile = useIsMobile();

  const [notifications, setNotifications] = useState<Notification[]>([]);

  const unreadCount = notifications.filter(n => !n.read).length;
  const { all, incoming, busyId, accept, remove } = useFriendRequests();
  useFriendRequestsLive(all);
  const badgeCount = unreadCount + incoming.length;

  const removeNotification = useCallback((id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    triggerHaptic('light');
    setNotifications(prev => prev.filter(n => n.id !== id));
  }, []);

  const markAsRead = useCallback((id: string) => {
    setNotifications(prev =>
      prev.map(n => (n.id === id ? { ...n, read: true } : n))
    );
  }, []);

  const clearAll = useCallback(() => {
    triggerHaptic('medium');
    setNotifications([]);
    setOpen(false);
  }, []);

  // Update position when opening (desktop only)
  useEffect(() => {
    if (open && buttonRef.current && !isMobile) {
      const rect = buttonRef.current.getBoundingClientRect();
      setMenuPosition({
        top: rect.bottom + 8,
        right: window.innerWidth - rect.right,
      });
    }
  }, [open, isMobile]);

  // Close on click outside (desktop only)
  useEffect(() => {
    if (isMobile) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (
        menuRef.current && 
        !menuRef.current.contains(event.target as Node) &&
        buttonRef.current &&
        !buttonRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };

    if (open) {
      document.addEventListener('mousedown', handleClickOutside);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [open, isMobile]);

  const handleToggle = () => {
    triggerHaptic('selection');
    setOpen(!open);
  };

  const listProps = {
    notifications,
    unreadCount,
    onClearAll: clearAll,
    onRemove: removeNotification,
    onMarkAsRead: markAsRead,
    onClose: () => setOpen(false),
    requests: incoming,
    busyId,
    onAccept: accept,
    onDecline: remove,
  };

  return (
    <div className="relative">
      <Button 
        ref={buttonRef}
        variant="ghost" 
        size="icon" 
        className="relative touch-manipulation"
        onClick={handleToggle}
        aria-label={badgeCount > 0 ? `Notifications, ${badgeCount} new` : 'Notifications'}
      >
        <Bell className="h-5 w-5" />
        {badgeCount > 0 && (
          <Badge 
            variant="destructive" 
            className="absolute -top-1 -right-1 h-5 w-5 flex items-center justify-center p-0 text-xs"
          >
            {badgeCount > 9 ? '9+' : badgeCount}
          </Badge>
        )}
      </Button>

      {/* Mobile: Bottom drawer */}
      {isMobile && (
        <Drawer open={open} onOpenChange={setOpen}>
          <DrawerContent className="max-h-[80vh]">
            <DrawerHeader className="sr-only">
              <DrawerTitle>Notifications</DrawerTitle>
              <DrawerDescription>Your recent notifications</DrawerDescription>
            </DrawerHeader>
            <div className="pb-safe-area">
              <NotificationsList {...listProps} />
            </div>
          </DrawerContent>
        </Drawer>
      )}

      {/* Desktop: Portal dropdown */}
      {!isMobile && typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {open && (
            <motion.div
              ref={menuRef}
              initial={{ opacity: 0, y: -8, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.95 }}
              transition={{
                type: 'spring',
                stiffness: 500,
                damping: 30,
              }}
              style={{
                position: 'fixed',
                top: menuPosition.top,
                right: Math.max(menuPosition.right, 8),
                zIndex: 99999,
              }}
              className="w-80 max-w-[calc(100vw-16px)] rounded-xl border border-border bg-background shadow-xl overflow-hidden"
            >
              <NotificationsList {...listProps} />
            </motion.div>
          )}
        </AnimatePresence>,
        document.body
      )}
    </div>
  );
};