import { useEffect, useRef, useState, type FocusEvent } from 'react';
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from 'motion/react';
import {
  Bell,
  BellOff,
  Calendar,
  CreditCard,
  MessageCircle,
  ShieldCheck,
  type LucideIcon,
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const MotionCard = motion.create(Card);

export interface NotificationItem {
  id?: string | number;
  app: string;
  title: string;
  message: string;
  icon: LucideIcon;
  tone: 'forest' | 'teal' | 'orange' | 'red';
  arrivedAt?: number;
  unread?: boolean;
  statusLabel?: string;
}

export interface NotificationStackCardProps {
  notifications?: NotificationItem[];
  interval?: number;
  title?: string;
  autoCycle?: boolean;
  compact?: boolean;
}

interface FeedEntry {
  id: number;
  item: number;
  arrivedAt: number;
  unread: boolean;
}

const defaultNotifications: NotificationItem[] = [
  {
    app: 'WhatsApp',
    title: 'GK-2026-0002.pdf',
    message: 'Tax Invoice delivered',
    icon: MessageCircle,
    tone: 'teal',
  },
  {
    app: 'Reminder',
    title: '5-Min Stock Check',
    message: 'Monitoring low-stock items',
    icon: Calendar,
    tone: 'orange',
  },
  {
    app: 'Security',
    title: 'Backup Ready',
    message: 'All records safely stored',
    icon: ShieldCheck,
    tone: 'forest',
  },
  {
    app: 'Billing',
    title: 'Payment Received',
    message: 'Cash invoice marked paid',
    icon: CreditCard,
    tone: 'teal',
  },
];

const TONE_ICON: Record<NotificationItem['tone'], string> = {
  forest: 'from-[#1a5d45] to-[#2c8a68]',
  teal: 'from-emerald-600 to-teal-500',
  orange: 'from-[#c47919] to-[#e5ad4d]',
  red: 'from-[#9e2a2b] to-[#c44545]',
};

const MAX_FEED = 5;
const PEEK_COUNT = 3;
const CARD_HEIGHT = 82;
const LIST_GAP = 8;
const PEEK_Y = 10;
const PEEK_SCALE = 0.045;
const DISMISS_OFFSET = 90;
const DISMISS_VELOCITY = 500;
const spring = { type: 'spring', stiffness: 380, damping: 32 } as const;
const tween = { duration: 0.2, ease: 'easeOut' } as const;

function timeAgo(from: number, now: number) {
  const seconds = Math.max(0, Math.round((now - from) / 1000));
  if (seconds < 5) return 'now';
  if (seconds < 60) return `${seconds}s ago`;
  const mins = Math.floor(seconds / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

interface NotificationCardProps {
  item: NotificationItem;
  entry: FeedEntry;
  position: number;
  expanded: boolean;
  reduce: boolean;
  now: number;
  onDismiss: () => void;
}

function NotificationCard({
  item,
  entry,
  position,
  expanded,
  reduce,
  now,
  onDismiss,
}: NotificationCardProps) {
  const [exitX, setExitX] = useState(0);
  const x = useMotionValue(0);
  const dragOpacity = useTransform(x, [-160, 0, 160], [0, 1, 0]);

  const isFront = position === 0;
  const interactive = expanded || isFront;
  const hidden = !expanded && position >= PEEK_COUNT;
  const Icon = item.icon;

  const target = expanded
    ? { y: position * (CARD_HEIGHT + LIST_GAP), scale: 1 }
    : { y: position * PEEK_Y, scale: 1 - position * PEEK_SCALE };

  return (
    <MotionCard
      initial={
        reduce
          ? { opacity: 0 }
          : { opacity: 0, y: -CARD_HEIGHT / 2, scale: 0.92 }
      }
      animate={{ ...target, opacity: hidden ? 0 : 1 }}
      exit={
        exitX !== 0
          ? { x: exitX, opacity: 0, transition: { duration: 0.25 } }
          : {
              opacity: 0,
              scale: 0.9,
              transition: reduce
                ? tween
                : { duration: 0.2, delay: position * 0.04 },
            }
      }
      transition={reduce ? tween : spring}
      style={{ x, zIndex: MAX_FEED + 1 - position, height: CARD_HEIGHT }}
      drag={interactive ? 'x' : false}
      dragSnapToOrigin
      dragMomentum={false}
      onDragEnd={(_, info) => {
        if (
          Math.abs(info.offset.x) > DISMISS_OFFSET ||
          Math.abs(info.velocity.x) > DISMISS_VELOCITY
        ) {
          setExitX(info.offset.x < 0 ? -420 : 420);
          onDismiss();
        }
      }}
      inert={!interactive}
      className={cn(
        'absolute inset-x-0 top-0 origin-bottom rounded-2xl border-slate-200 bg-slate-50/95 p-0 shadow-sm backdrop-blur will-change-transform',
        interactive
          ? 'cursor-grab touch-pan-y active:cursor-grabbing'
          : 'pointer-events-none'
      )}
    >
      <motion.div style={{ opacity: dragOpacity }} className="h-full">
        <motion.div
          animate={{ opacity: expanded || isFront ? 1 : 0.6 }}
          transition={tween}
          className="h-full"
        >
          <CardContent className="flex h-full items-center gap-3 p-3.5">
            <motion.div
              initial={reduce ? false : { scale: 0.5, rotate: -16 }}
              animate={{ scale: 1, rotate: 0 }}
              transition={{ type: 'spring', stiffness: 500, damping: 18, delay: 0.08 }}
              className={cn(
                'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-linear-to-br text-white shadow-xs ring-1 ring-white/20 ring-inset',
                TONE_ICON[item.tone]
              )}
            >
              <Icon className="h-5 w-5" aria-hidden />
            </motion.div>

            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  {item.app}
                </span>
                <span className="flex shrink-0 items-center gap-1.5 text-[10px] font-medium text-slate-500 tabular-nums">
                  {timeAgo(entry.arrivedAt, now)}
                  {entry.unread && (
                    <span className="relative flex h-2 w-2">
                      <span
                        className={cn(
                          'absolute inline-flex h-full w-full rounded-full opacity-60 motion-safe:animate-ping',
                          item.tone === 'red' ? 'bg-rose-500' : 'bg-amber-500'
                        )}
                      />
                      <span
                        className={cn(
                          'relative inline-flex h-2 w-2 rounded-full',
                          item.tone === 'red' ? 'bg-rose-600' : 'bg-amber-600'
                        )}
                      />
                      <span className="sr-only">Unread</span>
                    </span>
                  )}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <p className="truncate text-xs font-bold text-slate-900">{item.title}</p>
                {item.statusLabel && (
                  <span
                    className={cn(
                      'shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ring-1 ring-inset',
                      item.tone === 'red'
                        ? 'bg-rose-50 text-rose-700 ring-rose-200'
                        : item.tone === 'orange'
                          ? 'bg-amber-50 text-amber-800 ring-amber-200'
                          : 'bg-emerald-50 text-emerald-700 ring-emerald-200'
                    )}
                  >
                    {item.statusLabel}
                  </span>
                )}
              </div>
              <p className="truncate text-[11px] text-slate-500">{item.message}</p>
            </div>
          </CardContent>
        </motion.div>
      </motion.div>
    </MotionCard>
  );
}

export function NotificationStackCard({
  notifications = defaultNotifications,
  interval = 4000,
  title = 'Recent Alerts',
  autoCycle = true,
  compact = false,
}: NotificationStackCardProps) {
  const reduce = useReducedMotion() ?? false;
  const count = notifications.length;

  const nextId = useRef(100);
  const cursor = useRef(PEEK_COUNT % Math.max(count, 1));

  const [now, setNow] = useState(() => Date.now());
  const [expanded, setExpanded] = useState(false);

  const buildFeed = (list: NotificationItem[]): FeedEntry[] =>
    list.slice(0, MAX_FEED).map((n, i) => ({
      id: typeof n.id === 'number' ? n.id : i,
      item: i,
      arrivedAt: n.arrivedAt ?? Date.now() - i * 90000,
      unread: n.unread ?? i < 2,
    }));

  const [feed, setFeed] = useState<FeedEntry[]>(() => buildFeed(notifications));

  // Keep feed synced whenever live D1 notifications update
  useEffect(() => {
    setNow(Date.now());
    setFeed(buildFeed(notifications));
  }, [notifications]);

  // Optional auto-cycle only for standalone demo mode
  useEffect(() => {
    if (!autoCycle || expanded || count === 0) return;
    const timer = setInterval(() => {
      const arrivedAt = Date.now();
      const entry: FeedEntry = {
        id: nextId.current++,
        item: cursor.current,
        arrivedAt,
        unread: true,
      };
      cursor.current = (cursor.current + 1) % count;
      setNow(arrivedAt);
      setFeed((current) => [entry, ...current].slice(0, MAX_FEED));
    }, interval);
    return () => clearInterval(timer);
  }, [autoCycle, expanded, count, interval]);

  const expand = () => {
    if (feed.length === 0) return;
    setExpanded(true);
    setNow(Date.now());
    setFeed((current) => current.map((entry) => ({ ...entry, unread: false })));
  };

  const toggleExpand = () => {
    if (feed.length === 0) return;
    setExpanded((prev) => {
      const next = !prev;
      if (next) {
        setNow(Date.now());
        setFeed((current) => current.map((entry) => ({ ...entry, unread: false })));
      }
      return next;
    });
  };

  const handleBlur = (event: FocusEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setExpanded(false);
    }
  };

  const dismiss = (id: number) =>
    setFeed((current) => current.filter((entry) => entry.id !== id));

  const unreadCount = feed.filter((entry) => entry.unread).length;
  const peeking = Math.min(feed.length, PEEK_COUNT);
  const height =
    feed.length === 0
      ? CARD_HEIGHT
      : expanded
        ? feed.length * (CARD_HEIGHT + LIST_GAP) - LIST_GAP
        : CARD_HEIGHT + Math.max(0, peeking - 1) * PEEK_Y;

  return (
    <div className={cn('flex w-full flex-col gap-2.5', !compact && 'max-w-sm p-4')}>
      <div className="flex items-center justify-between px-0.5">
        <div className="flex items-center gap-2">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            {title}
          </p>
          <Badge className="tabular-nums">
            {unreadCount > 0 ? `${unreadCount} new` : `${feed.length}`}
          </Badge>
        </div>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setFeed([])}
          disabled={feed.length === 0}
          className="px-2 py-0.5 text-[11px] text-slate-500 hover:text-slate-900"
        >
          Clear
        </Button>
      </div>

      <motion.div
        role="region"
        aria-label={title}
        tabIndex={0}
        onClick={toggleExpand}
        onMouseEnter={expand}
        onMouseLeave={() => setExpanded(false)}
        onFocus={expand}
        onBlur={handleBlur}
        initial={false}
        animate={{ height }}
        transition={reduce ? tween : spring}
        className="relative rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
      >
        <AnimatePresence initial={false}>
          {feed.map((entry, position) => {
            const item = notifications[entry.item];
            if (!item) return null;
            return (
              <NotificationCard
                key={entry.id}
                item={item}
                entry={entry}
                position={position}
                expanded={expanded}
                reduce={reduce}
                now={now}
                onDismiss={() => dismiss(entry.id)}
              />
            );
          })}
        </AnimatePresence>

        <AnimatePresence>
          {feed.length === 0 && (
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={tween}
              className="absolute inset-0 flex items-center justify-center gap-2 rounded-2xl border border-dashed border-slate-300 bg-slate-50 text-xs font-medium text-slate-500"
            >
              <BellOff className="h-4 w-4" aria-hidden />
              All caught up
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
      {feed.length > 1 && !expanded && (
        <p className="text-center text-[10px] font-medium text-slate-400">
          Hover or tap stack to view all · swipe to dismiss
        </p>
      )}
    </div>
  );
}

export default NotificationStackCard;
