import { useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Send, Mic, Video, Phone, PhoneOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { supabase } from "@/integrations/supabase/client";
import {
  DEMO_LIMITS,
  demoAiAllowed,
  splitDemoSpeaker,
} from "../../../supabase/functions/landing-demo-reply/demo";

const AI_COUNT_KEY = "auradesk-demo-ai-replies";

const aiRepliesSoFar = () => {
  try {
    return Number(sessionStorage.getItem(AI_COUNT_KEY)) || 0;
  } catch {
    return 0;
  }
};

const countAiReply = () => {
  try {
    sessionStorage.setItem(AI_COUNT_KEY, String(aiRepliesSoFar() + 1));
  } catch {
    // Private browsing: the allowance simply isn't remembered.
  }
};

const SPEAKERS = {
  Sarah: { sender: "Sarah Chen", avatar: "SC" },
  Alex: { sender: "Alex Rivera", avatar: "AR" },
} as const;

interface Message {
  id: number;
  sender: string;
  content: string;
  avatar: string;
  time: string;
}

interface Contact {
  id: string;
  name: string;
  avatar: string;
  status: string;
  replies: string[];
}

const contacts: Contact[] = [
  {
    id: "1",
    name: "Sarah Chen",
    avatar: "SC",
    status: "Online",
    replies: [
      "That's awesome! AuraDesk makes collaboration so much easier 🚀",
      "Agreed. Want me to set up a quick call about it?",
      "Perfect, I'll add it to our Decision Room.",
    ],
  },
  {
    id: "2",
    name: "Alex Rivera",
    avatar: "AR",
    status: "Online",
    replies: [
      "Nice — I'll share the link in a minute.",
      "Sounds good. I'll log it as a Promise so we don't forget.",
      "On it 👍",
    ],
  },
  {
    id: "3",
    name: "Team Chat",
    avatar: "TC",
    status: "3 members online",
    replies: [
      "Sarah: Works for me!",
      "Alex: Same here, see you at 3.",
      "Sarah: I'll bring the notes.",
    ],
  },
];

const initialThreads: Record<string, Message[]> = {
  "1": [
    { id: 1, sender: "Sarah Chen", content: "Hey! Have you tried the new AI features?", avatar: "SC", time: "2:34 PM" },
    { id: 2, sender: "You", content: "Not yet! What can it do?", avatar: "ME", time: "2:35 PM" },
    { id: 3, sender: "Sarah Chen", content: "It can summarize meetings, help with code, and even analyze documents!", avatar: "SC", time: "2:36 PM" },
  ],
  "2": [
    { id: 1, sender: "Alex Rivera", content: "The demo is ready", avatar: "AR", time: "1:12 PM" },
    { id: 2, sender: "You", content: "Great, can you walk the team through it?", avatar: "ME", time: "1:15 PM" },
  ],
  "3": [
    { id: 1, sender: "Sarah Chen", content: "Meeting at 3pm", avatar: "SC", time: "11:02 AM" },
    { id: 2, sender: "Alex Rivera", content: "I'll be there.", avatar: "AR", time: "11:05 AM" },
  ],
};

const now = () => new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

const formatSeconds = (s: number) =>
  `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

export const AppPreview = () => {
  const [threads, setThreads] = useState(initialThreads);
  const [inputValue, setInputValue] = useState("");
  const [search, setSearch] = useState("");
  const [activeId, setActiveId] = useState(contacts[0].id);
  const [typingId, setTypingId] = useState<string | null>(null);
  const [call, setCall] = useState<{ kind: "voice" | "video"; seconds: number | null } | null>(null);

  const replyCount = useRef<Record<string, number>>({});
  const alive = useRef(true);
  const listRef = useRef<HTMLDivElement>(null);

  const activeContact = contacts.find((c) => c.id === activeId) ?? contacts[0];
  const messages = threads[activeId] ?? [];

  const visibleContacts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return contacts;
    return contacts.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (threads[c.id] ?? []).some((m) => m.content.toLowerCase().includes(q)),
    );
  }, [search, threads]);

  // Keep the newest message in view without scrolling the page itself.
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length, activeId, typingId]);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  // Ring briefly, then count the call time.
  useEffect(() => {
    if (!call) return;
    const t = window.setTimeout(
      () => setCall((c) => (c ? { ...c, seconds: (c.seconds ?? -1) + 1 } : c)),
      call.seconds === null ? 1500 : 1000,
    );
    return () => window.clearTimeout(t);
  }, [call]);

  const addMessage = (contactId: string, message: Omit<Message, "id">) =>
    setThreads((prev) => {
      const list = prev[contactId] ?? [];
      return { ...prev, [contactId]: [...list, { ...message, id: list.length + 1 }] };
    });

  /** Asks the demo assistant for an answer; null means "use a canned one". */
  const askAi = async (contactId: string, history: Message[]): Promise<string | null> => {
    if (!demoAiAllowed(aiRepliesSoFar())) return null;
    try {
      const { data, error } = await supabase.functions.invoke("landing-demo-reply", {
        body: {
          contact: contactId,
          messages: history.slice(-DEMO_LIMITS.historyMessages).map((m) => ({
            from: m.sender === "You" ? "you" : "them",
            text: m.content.slice(0, DEMO_LIMITS.messageChars),
          })),
        },
      });
      if (error || typeof data?.reply !== "string" || !data.reply) return null;
      countAiReply();
      return data.reply;
    } catch {
      return null;
    }
  };

  const send = async (content: string) => {
    const contact = activeContact;
    const mine: Message = { id: 0, sender: "You", content, avatar: "ME", time: now() };
    const history = [...(threads[contact.id] ?? []), mine];
    addMessage(contact.id, mine);
    setTypingId(contact.id);

    // A real person never answers instantly, so keep a short minimum pause.
    const [aiReply] = await Promise.all([
      askAi(contact.id, history),
      new Promise((resolve) => window.setTimeout(resolve, 900)),
    ]);
    if (!alive.current) return;

    let reply = aiReply;
    if (!reply) {
      const index = replyCount.current[contact.id] ?? 0;
      replyCount.current[contact.id] = index + 1;
      reply = contact.replies[index % contact.replies.length];
    }

    const { speaker, text } = splitDemoSpeaker(reply);
    const who = speaker ? SPEAKERS[speaker] : { sender: contact.name, avatar: contact.avatar };
    const isGroup = contact.id === "3";
    addMessage(contact.id, {
      sender: isGroup && !speaker ? "Sarah Chen" : who.sender,
      avatar: isGroup && !speaker ? "SC" : who.avatar,
      content: text,
      time: now(),
    });
    setTypingId((current) => (current === contact.id ? null : current));
  };

  const handleSend = () => {
    const text = inputValue.trim();
    if (!text || typingId === activeId) return;
    void send(text);
    setInputValue("");
  };

  const selectContact = (id: string) => {
    setActiveId(id);
    setCall(null);
  };

  return (
    <div className="relative">
      <motion.div
        className="mx-auto max-w-5xl overflow-hidden rounded-2xl border border-foreground/10 bg-card/90 text-left backdrop-blur-sm"
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
      >
        {/* App Header */}
        <div className="flex items-center justify-between px-3 py-2.5 sm:px-4 sm:py-3 bg-muted/50 border-b border-border/50">
          <div className="flex items-center gap-2">
            <div className="flex gap-1.5">
              <div className="w-3 h-3 rounded-full bg-foreground/15" />
              <div className="w-3 h-3 rounded-full bg-foreground/15" />
              <div className="w-3 h-3 rounded-full bg-foreground/15" />
            </div>
            <span className="ml-2 sm:ml-4 text-sm font-medium text-muted-foreground">AuraDesk</span>
          </div>
          <div className="flex items-center gap-1 sm:gap-2">
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              aria-label="Start voice call"
              onClick={() => setCall({ kind: "voice", seconds: null })}
            >
              <Phone className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              aria-label="Start video call"
              onClick={() => setCall({ kind: "video", seconds: null })}
            >
              <Video className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* Contact strip for small screens, where the sidebar doesn't fit */}
        <div className="flex gap-2 overflow-x-auto border-b border-border/50 bg-muted/20 px-3 py-2 md:hidden">
          {contacts.map((contact) => (
            <button
              key={contact.id}
              type="button"
              onClick={() => selectContact(contact.id)}
              aria-pressed={activeId === contact.id}
              className={`flex shrink-0 items-center gap-2 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                activeId === contact.id
                  ? "border-primary/40 bg-primary/15 text-foreground"
                  : "border-border/60 text-muted-foreground hover:bg-muted/50"
              }`}
            >
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-gradient-to-br from-violet-500 to-blue-500 text-[9px] text-white">
                {contact.avatar}
              </span>
              {contact.name}
            </button>
          ))}
        </div>

        <div className="flex h-[min(420px,70svh)] md:h-[440px]">
          {/* Sidebar */}
          <div className="hidden w-52 shrink-0 border-r border-border/50 bg-muted/20 md:flex lg:w-64 flex-col">
            <div className="p-3 border-b border-border/50">
              <Input
                placeholder="Search..."
                aria-label="Search conversations"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="h-8 text-sm"
              />
            </div>
            <div className="flex-1 overflow-y-auto">
              {visibleContacts.length === 0 && (
                <p className="px-3 py-6 text-center text-xs text-muted-foreground">No conversations found</p>
              )}
              {visibleContacts.map((contact) => {
                const thread = threads[contact.id] ?? [];
                const last = thread[thread.length - 1];
                return (
                  <button
                    key={contact.id}
                    type="button"
                    className={`flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors ${
                      activeId === contact.id ? "bg-primary/10" : "hover:bg-muted/50"
                    }`}
                    onClick={() => selectContact(contact.id)}
                  >
                    <div className="relative shrink-0">
                      <Avatar className="h-10 w-10">
                        <AvatarFallback className="bg-gradient-to-br from-violet-500 to-blue-500 text-white text-sm">
                          {contact.avatar}
                        </AvatarFallback>
                      </Avatar>
                      <div className="absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-background bg-green-500" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate">{contact.name}</p>
                      <p className="text-xs text-muted-foreground truncate">
                        {typingId === contact.id
                          ? "typing…"
                          : last
                            ? `${last.sender === "You" ? "You: " : ""}${last.content}`
                            : ""}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Chat Area */}
          <div className="relative flex min-w-0 flex-1 flex-col">
            {/* Chat Header */}
            <div className="px-3 py-2.5 sm:px-4 sm:py-3 border-b border-border/50 flex items-center gap-3">
              <Avatar className="h-8 w-8">
                <AvatarFallback className="bg-gradient-to-br from-violet-500 to-blue-500 text-white text-xs">
                  {activeContact.avatar}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <p className="text-sm font-medium truncate">{activeContact.name}</p>
                <p className="text-xs text-green-500 truncate">
                  {typingId === activeContact.id ? "typing…" : activeContact.status}
                </p>
              </div>
            </div>

            {/* Messages */}
            <div ref={listRef} className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-4">
              {messages.map((message) => (
                <motion.div
                  key={`${activeId}-${message.id}`}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className={`flex gap-2 sm:gap-3 ${message.sender === "You" ? "flex-row-reverse" : ""}`}
                >
                  <Avatar className="h-8 w-8 shrink-0">
                    <AvatarFallback
                      className={`text-xs ${
                        message.sender === "You"
                          ? "bg-gradient-to-br from-emerald-500 to-teal-500 text-white"
                          : "bg-gradient-to-br from-violet-500 to-blue-500 text-white"
                      }`}
                    >
                      {message.avatar}
                    </AvatarFallback>
                  </Avatar>
                  <div className={`min-w-0 max-w-[80%] sm:max-w-[70%] ${message.sender === "You" ? "text-right" : ""}`}>
                    <div
                      className={`inline-block break-words px-3 py-2 rounded-2xl text-left text-sm [overflow-wrap:anywhere] ${
                        message.sender === "You" ? "bg-primary text-primary-foreground" : "bg-muted"
                      }`}
                    >
                      {message.content}
                    </div>
                    <p className="text-xs text-muted-foreground mt-1">{message.time}</p>
                  </div>
                </motion.div>
              ))}
              {typingId === activeId && (
                <div className="flex items-center gap-2 sm:gap-3" aria-label={`${activeContact.name} is typing`}>
                  <Avatar className="h-8 w-8 shrink-0">
                    <AvatarFallback className="bg-gradient-to-br from-violet-500 to-blue-500 text-white text-xs">
                      {activeContact.avatar}
                    </AvatarFallback>
                  </Avatar>
                  <div className="flex gap-1 rounded-2xl bg-muted px-3 py-3">
                    {[0, 1, 2].map((i) => (
                      <span
                        key={i}
                        className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted-foreground/70"
                        style={{ animationDelay: `${i * 120}ms` }}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Input */}
            <div className="p-3 sm:p-4 border-t border-border/50">
              <div className="flex items-center gap-1.5 sm:gap-2">
                <Input
                  placeholder="Type a message..."
                  aria-label="Type a message"
                  value={inputValue}
                  onChange={(e) => setInputValue(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleSend()}
                  maxLength={DEMO_LIMITS.messageChars}
                  className="min-w-0 flex-1"
                />
                <Button
                  variant="ghost"
                  size="icon"
                  className="shrink-0"
                  aria-label="Send voice message"
                  onClick={() => typingId !== activeId && void send("🎤 Voice message · 0:04")}
                >
                  <Mic className="h-4 w-4" />
                </Button>
                <Button size="icon" className="shrink-0" aria-label="Send message" onClick={handleSend}>
                  <Send className="h-4 w-4" />
                </Button>
              </div>
            </div>

            {/* Demo call */}
            <AnimatePresence>
              {call && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-4 bg-background/90 p-4 text-center backdrop-blur-md"
                >
                  <Avatar className={`h-20 w-20 ${call.seconds === null ? "animate-pulse" : ""}`}>
                    <AvatarFallback className="bg-gradient-to-br from-violet-500 to-blue-500 text-white text-xl">
                      {activeContact.avatar}
                    </AvatarFallback>
                  </Avatar>
                  <div>
                    <p className="text-base font-medium">{activeContact.name}</p>
                    <p className="text-sm text-muted-foreground" role="status">
                      {call.seconds === null
                        ? `${call.kind === "video" ? "Video calling" : "Calling"}…`
                        : `${call.kind === "video" ? "Video call" : "Voice call"} · ${formatSeconds(call.seconds)}`}
                    </p>
                  </div>
                  <Button variant="destructive" className="rounded-full" onClick={() => setCall(null)}>
                    <PhoneOff className="mr-2 h-4 w-4" />
                    End call
                  </Button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </motion.div>
    </div>
  );
};
