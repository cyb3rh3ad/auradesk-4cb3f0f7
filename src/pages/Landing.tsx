import { Fragment, useEffect, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import {
  ArrowRight,
  Brain,
  Check,
  ChevronDown,
  Download,
  FileSignature,
  FileText,
  Heart,
  Mail,
  MessageSquare,
  Minus,
  Monitor,
  Shield,
  Smartphone,
  Sparkles,
  Users,
  Video,
  Vote,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useAuth } from "@/contexts/AuthContext";
import { useIsMobile } from "@/hooks/use-mobile";
import { AppPreview } from "@/components/landing/AppPreview";
import { UserGuideDownload } from "@/components/landing/UserGuideDownload";
import { AuroraLogo, AuroraLogoHero } from "@/components/icons/AuroraLogo";
import { cn } from "@/lib/utils";
import { usePlanStorage } from "@/hooks/useStorage";
import { AI_ACTION_HELP, aiAllowanceLabel, storageLabel, type Plan } from "@/lib/plans";

const WINDOWS_DOWNLOAD = "https://github.com/cyb3rh3ad/auradesk-4cb3f0f7/releases/latest/download/AuraDesk-Setup.exe";
const CONTACT_EMAIL = "info.auradesk@gmail.com";

const antiFeatures = [
  "No per-seat pricing traps",
  "No enterprise upsell walls",
  "No 47 tabs to find a setting",
  "No mandatory Microsoft account",
];

const uniqueFeatures = [
  {
    icon: Vote,
    title: "Decision Rooms",
    description: "Stop arguing in chat threads. Create anonymous polls, ranked voting, and deadline-driven decisions. Actually move forward.",
    tag: "Teams don't have this",
  },
  {
    icon: FileSignature,
    title: "Verified Promises",
    description: "Digital handshakes with signatures and deadlines. When someone says 'I'll do it by Friday,' make it count.",
    tag: "Teams don't have this",
  },
  {
    icon: Brain,
    title: "AI That Works For You",
    description: "Built-in AI assistant with multiple models. Summarize meetings, draft replies, brainstorm ideas — without a separate subscription.",
    tag: "No API key needed",
  },
];

const coreFeatures = [
  { icon: MessageSquare, title: "Rich Chat", description: "Voice messages, file sharing, reactions, replies, GIFs, formatting, scheduled messages, and a camera built right in." },
  { icon: Video, title: "HD Meetings", description: "Video calls with screen sharing, live transcription, and AI-powered summaries that actually save time." },
  { icon: Users, title: "Teams & Channels", description: "Discord-style text and voice channels, categories, roles. Built for how real teams actually communicate." },
  { icon: FileText, title: "File Storage", description: "Up to 5GB per file. Drag, drop, share. Your files live where your conversations happen." },
  { icon: Shield, title: "Remote Help", description: "One-click remote assistance codes for when someone needs help right now, not in a ticket queue." },
  { icon: Sparkles, title: "Smart Themes", description: "8 chat bubble themes, per-conversation wallpapers, cosmic aesthetics. Make your workspace yours." },
];

const comparisonPoints: { feature: string; auradesk: boolean | string; teams: boolean | string; slack: boolean | string }[] = [
  { feature: "Voice channels", auradesk: true, teams: false, slack: false },
  { feature: "Decision rooms", auradesk: true, teams: false, slack: false },
  { feature: "Verified promises", auradesk: true, teams: false, slack: false },
  { feature: "Built-in AI", auradesk: true, teams: "Paid add-on", slack: "Paid add-on" },
  { feature: "Voice messages", auradesk: true, teams: false, slack: true },
  { feature: "Custom themes", auradesk: true, teams: false, slack: false },
  { feature: "Free tier", auradesk: "Generous", teams: "Limited", slack: "Limited" },
];

const planCards = (storage: Record<Plan, number>) => [
  { name: "Free", price: "€0", desc: "For small teams getting started", features: ["Chat & voice channels", "45-min meetings", storageLabel(storage.free), aiAllowanceLabel("free")], cta: "Get Started Free", popular: false },
  { name: "Advanced", price: "€5", desc: "For teams that need more", features: ["90-min meetings", storageLabel(storage.advanced), aiAllowanceLabel("advanced"), "Priority support"], cta: "Start Trial", popular: true },
  { name: "Professional", price: "€12", desc: "For power users", features: ["Unlimited meetings", storageLabel(storage.professional), aiAllowanceLabel("professional"), "Everything included"], cta: "Start Trial", popular: false },
];

const testimonials = [
  {
    name: "Blaž Germič",
    role: "CEO & Founder",
    content: "We built AuraDesk because we were tired of paying Microsoft for the privilege of being confused by their UI. Communication tools should be simple, powerful, and actually fun to use.",
    avatar: "BG",
  },
  {
    name: "Albina Fela Germič",
    role: "Creative Advisor & Tester",
    content: "Every detail matters. I've tested every feature to make sure AuraDesk doesn't just work — it feels right. No corporate bloat, no dark patterns.",
    avatar: "AG",
  },
];

const navLinks = [
  { id: "features", label: "Features" },
  { id: "compare", label: "Compare" },
  { id: "pricing", label: "Pricing" },
  { id: "team", label: "Team" },
];

const installSteps = {
  ios: ["Open auradesk.lovable.app in Safari", "Tap the Share button (square with arrow)", 'Scroll down and tap "Add to Home Screen"', "Tap Add to install"],
  android: ["Open auradesk.lovable.app in Chrome", "Tap the menu button (three dots)", 'Tap "Install app" or "Add to Home screen"', "Tap Install to confirm"],
};

const Reveal = ({ children, delay = 0, className }: { children: ReactNode; delay?: number; className?: string }) => {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial={reduce ? false : { opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "0px 0px -60px 0px" }}
      transition={{ duration: 0.6, delay, ease: [0.21, 0.47, 0.32, 0.98] }}
    >
      {children}
    </motion.div>
  );
};

const SectionHeading = ({ eyebrow, title, sub }: { eyebrow: string; title: ReactNode; sub: string }) => (
  <Reveal className="mx-auto mb-12 max-w-2xl text-center md:mb-16">
    <p className="lp-eyebrow mb-4">{eyebrow}</p>
    <h2 className="lp-title text-balance text-3xl font-semibold tracking-tight md:text-5xl md:leading-[1.1]">{title}</h2>
    <p className="mt-4 text-pretty text-base text-muted-foreground md:text-lg">{sub}</p>
  </Reveal>
);

const CompareCell = ({ value, ours }: { value: boolean | string; ours?: boolean }) => {
  if (value === true) return <Check className={cn("mx-auto h-5 w-5", ours ? "text-[hsl(var(--cosmic-cyan))]" : "text-muted-foreground/60")} aria-label="Yes" />;
  if (value === false) return <Minus className="mx-auto h-4 w-4 text-muted-foreground/30" aria-label="No" />;
  return <span className={cn("text-xs font-medium", ours ? "text-[hsl(var(--cosmic-cyan))]" : "text-muted-foreground")}>{value}</span>;
};

const Landing = () => {
  const navigate = useNavigate();
  const plans = planCards(usePlanStorage());
  const { user } = useAuth();
  const isMobile = useIsMobile();
  const [install, setInstall] = useState<"ios" | "android" | null>(null);
  const [lastInstall, setLastInstall] = useState<"ios" | "android">("ios");

  // Force dark theme on landing page, restore previous on unmount
  useEffect(() => {
    const root = document.documentElement;
    const themes = ['dark', 'theme-discord-dark', 'theme-midnight', 'theme-forest', 'theme-sunset', 'theme-purple'];
    const previousTheme = themes.find(t => root.classList.contains(t)) || null;
    themes.forEach(t => root.classList.remove(t));
    root.classList.add('dark');
    return () => {
      themes.forEach(t => root.classList.remove(t));
      const saved = localStorage.getItem('auradesk-theme');
      const restore = saved && saved !== 'light' ? saved : previousTheme;
      if (restore) root.classList.add(restore);
    };
  }, []);

  const start = () => navigate(user ? "/dashboard" : "/auth");
  const openInstall = (platform: "ios" | "android") => { setLastInstall(platform); setInstall(platform); };
  const scrollTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });

  const downloadMenu = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" className="h-12 w-full rounded-full border-foreground/15 bg-foreground/5 px-7 text-base font-medium hover:bg-foreground/10 hover:text-foreground sm:w-auto">
          <Download className="h-4 w-4" /> Download app <ChevronDown className="h-4 w-4 text-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="center" className="w-56 rounded-xl">
        <DropdownMenuItem asChild className="cursor-pointer gap-2 py-2.5">
          <a href={WINDOWS_DOWNLOAD} download><Monitor className="h-4 w-4" /> Windows</a>
        </DropdownMenuItem>
        <DropdownMenuItem className="cursor-pointer gap-2 py-2.5" onSelect={() => openInstall("ios")}>
          <Smartphone className="h-4 w-4" /> iPhone &amp; iPad
        </DropdownMenuItem>
        <DropdownMenuItem className="cursor-pointer gap-2 py-2.5" onSelect={() => openInstall("android")}>
          <Smartphone className="h-4 w-4" /> Android
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return (
    <div className="absolute inset-0 overflow-y-auto overflow-x-hidden bg-background font-landing text-foreground antialiased">
      {/* Navigation */}
      <nav className="fixed left-0 right-0 top-0 z-50 border-b border-foreground/[0.06] bg-background/70 backdrop-blur-xl">
        <div className="mx-auto flex w-full h-16 max-w-6xl items-center justify-between gap-2 px-4 sm:px-5 md:px-6">
          <button type="button" onClick={() => scrollTo("top")} className="flex min-w-0 items-center gap-2 sm:gap-2.5" aria-label="AuraDesk, back to top">
            <AuroraLogo size={32} animated={false} />
            <span className="text-lg font-semibold tracking-tight">AuraDesk</span>
          </button>
          <div className="hidden items-center gap-1 md:flex">
            {navLinks.map(link => (
              <button key={link.id} type="button" onClick={() => scrollTo(link.id)} className="rounded-full px-3.5 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground">
                {link.label}
              </button>
            ))}
          </div>
          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button variant="ghost" size="sm" onClick={() => navigate("/auth")} className="rounded-full px-2.5 sm:px-4 text-muted-foreground hover:bg-foreground/5 hover:text-foreground">
                    Sign In
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="bottom" className="max-w-[280px] text-center">
                  <p className="text-xs">Google Sign-In will redirect you to a secure authentication page.</p>
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
            <Button size="sm" onClick={start} className="rounded-full bg-foreground px-4 text-background hover:bg-foreground/90">
              Start free
            </Button>
          </div>
        </div>
      </nav>

      {/* Hero */}
      <section id="top" className="relative overflow-hidden px-5 pb-16 pt-28 md:px-6 md:pb-24 md:pt-36">
        <div className="lp-aurora pointer-events-none absolute inset-x-0 top-0 h-[900px]" />
        <div className="lp-grid pointer-events-none absolute inset-x-0 top-0 h-[900px]" />

        <div className="relative mx-auto w-full max-w-6xl text-center">
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, ease: [0.21, 0.47, 0.32, 0.98] }}>
            <div className="flex justify-center">
              <AuroraLogoHero size={isMobile ? 104 : 136} />
            </div>

            <div className="mt-6 inline-flex items-center gap-2 rounded-full border border-foreground/10 bg-foreground/[0.04] px-4 py-1.5 text-sm text-muted-foreground backdrop-blur">
              <Heart className="h-3.5 w-3.5 text-[hsl(var(--cosmic-pink))]" />
              Built by people who hate corporate bloatware
            </div>

            <h1 className="lp-title mx-auto mt-6 max-w-4xl text-balance text-[2.75rem] font-semibold leading-[1.05] tracking-[-0.035em] sm:text-6xl lg:text-[5.25rem]">
              The all-in-one workspace for <span className="text-cosmic">modern teams</span>
            </h1>

            <p className="mx-auto mt-6 max-w-2xl text-pretty text-lg leading-relaxed text-muted-foreground md:text-xl">
              Chat, calls, meetings, AI and real team decisions — without the enterprise price tag or the 200-page admin guide.
            </p>

            <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Button onClick={start} className="group h-12 w-full rounded-full bg-foreground px-7 text-base font-medium text-background hover:bg-foreground/90 sm:w-auto">
                Start free in browser <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </Button>
              {downloadMenu}
            </div>

            <ul className="mx-auto mt-9 flex max-w-3xl flex-wrap justify-center gap-x-6 gap-y-2.5">
              {antiFeatures.map(text => (
                <li key={text} className="flex items-center gap-1.5 text-sm text-muted-foreground">
                  <X className="h-3.5 w-3.5 text-[hsl(var(--cosmic-pink))]" /> {text}
                </li>
              ))}
            </ul>
          </motion.div>

          {/* Product preview */}
          <motion.div
            className="relative mx-auto mt-14 max-w-5xl md:mt-20"
            initial={{ opacity: 0, y: 40 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.9, delay: 0.2, ease: [0.21, 0.47, 0.32, 0.98] }}
          >
            <div className="lp-frame">
              <AppPreview />
            </div>
            <p className="mt-5 text-sm text-muted-foreground">Go ahead, type a message — this preview is live.</p>
          </motion.div>
        </div>
      </section>

      <div className="lp-hairline mx-auto max-w-6xl" />

      {/* Unique features */}
      <section id="features" className="scroll-mt-20 px-5 py-20 md:px-6 md:py-28">
        <div className="mx-auto w-full max-w-6xl">
          <SectionHeading
            eyebrow="What makes us different"
            title={<>Features your current tool <span className="text-cosmic">doesn't have</span></>}
            sub="We didn't clone Teams. We built what Teams should have been."
          />
          <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
            {uniqueFeatures.map((feature, index) => (
              <Reveal key={feature.title} delay={index * 0.08} className="h-full">
                <article className="lp-card lp-card-hover group flex h-full flex-col overflow-hidden p-7">
                  <div className="pointer-events-none absolute inset-x-0 top-0 h-40 opacity-0 transition-opacity duration-500 group-hover:opacity-100"
                    style={{ background: "radial-gradient(ellipse at 50% 0%, hsl(var(--primary) / 0.22), transparent 70%)" }} />
                  <div className="relative flex items-center justify-between">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-foreground/10 bg-foreground/5">
                      <feature.icon className="h-5 w-5 text-[hsl(var(--cosmic-cyan))]" />
                    </div>
                    <span className="font-mono text-xs text-muted-foreground/60">0{index + 1}</span>
                  </div>
                  <h3 className="relative mt-8 text-xl font-semibold tracking-tight">{feature.title}</h3>
                  <p className="relative mt-2.5 flex-1 leading-relaxed text-muted-foreground">{feature.description}</p>
                  <span className="relative mt-7 inline-flex w-fit items-center rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-medium text-foreground/90">
                    {feature.tag}
                  </span>
                </article>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* Comparison */}
      <section id="compare" className="scroll-mt-20 px-5 py-20 md:px-6 md:py-28">
        <div className="mx-auto w-full max-w-4xl">
          <SectionHeading
            eyebrow="Side by side"
            title={<>Honest <span className="text-cosmic">comparison</span></>}
            sub="No marketing fluff. Here's what you actually get."
          />
          <Reveal>
            <div className="lp-card overflow-hidden">
              <div className="grid grid-cols-[1.25fr_1fr_1fr_1fr] text-sm [&>*]:min-w-0">
                <div className="border-b border-foreground/[0.08] px-4 py-4 text-xs font-medium uppercase tracking-wider text-muted-foreground md:px-6">Feature</div>
                <div className="border-b border-foreground/[0.08] bg-primary/10 px-2 py-4 text-center font-semibold">AuraDesk</div>
                <div className="border-b border-foreground/[0.08] px-2 py-4 text-center text-muted-foreground">MS Teams</div>
                <div className="border-b border-foreground/[0.08] px-2 py-4 text-center text-muted-foreground">Slack</div>
                {comparisonPoints.map((row, i) => {
                  const line = i < comparisonPoints.length - 1 ? "border-b border-foreground/[0.05]" : "";
                  return (
                    <Fragment key={row.feature}>
                      <div className={cn("px-4 py-4 text-foreground/90 md:px-6", line)}>{row.feature}</div>
                      <div className={cn("flex items-center justify-center bg-primary/[0.07] px-2 py-4 text-center", line)}><CompareCell value={row.auradesk} ours /></div>
                      <div className={cn("flex items-center justify-center px-2 py-4 text-center", line)}><CompareCell value={row.teams} /></div>
                      <div className={cn("flex items-center justify-center px-2 py-4 text-center", line)}><CompareCell value={row.slack} /></div>
                    </Fragment>
                  );
                })}
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* Core features */}
      <section className="px-5 py-20 md:px-6 md:py-28">
        <div className="mx-auto w-full max-w-6xl">
          <SectionHeading
            eyebrow="The essentials"
            title={<>Plus everything you'd <span className="text-cosmic">expect</span></>}
            sub="All the essentials, done right."
          />
          <Reveal>
            <div className="lp-card grid grid-cols-1 overflow-hidden sm:grid-cols-2 lg:grid-cols-3">
              {coreFeatures.map(feature => (
                <div key={feature.title} className="group -mb-px -mr-px border-b border-r border-foreground/[0.07] p-7 transition-colors hover:bg-foreground/[0.03] md:p-8">
                  <feature.icon className="h-5 w-5 text-[hsl(var(--cosmic-cyan))] transition-transform duration-300 group-hover:-translate-y-0.5" />
                  <h3 className="mt-5 text-base font-semibold tracking-tight">{feature.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{feature.description}</p>
                </div>
              ))}
            </div>
          </Reveal>
        </div>
      </section>

      {/* Pricing */}
      <section id="pricing" className="scroll-mt-20 px-5 py-20 md:px-6 md:py-28">
        <div className="mx-auto w-full max-w-5xl">
          <SectionHeading
            eyebrow="Pricing"
            title={<>Pricing that <span className="text-cosmic">respects you</span></>}
            sub={'No per-seat surprises. No "contact sales" gates.'}
          />
          <div className="grid grid-cols-1 items-stretch gap-5 md:grid-cols-3">
            {plans.map((plan, i) => (
              <Reveal key={plan.name} delay={i * 0.08} className="h-full">
                <div className={cn("lp-card flex h-full flex-col p-7", plan.popular && "lp-popular")}>
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-medium text-muted-foreground">{plan.name}</h3>
                    {plan.popular && <span className="rounded-full bg-primary px-2.5 py-0.5 text-xs font-medium text-primary-foreground">Popular</span>}
                  </div>
                  <div className="mt-5 flex items-baseline gap-1.5">
                    <span className="text-5xl font-semibold tracking-tight">{plan.price}</span>
                    <span className="text-sm text-muted-foreground">/month</span>
                  </div>
                  <p className="mt-2 text-sm text-muted-foreground">{plan.desc}</p>
                  <div className="lp-hairline my-6" />
                  <ul className="flex-1 space-y-3">
                    {plan.features.map(feature => (
                      <li key={feature} className="flex items-center gap-2.5 text-sm text-foreground/85">
                        <Check className="h-4 w-4 shrink-0 text-[hsl(var(--cosmic-cyan))]" /> {feature}
                      </li>
                    ))}
                  </ul>
                  <Button
                    onClick={() => navigate(user ? "/subscription" : "/auth")}
                    variant={plan.popular ? "default" : "outline"}
                    className={cn("mt-8 h-11 w-full rounded-full font-medium", plan.popular ? "bg-foreground text-background hover:bg-foreground/90" : "border-foreground/15 bg-foreground/5 hover:bg-foreground/10 hover:text-foreground")}
                  >
                    {plan.cta}
                  </Button>
                </div>
              </Reveal>
            ))}
          </div>
          <p className="mx-auto mt-6 max-w-2xl text-center text-sm text-muted-foreground">{AI_ACTION_HELP}</p>
        </div>
      </section>

      {/* Team */}
      <section id="team" className="scroll-mt-20 px-5 py-20 md:px-6 md:py-28">
        <div className="mx-auto w-full max-w-6xl">
          <SectionHeading
            eyebrow="The people behind it"
            title={<>Built by people who <span className="text-cosmic">use it daily</span></>}
            sub="Not a corporate team of 500. Just passionate builders."
          />
          <div className="mx-auto grid max-w-4xl grid-cols-1 gap-5 md:grid-cols-2">
            {testimonials.map((person, index) => (
              <Reveal key={person.name} delay={index * 0.08} className="h-full">
                <figure className="lp-card flex h-full flex-col p-7">
                  <blockquote className="flex-1 text-pretty leading-relaxed text-foreground/85">“{person.content}”</blockquote>
                  <figcaption className="mt-7 flex items-center gap-3 border-t border-foreground/[0.07] pt-5">
                    <div className="flex h-10 w-10 items-center justify-center rounded-full border border-foreground/10 bg-gradient-to-br from-primary/60 to-[hsl(var(--cosmic-cyan)/0.5)] text-sm font-semibold text-primary-foreground">
                      {person.avatar}
                    </div>
                    <div>
                      <p className="text-sm font-medium">{person.name}</p>
                      <p className="text-xs text-muted-foreground">{person.role}</p>
                    </div>
                  </figcaption>
                </figure>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* Final CTA */}
      <section className="px-5 pb-20 md:px-6 md:pb-28">
        <Reveal className="mx-auto w-full max-w-6xl">
          <div className="lp-card relative overflow-hidden px-6 py-16 text-center md:py-24">
            <div className="lp-aurora pointer-events-none absolute inset-0" />
            <div className="lp-grid pointer-events-none absolute inset-0" />
            <div className="relative">
              <h2 className="lp-title mx-auto max-w-3xl text-balance text-3xl font-semibold tracking-tight md:text-6xl md:leading-[1.05]">
                Ready to ditch the <span className="text-cosmic">corporate bloat</span>?
              </h2>
              <p className="mx-auto mt-5 max-w-xl text-pretty text-base text-muted-foreground md:text-lg">
                Join the teams who chose simplicity over complexity. Free forever for small groups.
              </p>
              <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
                <Button onClick={start} className="group h-12 w-full rounded-full bg-foreground px-8 text-base font-medium text-background hover:bg-foreground/90 sm:w-auto">
                  Start Free Now <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                </Button>
                <a href={`mailto:${CONTACT_EMAIL}`} className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full border border-foreground/15 bg-foreground/5 px-7 text-base font-medium transition-colors hover:bg-foreground/10 sm:w-auto">
                  <Mail className="h-4 w-4" /> Get in touch
                </a>
              </div>
              <p className="mt-5 text-sm text-muted-foreground">Have questions? We actually reply to emails.</p>
            </div>
          </div>
        </Reveal>
      </section>

      {/* Footer */}
      <footer className="border-t border-foreground/[0.06] px-5 py-10 md:px-6">
        <div className="mx-auto flex w-full max-w-6xl flex-col items-center justify-between gap-6 md:flex-row">
          <div className="flex items-center gap-3">
            <AuroraLogo size={28} animated={false} />
            <span className="font-semibold tracking-tight">AuraDesk</span>
            <span className="text-sm text-muted-foreground">© 2026 All rights reserved.</span>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-3 text-sm text-muted-foreground">
            <a href={`mailto:${CONTACT_EMAIL}`} className="flex items-center gap-2 transition-colors hover:text-foreground">
              <Mail className="h-4 w-4" /> {CONTACT_EMAIL}
            </a>
            <UserGuideDownload variant="link" />
            <Link to="/terms" className="transition-colors hover:text-foreground">Terms</Link>
            <Link to="/privacy" className="transition-colors hover:text-foreground">Privacy</Link>
          </div>
        </div>
      </footer>

      {/* Install instructions */}
      <Dialog open={install !== null} onOpenChange={open => !open && setInstall(null)}>
        <DialogContent className="sm:max-w-md" aria-describedby="install-description">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Smartphone className="h-5 w-5" /> Install AuraDesk on {lastInstall === "ios" ? "iOS" : "Android"}
            </DialogTitle>
          </DialogHeader>
          <div id="install-description" className="space-y-4 pt-4">
            <p className="text-sm text-muted-foreground">Install as a web app for a native experience.</p>
            <div className="space-y-3">
              {installSteps[lastInstall].map((step, i) => (
                <div key={step} className="flex items-start gap-3">
                  <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-medium text-primary">{i + 1}</div>
                  <p className="text-sm">{step}</p>
                </div>
              ))}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default Landing;
