import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { motion } from 'framer-motion';
import { Send, Users, Phone, Video, MoreVertical, Paperclip, X, FileIcon, Image as ImageIcon, Film, Music, FileText, Loader2, Reply as ReplyIcon, Palette, Pin, Sparkles, Timer, Bookmark } from 'lucide-react';
import { useKeyboardVisibility } from '@/hooks/useKeyboardVisibility';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Message } from '@/hooks/useMessages';
import { ChatImage, ChatVideo, ChatFileLink, ChatPartsFile } from './ChatFile';
import { chatFilePath } from '@/lib/chatFilePath';
import { isPartsPath } from '@/lib/fileParts';
import { Progress } from '@/components/ui/progress';
import { useAuth } from '@/contexts/AuthContext';
import { useTypingIndicator } from '@/hooks/useTypingIndicator';
import { useCall } from '@/contexts/CallContext';
import { useChatFileUpload } from '@/hooks/useChatFileUpload';
import { cn } from '@/lib/utils';
import { format, isToday, isYesterday } from 'date-fns';
import { ChatOptionsMenu } from './ChatOptionsMenu';
import { ChatClearanceMenu } from './ChatClearanceMenu';
import { useChatClearance } from '@/hooks/useChatClearance';
import { clearNotice, isExpired, nextExpiryIn } from '@/lib/chatClearance';
import { VoiceRecorder } from './VoiceRecorder';
import { VoiceMessagePlayer } from './VoiceMessagePlayer';
import { CameraCapture } from './CameraCapture';
import { MessageReactionMenu } from './MessageReactionMenu';
import { ScrollToBottomFAB } from './ScrollToBottomFAB';
import { WallpaperPicker, BubbleThemePicker, getWallpaper, getWallpaperClass, getBubbleTheme, getBubbleClasses, type WallpaperId, type BubbleThemeId } from './ChatWallpaper';
import { PinnedMessagesDrawer } from './PinnedMessagesDrawer';
import { ScheduleMessageDialog } from './ScheduleMessageDialog';
import { LinkPreview } from './LinkPreview';
import { renderFormattedMessage, extractFirstUrl } from '@/utils/messageFormatting';
import { playSendSound, playReceiveSound } from '@/utils/chatSounds';
import { toast } from 'sonner';
import { useAIAutoReply } from '@/hooks/useAIAutoReply';
import { TypingBubble } from './TypingBubble';
import { CallLogEntry } from './CallLogEntry';
import { parseCallLog, type CallLog } from '@/lib/callLog';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

interface MessageAreaProps {
  messages: Message[];
  onSendMessage: (content: string) => void | Promise<void>;
  onEditMessage?: (messageId: string, newContent: string) => void;
  onDeleteMessage?: (messageId: string) => void;
  /** Keeps a message when the chat clears itself, or lets it go again. */
  onSaveMessage?: (messageId: string, saved: boolean) => void;
  conversationName: string;
  isGroup?: boolean;
  conversationId: string | null;
  otherUserId?: string | null;
  /** Profile pictures of the people in this chat, by account id. */
  memberAvatars?: Record<string, string>;
  hasOlder?: boolean;
  loadingOlder?: boolean;
  onLoadOlder?: () => void;
}

// Detect if a message content is a file attachment
const FILE_MESSAGE_REGEX = /^\[file:(.+?)\]\((.+?)\)$/;
const isFileMessage = (content: string) => FILE_MESSAGE_REGEX.test(content);
const parseFileMessage = (content: string) => {
  const match = content.match(FILE_MESSAGE_REGEX);
  if (!match) return null;
  return { name: match[1], url: match[2] };
};

// Detect voice message
const VOICE_MESSAGE_REGEX = /^\[voice:(\d+)\]\((.+?)\)$/;
const parseVoiceMessage = (content: string) => {
  const match = content.match(VOICE_MESSAGE_REGEX);
  if (!match) return null;
  return { durationMs: parseInt(match[1]), url: match[2] };
};

const getFileIcon = (name: string) => {
  const ext = name.split('.').pop()?.toLowerCase() || '';
  if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'bmp', 'ico'].includes(ext)) return ImageIcon;
  if (['mp4', 'webm', 'mov', 'avi', 'mkv'].includes(ext)) return Film;
  if (['mp3', 'wav', 'ogg', 'flac', 'aac', 'm4a'].includes(ext)) return Music;
  if (['pdf', 'doc', 'docx', 'txt', 'rtf', 'odt', 'xls', 'xlsx', 'ppt', 'pptx'].includes(ext)) return FileText;
  return FileIcon;
};

const isImageFile = (name: string) => {
  const ext = name.split('.').pop()?.toLowerCase() || '';
  return ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'bmp'].includes(ext);
};

const isVideoFile = (name: string) => {
  const ext = name.split('.').pop()?.toLowerCase() || '';
  return ['mp4', 'webm', 'mov', 'm4v'].includes(ext);
};

const formatFileSize = (bytes: number) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
};

export const MessageArea = ({ messages: allMessages, onSendMessage, onEditMessage, onDeleteMessage, onSaveMessage, conversationName, isGroup, conversationId, otherUserId, memberAvatars, hasOlder, loadingOlder, onLoadOlder }: MessageAreaProps) => {
  const { user } = useAuth();
  // Messages whose time is up vanish here at once; the backend erases them shortly after.
  const { hours: clearHours, setHours: setClearHours } = useChatClearance(conversationId);
  const [clock, setClock] = useState(() => Date.now());
  const messages = useMemo(() => allMessages.filter((m) => !isExpired(m, clearHours, clock)), [allMessages, clearHours, clock]);
  useEffect(() => {
    const wait = nextExpiryIn(allMessages, clearHours, Date.now());
    if (wait === null) return;
    const timer = setTimeout(() => setClock(Date.now()), Math.min(wait + 250, 2_000_000_000));
    return () => clearTimeout(timer);
  }, [allMessages, clearHours, clock]);
  const clearingNotice = clearNotice(clearHours);
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [editContent, setEditContent] = useState('');
  const { startCall: initiateCall, prepareCall } = useCall();
  const warmCall = () => { if (conversationId) prepareCall(conversationId); };
  const [input, setInput] = useState('');
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [replyTo, setReplyTo] = useState<{ id: string; content: string; senderName: string } | null>(null);
  const [reactions, setReactions] = useState<Record<string, string[]>>({});
  const [showScrollFAB, setShowScrollFAB] = useState(false);
  const [wallpaper, setWallpaper] = useState<WallpaperId>('none');
  const [bubbleTheme, setBubbleTheme] = useState<BubbleThemeId>('default');
  const [showPinnedDrawer, setShowPinnedDrawer] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const prevMessageCountRef = useRef(0);
  const lastMessageIdRef = useRef<string | null>(null);
  const prevScrollHeightRef = useRef(0);
  const { typingUsers, sendTypingEvent, stopTyping } = useTypingIndicator(conversationId);
  const { uploading, progress: uploadProgress, uploadFile, uploadFiles, cancelUpload, retryUpload } = useChatFileUpload(conversationId);
  // Messages sent in a burst (a text plus several files) reach the chat in the order they were sent.
  const sendQueue = useRef<Promise<unknown>>(Promise.resolve());
  const sendInOrder = (content: string) => {
    sendQueue.current = sendQueue.current.then(() => onSendMessage(content)).catch(() => {});
  };
  const { generateReply, isGenerating } = useAIAutoReply();
  const isKeyboardOpen = useKeyboardVisibility();

  const currentUserName = user?.user_metadata?.full_name || user?.email || 'Someone';

  // Load wallpaper and bubble theme for this conversation
  useEffect(() => {
    if (conversationId) {
      setWallpaper(getWallpaper(conversationId));
    }
    setBubbleTheme(getBubbleTheme());
  }, [conversationId]);

  const getScrollContainer = useCallback(() => {
    return scrollRef.current?.querySelector('[data-radix-scroll-area-viewport]') as HTMLElement | null;
  }, []);

  const scrollToBottom = useCallback(() => {
    const el = getScrollContainer();
    if (el) el.scrollTop = el.scrollHeight;
  }, [getScrollContainer]);

  const isNearBottom = useCallback(() => {
    const el = getScrollContainer();
    if (!el) return true;
    return el.scrollHeight - el.scrollTop - el.clientHeight < 150;
  }, [getScrollContainer]);

  const handleStartCall = (withVideo: boolean) => {
    if (!conversationId) return;
    initiateCall(conversationId, conversationName, withVideo);
  };

  // Track scroll position for FAB
  useEffect(() => {
    const el = getScrollContainer();
    if (!el) return;
    const handleScroll = () => {
      setShowScrollFAB(!isNearBottom());
    };
    el.addEventListener('scroll', handleScroll, { passive: true });
    return () => el.removeEventListener('scroll', handleScroll);
  }, [getScrollContainer, isNearBottom]);

  // Scroll to bottom on new messages + play sounds
  useEffect(() => {
    const prevCount = prevMessageCountRef.current;
    const newCount = messages.length;
    prevMessageCountRef.current = newCount;

    // Older messages loaded at the top: keep the reader where they were.
    const lastId = messages[newCount - 1]?.id ?? null;
    const lastChanged = lastId !== lastMessageIdRef.current;
    lastMessageIdRef.current = lastId;
    if (prevCount > 0 && !lastChanged) {
      const el = getScrollContainer();
      if (el && newCount > prevCount) {
        const before = prevScrollHeightRef.current;
        requestAnimationFrame(() => { el.scrollTop += el.scrollHeight - before; });
      }
      return;
    }

    if (newCount > prevCount && prevCount > 0) {
      const lastMsg = messages[newCount - 1];
      if (parseCallLog(lastMsg?.content)) {
        // The call itself already made its sounds.
      } else if (lastMsg?.sender_id === user?.id) {
        playSendSound();
      } else {
        playReceiveSound();
      }
    }

    // Always scroll to bottom on initial load or when near bottom
    if (prevCount === 0 || isNearBottom()) {
      // Use requestAnimationFrame + small delay to ensure DOM has rendered
      requestAnimationFrame(() => {
        scrollToBottom();
        // Extra delayed scroll for initial load (scroll area may need time)
        if (prevCount === 0) {
          setTimeout(scrollToBottom, 100);
          setTimeout(scrollToBottom, 300);
        }
      });
    }
  }, [messages, scrollToBottom, isNearBottom, user?.id, getScrollContainer]);

  // Keep the typing dots in view when the reader is already at the bottom.
  const someoneTyping = typingUsers.length > 0;
  useEffect(() => {
    if (someoneTyping && isNearBottom()) requestAnimationFrame(scrollToBottom);
  }, [someoneTyping, isNearBottom, scrollToBottom]);

  // Scroll to bottom when chat input is focused (keyboard opens)
  useEffect(() => {
    const inputEl = inputRef.current;
    if (!inputEl) return;

    const handleFocus = () => {
      scrollToBottom();
      const t1 = setTimeout(scrollToBottom, 150);
      const t2 = setTimeout(scrollToBottom, 350);
      const t3 = setTimeout(scrollToBottom, 600);
      
      const vp = window.visualViewport;
      const onResize = () => scrollToBottom();
      if (vp) {
        vp.addEventListener('resize', onResize);
        setTimeout(() => vp.removeEventListener('resize', onResize), 1000);
      }

      return () => {
        clearTimeout(t1);
        clearTimeout(t2);
        clearTimeout(t3);
        if (vp) vp.removeEventListener('resize', onResize);
      };
    };

    inputEl.addEventListener('focus', handleFocus);
    return () => inputEl.removeEventListener('focus', handleFocus);
  }, [scrollToBottom]);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setInput(e.target.value);
    if (e.target.value.trim()) {
      sendTypingEvent(currentUserName);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    const files = pendingFiles;
    if (files.length > 0) setPendingFiles([]);

    if (input.trim()) {
      stopTyping(currentUserName);
      const messageText = replyTo
        ? `> ${replyTo.senderName}: ${replyTo.content.slice(0, 80)}${replyTo.content.length > 80 ? '…' : ''}\n\n${input}`
        : input;
      sendInOrder(messageText);
      setInput('');
      setReplyTo(null);
    }

    // The durable queue delivers the attachments after upload, even if this screen closes.
    if (files.length > 0) await uploadFiles(files);
  };

  const handleReact = (messageId: string, emoji: string) => {
    setReactions(prev => {
      const existing = prev[messageId] || [];
      if (existing.includes(emoji)) {
        return { ...prev, [messageId]: existing.filter(e => e !== emoji) };
      }
      return { ...prev, [messageId]: [...existing, emoji] };
    });
  };

  const handleReply = (messageId: string, content: string, senderName: string) => {
    setReplyTo({ id: messageId, content, senderName });
    inputRef.current?.focus();
  };

  const handleCopy = (content: string) => {
    navigator.clipboard.writeText(content);
    toast.success('Copied to clipboard');
  };

  const handleEditStart = (messageId: string, currentContent: string) => {
    setEditingMessageId(messageId);
    setEditContent(currentContent);
  };

  const handleEditSave = () => {
    if (editingMessageId && editContent.trim() && onEditMessage) {
      onEditMessage(editingMessageId, editContent.trim());
    }
    setEditingMessageId(null);
    setEditContent('');
  };

  const handleEditCancel = () => {
    setEditingMessageId(null);
    setEditContent('');
  };

  const handleDeleteMessage = (messageId: string) => {
    onDeleteMessage?.(messageId);
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length > 0) {
      setPendingFiles(prev => [...prev, ...files]);
    }
    e.target.value = '';
  };

  const handleCameraCapture = async (file: File) => {
    await uploadFile(file);
  };

  const handleVoiceRecording = async (blob: Blob, durationMs: number) => {
    if (!conversationId || !user) return;
    const file = new File([blob], `voice_${Date.now()}.webm`, { type: blob.type });
    await uploadFile(file, durationMs);
  };

  const removePendingFile = (index: number) => {
    setPendingFiles(prev => prev.filter((_, i) => i !== index));
  };

  const getInitials = (name: string) => {
    return name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);
  };

  const formatMessageDate = (date: Date) => {
    if (isToday(date)) {
      return format(date, 'HH:mm');
    } else if (isYesterday(date)) {
      return `Yesterday ${format(date, 'HH:mm')}`;
    }
    return format(date, 'MMM d, HH:mm');
  };

  // Build grouped messages with date separators
  const groupedMessages: Array<
    | { type: 'date'; label: string }
    | { type: 'call'; message: Message; log: CallLog }
    | { type: 'messages'; sender: any; sender_id: string; messages: Message[] }
  > = [];

  let lastDateKey = '';
  messages.forEach((message, index) => {
    const msgDate = new Date(message.created_at);
    const dateKey = msgDate.toDateString();

    // Insert date separator when the day changes
    if (dateKey !== lastDateKey) {
      let label: string;
      if (isToday(msgDate)) label = 'Today';
      else if (isYesterday(msgDate)) label = 'Yesterday';
      else label = format(msgDate, 'EEEE, MMM d, yyyy');
      groupedMessages.push({ type: 'date', label });
      lastDateKey = dateKey;
    }

    // A past call is its own entry, never part of someone's message group.
    const callLog = message.deleted_at ? null : parseCallLog(message.content);
    if (callLog) {
      groupedMessages.push({ type: 'call', message, log: callLog });
      return;
    }

    const prevMessage = messages[index - 1];
    const isSameSender = prevMessage && prevMessage.sender_id === message.sender_id;
    const isWithinTimeframe = prevMessage &&
      (msgDate.getTime() - new Date(prevMessage.created_at).getTime()) < 60000;
    const isSameDay = prevMessage && new Date(prevMessage.created_at).toDateString() === dateKey;

    if (isSameSender && isWithinTimeframe && isSameDay && !parseCallLog(prevMessage.content)) {
      const lastGroup = groupedMessages[groupedMessages.length - 1];
      if (lastGroup && lastGroup.type === 'messages') {
        lastGroup.messages.push(message);
      }
    } else {
      groupedMessages.push({
        type: 'messages',
        sender: message.sender,
        sender_id: message.sender_id,
        messages: [message],
      });
    }
  });

  const renderMessageContent = (message: Message, isOwn: boolean) => {
    const voiceInfo = parseVoiceMessage(message.content);
    if (voiceInfo) {
      return (
        <VoiceMessagePlayer
          url={voiceInfo.url}
          duration={voiceInfo.durationMs / 1000}
          isOwn={isOwn}
        />
      );
    }

    const fileInfo = parseFileMessage(message.content);
    
    if (fileInfo) {
      const Icon = getFileIcon(fileInfo.name);
      
      // A massive file sent in parts has no single address to show or play: it downloads.
      if (isPartsPath(chatFilePath(fileInfo.url))) {
        return <ChatPartsFile url={fileInfo.url} name={fileInfo.name} isOwn={isOwn} icon={Icon} />;
      }

      if (isImageFile(fileInfo.name)) {
        return <ChatImage url={fileInfo.url} name={fileInfo.name} />;
      }

      if (isVideoFile(fileInfo.name)) {
        return <ChatVideo url={fileInfo.url} name={fileInfo.name} />;
      }

      return <ChatFileLink url={fileInfo.url} name={fileInfo.name} isOwn={isOwn} icon={Icon} />;
    }
    
    // Render formatted text with markdown + link previews
    const firstUrl = extractFirstUrl(message.content);
    return (
      <div>
        <div className="text-sm leading-relaxed whitespace-pre-wrap break-words">
          {renderFormattedMessage(message.content)}
        </div>
        {firstUrl && <LinkPreview url={firstUrl} isOwn={isOwn} />}
      </div>
    );
  };

  const wallpaperClass = getWallpaperClass(wallpaper);
  const bubbleStyles = getBubbleClasses(bubbleTheme);

  return (
    <div className="flex-1 flex flex-col min-h-0">
      {/* Conversation Header - Hidden on mobile since Chat.tsx shows its own */}
      <div className="h-16 px-4 lg:px-6 hidden md:flex items-center justify-between border-b border-border/40 bg-card/50 backdrop-blur-sm shrink-0 gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Avatar className="w-10 h-10 shrink-0">
            {!isGroup && otherUserId && memberAvatars?.[otherUserId] && (
              <AvatarImage src={memberAvatars[otherUserId]} alt="" className="object-cover" />
            )}
            <AvatarFallback className={cn(
              "text-sm font-medium",
              isGroup 
                ? "bg-gradient-to-br from-primary/20 to-accent/20 text-primary"
                : "bg-gradient-to-br from-primary to-accent text-primary-foreground"
            )}>
              {isGroup ? <Users className="w-5 h-5" /> : getInitials(conversationName)}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <h2 className="font-semibold text-foreground truncate">{conversationName}</h2>
            <p className="text-xs text-muted-foreground truncate">
              {isGroup ? 'Group conversation' : 'Direct message'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {/* Wallpaper picker */}
          {conversationId && (
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="ghost" size="icon" className="text-muted-foreground hover:text-foreground">
                  <Palette className="w-4 h-4" />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto max-w-xs" align="end">
                <div className="space-y-4">
                  <WallpaperPicker
                    conversationId={conversationId}
                    currentWallpaper={wallpaper}
                    onSelect={setWallpaper}
                  />
                  <BubbleThemePicker
                    currentTheme={bubbleTheme}
                    onSelect={setBubbleTheme}
                  />
                </div>
              </PopoverContent>
            </Popover>
          )}
          {conversationId && <ChatClearanceMenu hours={clearHours} onChange={setClearHours} />}
          {conversationId && (
            <Button variant="ghost" size="icon" className="text-muted-foreground hover:text-foreground" onClick={() => setShowPinnedDrawer(true)}>
              <Pin className="w-4 h-4" />
            </Button>
          )}
          <Button variant="ghost" size="icon" className="text-muted-foreground hover:text-foreground" onPointerEnter={warmCall} onFocus={warmCall} onClick={() => handleStartCall(false)}>
            <Phone className="w-4 h-4" />
          </Button>
          <Button variant="ghost" size="icon" className="text-muted-foreground hover:text-foreground" onPointerEnter={warmCall} onFocus={warmCall} onClick={() => handleStartCall(true)}>
            <Video className="w-4 h-4" />
          </Button>
          {!isGroup && otherUserId && (
            <ChatOptionsMenu targetUserId={otherUserId} targetUserName={conversationName}>
              <Button variant="ghost" size="icon" className="text-muted-foreground hover:text-foreground">
                <MoreVertical className="w-4 h-4" />
              </Button>
            </ChatOptionsMenu>
          )}
          {(isGroup || !otherUserId) && (
            <Button variant="ghost" size="icon" className="text-muted-foreground hover:text-foreground">
              <MoreVertical className="w-4 h-4" />
            </Button>
          )}
        </div>
      </div>

      {clearingNotice && (
        <div data-testid="clear-notice" className="shrink-0 flex items-center gap-2 px-4 py-1.5 text-xs text-muted-foreground bg-muted/40 border-b border-border/40">
          <Timer className="w-3.5 h-3.5 shrink-0" />
          <span className="min-w-0">{clearingNotice}</span>
        </div>
      )}

      {/* Messages with wallpaper */}
      <div className={cn('flex-1 min-h-0 relative', wallpaperClass)}>
        <ScrollArea className="h-full" ref={scrollRef}>
          <div className="p-3 md:p-6 space-y-4 md:space-y-6">
            {hasOlder && onLoadOlder && (
              <div className="flex justify-center">
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={loadingOlder}
                  onClick={() => {
                    prevScrollHeightRef.current = getScrollContainer()?.scrollHeight ?? 0;
                    onLoadOlder();
                  }}
                >
                  {loadingOlder ? 'Loading…' : 'Load older messages'}
                </Button>
              </div>
            )}
            {groupedMessages.length === 0 ? (
              <div className="flex items-center justify-center h-full min-h-[300px]">
                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.5 }}
                  className="text-center space-y-4"
                >
                  <div className="w-20 h-20 mx-auto rounded-3xl bg-gradient-to-br from-primary/10 to-accent/10 flex items-center justify-center">
                    <Send className="w-8 h-8 text-primary/40 -rotate-45" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-foreground/70 font-medium">Start the conversation</p>
                    <p className="text-muted-foreground text-xs max-w-[200px] mx-auto">
                      Say hello to {conversationName}! Messages are end-to-end private.
                    </p>
                  </div>
                </motion.div>
              </div>
            ) : (
              groupedMessages.map((group, groupIndex) => {
                // Render date separator
                if (group.type === 'date') {
                  return (
                    <div key={`date-${groupIndex}`} className="flex items-center gap-3 py-2">
                      <div className="flex-1 h-px bg-border/40" />
                      <span className="text-[11px] font-medium text-muted-foreground/80 px-2 select-none">
                        {group.label}
                      </span>
                      <div className="flex-1 h-px bg-border/40" />
                    </div>
                  );
                }

                if (group.type === 'call') {
                  return (
                    <CallLogEntry
                      key={group.message.id}
                      log={group.log}
                      fromViewer={group.message.sender_id === user?.id}
                      at={group.message.created_at}
                      onCallBack={() => handleStartCall(group.log.isVideo)}
                    />
                  );
                }

                const isOwn = group.sender_id === user?.id;
                const senderName = group.sender?.full_name || group.sender?.email || 'Unknown';
                const firstMessage = group.messages[0];

                return (
                  <div key={`group-${groupIndex}`} className={cn('flex gap-2 md:gap-3', isOwn && 'flex-row-reverse')}>
                    <Avatar className="w-7 h-7 md:w-8 md:h-8 mt-1 shrink-0">
                      <AvatarImage src={group.sender?.avatar_url} />
                      <AvatarFallback className={cn(
                        "text-xs font-medium",
                        isOwn 
                          ? "bg-gradient-to-br from-primary to-accent text-primary-foreground"
                          : "bg-muted text-muted-foreground"
                      )}>
                        {getInitials(senderName)}
                      </AvatarFallback>
                    </Avatar>
                    <div className={cn('flex flex-col max-w-[80%] md:max-w-[75%] gap-0.5', isOwn && 'items-end')}>
                      <div className={cn('flex items-center gap-2', isOwn && 'flex-row-reverse')}>
                        <span className="text-xs font-medium text-foreground/80">{isOwn ? 'You' : senderName}</span>
                        <span className="text-[10px] text-muted-foreground">
                          {formatMessageDate(new Date(firstMessage.created_at))}
                        </span>
                      </div>
                      {group.messages.map((message: Message) => {
                        const messageReactions = reactions[message.id] || [];
                        const isMessageDeleted = !!message.deleted_at;
                        const isEditing = editingMessageId === message.id;
                        const hasQuote = !isMessageDeleted && message.content.startsWith('> ');
                        const quoteMatch = hasQuote ? message.content.match(/^> (.+?): (.+?)\n\n([\s\S]*)$/) : null;
                        
                        return (
                          <MessageReactionMenu
                            key={message.id}
                            messageId={message.id}
                            messageContent={message.content}
                            senderId={message.sender_id}
                            isOwn={isOwn}
                            isDeleted={isMessageDeleted}
                            onReact={handleReact}
                            onReply={handleReply}
                            onCopy={handleCopy}
                            onEdit={onEditMessage ? handleEditStart : undefined}
                            onDelete={onDeleteMessage ? handleDeleteMessage : undefined}
                            isSaved={!!message.saved_at}
                            onToggleSave={onSaveMessage}
                            senderName={senderName}
                          >
                            <div
                              className={cn(
                                'px-3 py-2 md:px-4 md:py-2.5 rounded-2xl select-none',
                                isMessageDeleted
                                  ? 'bg-muted/30 border border-border/20'
                                  : isOwn
                                    ? cn(bubbleStyles.own, 'rounded-tr-md')
                                    : cn(bubbleStyles.other, 'rounded-tl-md')
                              )}
                            >
                              {isMessageDeleted ? (
                                <p className="text-sm italic text-muted-foreground">This message was deleted</p>
                              ) : isEditing ? (
                                <div className="flex flex-col gap-1.5">
                                  <Input
                                    value={editContent}
                                    onChange={(e) => setEditContent(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') handleEditSave();
                                      if (e.key === 'Escape') handleEditCancel();
                                    }}
                                    className="text-sm h-8 bg-background/50"
                                    autoFocus
                                  />
                                  <div className="flex gap-1 justify-end">
                                    <button onClick={handleEditCancel} className="text-[11px] text-muted-foreground hover:text-foreground px-2 py-0.5">Cancel</button>
                                    <button onClick={handleEditSave} className="text-[11px] text-primary font-medium px-2 py-0.5">Save</button>
                                  </div>
                                </div>
                              ) : (
                                <>
                                  {quoteMatch && (
                                    <div className={cn(
                                      'mb-1.5 px-2 py-1 rounded-lg text-xs border-l-2',
                                      'bg-black/15 border-white/30 opacity-80'
                                    )}>
                                      <span className="font-semibold">{quoteMatch[1]}</span>
                                      <p className="truncate">{quoteMatch[2]}</p>
                                    </div>
                                  )}
                                  {quoteMatch 
                                    ? <div className="text-sm leading-relaxed whitespace-pre-wrap break-words">{renderFormattedMessage(quoteMatch[3])}</div>
                                    : renderMessageContent(message, isOwn)
                                  }
                                  {message.edited_at && (
                                    <p className="text-[10px] text-foreground/40 mt-0.5">(edited)</p>
                                  )}
                                  {message.saved_at && (
                                    <p data-testid="saved-mark" className="flex items-center gap-1 text-[10px] opacity-70 mt-0.5">
                                      <Bookmark className="w-3 h-3 fill-current" /> Saved in chat
                                    </p>
                                  )}
                                </>
                              )}
                            </div>
                            {messageReactions.length > 0 && (
                              <div className={cn('flex gap-0.5 mt-0.5', isOwn ? 'justify-end' : 'justify-start')}>
                                {messageReactions.map((emoji, i) => (
                                  <span
                                    key={i}
                                    className="text-sm bg-card border border-border/50 rounded-full px-1.5 py-0.5 shadow-sm"
                                  >
                                    {emoji}
                                  </span>
                                ))}
                              </div>
                            )}
                          </MessageReactionMenu>
                        );
                      })}
                    </div>
                  </div>
                );
              })
            )}
            <TypingBubble names={typingUsers.map(u => u.username)} avatarUrl={memberAvatars?.[typingUsers[0]?.userId]} showNames={isGroup} />
          </div>
        </ScrollArea>

        {/* Scroll to bottom FAB */}
        <ScrollToBottomFAB
          visible={showScrollFAB}
          onClick={scrollToBottom}
        />
      </div>

      {/* Pinned messages drawer */}
      {conversationId && (
        <PinnedMessagesDrawer
          conversationId={conversationId}
          open={showPinnedDrawer}
          onClose={() => setShowPinnedDrawer(false)}
        />
      )}

      {/* Hidden file input */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        data-testid="chat-file-input"
        className="hidden"
        onChange={handleFileSelect}
      />

      {/* Typing Indicator & Input */}
      <div className="relative border-t border-border/40 bg-card/80 backdrop-blur-xl shrink-0 chat-input-container">
        {/* Reply banner */}
        {replyTo && (
          <div className="px-3 md:px-4 pt-2 flex items-center gap-2">
            <div className="flex-1 flex items-center gap-2 bg-muted/50 rounded-lg px-3 py-2 border-l-2 border-primary">
              <ReplyIcon className="w-3.5 h-3.5 text-primary shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-primary">{replyTo.senderName}</p>
                <p className="text-xs text-muted-foreground truncate">{replyTo.content}</p>
              </div>
              <button onClick={() => setReplyTo(null)} className="shrink-0 text-muted-foreground hover:text-foreground">
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Pending files preview */}
        {pendingFiles.length > 0 && (
          <div className="px-3 md:px-4 pt-2 flex gap-2 flex-wrap">
            {pendingFiles.map((file, i) => {
              const Icon = getFileIcon(file.name);
              return (
                <div key={i} className="flex items-center gap-1.5 bg-muted/60 rounded-lg px-2.5 py-1.5 text-xs max-w-[200px]">
                  <Icon className="w-3.5 h-3.5 shrink-0 text-muted-foreground" />
                  <span className="truncate">{file.name}</span>
                  <span className="text-muted-foreground shrink-0">({formatFileSize(file.size)})</span>
                  <button onClick={() => removePendingFile(i)} className="shrink-0 hover:text-destructive ml-0.5">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
        
        {/* Upload in progress */}
        {uploadProgress && (
          <div className="px-3 md:px-4 pt-2" role="status" data-testid="chat-upload-progress">
            <div className="flex items-center gap-3 rounded-lg bg-muted/60 px-3 py-2">
              <div className="min-w-0 flex-1 space-y-1.5">
                <p className="text-xs text-muted-foreground truncate">
                  Sending {uploadProgress.count === 1 ? '1 file' : `${uploadProgress.count} files`} • {uploadProgress.percent}% • {uploadProgress.note}
                </p>
                <Progress value={uploadProgress.percent} className="h-1.5" />
                <p className="text-[11px] text-muted-foreground">You can leave this screen. Interrupted uploads resume when AuraDesk reopens.</p>
              </div>
              {uploadProgress.failed > 0 && (
                <Button type="button" variant="outline" size="sm" className="shrink-0 h-9" onClick={retryUpload}>Retry</Button>
              )}
              <Button type="button" variant="ghost" size="sm" className="shrink-0 h-9" onClick={cancelUpload}>
                Cancel
              </Button>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="p-2 md:p-4 pb-3 md:pb-4 flex gap-1.5 md:gap-3 items-center safe-area-pb">
          {/* Attachment button */}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Attach files"
            className="h-10 w-10 md:h-11 md:w-11 text-muted-foreground hover:text-foreground touch-manipulation shrink-0 rounded-full"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
          >
            {uploading ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : (
              <Paperclip className="w-5 h-5" />
            )}
          </Button>

          {/* Camera button */}
          <CameraCapture onCapture={handleCameraCapture} disabled={uploading} />

          <Input
            ref={inputRef}
            value={input}
            onChange={handleInputChange}
            placeholder={replyTo ? 'Type a reply...' : 'Message...'}
            className="flex-1 bg-background/80 border-border/50 focus-visible:ring-primary/30 h-10 md:h-11 text-base rounded-full px-4"
          />

          {/* Voice recorder, schedule, or Send button */}
          {input.trim() || pendingFiles.length > 0 ? (
            <div className="flex items-center gap-0.5">
              {conversationId && input.trim() && (
                <ScheduleMessageDialog
                  conversationId={conversationId}
                  messageContent={input}
                  onScheduled={() => setInput('')}
                />
              )}
              <Button 
                type="submit" 
                size="icon"
                aria-label="Send message"
                disabled={!input.trim() && pendingFiles.length === 0}
                className="shrink-0 bg-gradient-to-br from-primary to-primary/80 hover:from-primary/90 hover:to-primary/70 h-10 w-10 md:h-11 md:w-11 touch-manipulation rounded-full"
              >
                <Send className="w-5 h-5" />
              </Button>
            </div>
          ) : (
            <div className="flex items-center gap-0.5">
              {conversationId && messages.length > 0 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className={cn(
                    "h-10 w-10 md:h-11 md:w-11 rounded-full touch-manipulation shrink-0 transition-all",
                    isGenerating 
                      ? "text-primary animate-pulse" 
                      : "text-muted-foreground hover:text-primary hover:bg-primary/10"
                  )}
                  onClick={async () => {
                    if (!conversationId) return;
                    const reply = await generateReply(conversationId);
                    if (reply) {
                      setInput(reply);
                      inputRef.current?.focus();
                    }
                  }}
                  disabled={isGenerating}
                  title="AI Smart Reply"
                >
                  {isGenerating ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    <Sparkles className="w-5 h-5" />
                  )}
                </Button>
              )}
              <VoiceRecorder onRecordingComplete={handleVoiceRecording} disabled={uploading} />
            </div>
          )}
        </form>
      </div>
    </div>
  );
};
