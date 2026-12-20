import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { CalendarDays, Check, MapPin, Plus, Video, X } from "@/components/icons";
import { cn } from "@/lib/utils";

export type AgendaTone = "yellow" | "gray" | "emerald" | "rose" | "sky";

export interface AgendaItem {
  id: string;
  /** `event` renders a block with a time range; `task` renders a compact row with a check. */
  type: "event" | "task";
  title: string;
  /** Day of the displayed week, 0 = Monday. */
  day: number;
  /** Minutes from midnight. */
  start: number;
  end: number;
  /** Second line on an event block (e.g. "14 sources"). */
  meta?: string;
  location?: string;
  online?: boolean;
  /** Avatar URLs for an event. */
  attendees?: string[];
  done?: boolean;
  /** Pulses the accent bar, for things in progress. */
  live?: boolean;
  tone?: AgendaTone;
  /** Replaces the location/online icon on an event, or the checkbox on a task. */
  icon?: ReactNode;
}

export interface AgendaDraft {
  title: string;
  type: AgendaItem["type"];
  day: number;
  start: number;
  duration: number;
}

export interface TasksEventsTimelineLabels {
  title: string;
  /** Summary under the title for the selected day. */
  summary: (day: { events: number; tasks: number; tasksDone: number }) => string;
  empty: string;
  dayTabs: string;
  add: string;
  closeAdd: string;
  newOn: (date: string) => string;
  event: string;
  task: string;
  eventPlaceholder: string;
  taskPlaceholder: string;
  titleField: string;
  startField: string;
  durationField: string;
  durationOption: (minutes: number) => string;
  submit: string;
  close: string;
  markDone: (title: string) => string;
  markNotDone: (title: string) => string;
  /**
   * Explicit calendar names (Monday first) for locales a browser may lack
   * date data for, e.g. Azerbaijani. Intl is used when omitted.
   */
  calendar?: { weekdaysShort: string[]; weekdaysLong: string[]; monthsShort: string[]; monthsLong: string[] };
}

const defaultTimelineLabels: TasksEventsTimelineLabels = {
  title: "Tasks & Events",
  summary: ({ events, tasks, tasksDone }) => `${events} event${events === 1 ? "" : "s"}, ${tasksDone}/${tasks} tasks`,
  empty: "Nothing planned.",
  dayTabs: "Day of week",
  add: "Add item",
  closeAdd: "Close new item form",
  newOn: (date) => `New on ${date}`,
  event: "Event",
  task: "Task",
  eventPlaceholder: "Event title",
  taskPlaceholder: "What needs doing?",
  titleField: "Title",
  startField: "Start time",
  durationField: "Duration",
  durationOption: (m) => (m < 60 ? `${m} min` : `${m / 60} h`),
  submit: "Add to schedule",
  close: "Close",
  markDone: (title) => `Mark as done: ${title}`,
  markNotDone: (title) => `Mark as not done: ${title}`,
};

export interface TasksEventsTimelineProps {
  items: AgendaItem[];
  labels?: Partial<TasksEventsTimelineLabels>;
  /** BCP 47 locale for day and time formatting. */
  locale?: string;
  /** Visible hour range; widened automatically to fit every item. */
  startHour?: number;
  endHour?: number;
  now?: Date;
  /** Shows the + button. Without it the timeline is read-only. */
  onAdd?: (draft: AgendaDraft) => void;
  /** Called when an item is activated. Without it, tasks toggle their own done state. */
  onItemSelect?: (item: AgendaItem) => void;
  /** Shown in the header icon tile. */
  icon?: ReactNode;
  className?: string;
}

const HOUR_PX = 56;

const TONES: Record<AgendaTone, { card: string; bar: string; text: string }> = {
  yellow: { card: "border-yellow-300/20 bg-yellow-300/[0.07]", bar: "bg-yellow-300", text: "text-yellow-50" },
  gray: { card: "border-white/10 bg-white/[0.04]", bar: "bg-white/45", text: "text-[#ecebe6]" },
  emerald: { card: "border-emerald-400/20 bg-emerald-400/[0.07]", bar: "bg-emerald-400", text: "text-emerald-50" },
  rose: { card: "border-rose-400/20 bg-rose-400/[0.07]", bar: "bg-rose-400", text: "text-rose-50" },
  sky: { card: "border-sky-400/20 bg-sky-400/[0.07]", bar: "bg-sky-400", text: "text-sky-50" },
};

const focusRing =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-yellow-300/80 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0b0b0b]";

function layout(items: AgendaItem[]) {
  const sorted = [...items].sort((a, b) => a.start - b.start || b.end - a.end);
  const laneEnds: number[] = [];
  const placed = sorted.map((it) => {
    let lane = laneEnds.findIndex((e) => e <= it.start);
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(it.end);
    } else {
      laneEnds[lane] = it.end;
    }
    return { it, lane };
  });
  return placed.map((p) => {
    const overlapping = placed.filter((q) => q.it.start < p.it.end && q.it.end > p.it.start);
    return { ...p, cols: Math.max(...overlapping.map((q) => q.lane)) + 1 };
  });
}

/**
 * A one-week agenda: day strip on top, a scrollable hour timeline below,
 * a live "now" line on today, and an optional add form.
 * Data-driven; SideBy uses it on the dashboard for "This week".
 */
export function TasksEventsTimeline({
  items: itemsProp,
  labels: labelsProp,
  locale = "en-US",
  startHour = 8,
  endHour = 19,
  now: nowProp,
  onAdd,
  onItemSelect,
  icon,
  className,
}: TasksEventsTimelineProps) {
  const labels = { ...defaultTimelineLabels, ...labelsProp };
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const reduceMotion = useReducedMotion();
  const [now, setNow] = useState(() => nowProp ?? new Date());
  useEffect(() => {
    if (nowProp) {
      setNow(nowProp);
      return;
    }
    const id = window.setInterval(() => setNow(new Date()), 30000);
    return () => window.clearInterval(id);
  }, [nowProp]);

  const timeFmt = useMemo(() => new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit" }), [locale]);
  const hourFmt = useMemo(() => new Intl.DateTimeFormat(locale, { hour: "numeric" }), [locale]);
  const fmt = (min: number) => timeFmt.format(new Date(2000, 0, 1, Math.floor(min / 60), min % 60));
  const fmtHour = (hr: number) => hourFmt.format(new Date(2000, 0, 1, hr));
  const fmtRange = (start: number, end: number) => `${fmt(start)} – ${fmt(end)}`;

  const todayIndex = (now.getDay() + 6) % 7;
  const weekStart = useMemo(() => {
    const d = new Date(now);
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return d.getTime();
  }, [now]);
  const days = useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) => {
        const d = new Date(weekStart);
        d.setDate(d.getDate() + i);
        return d;
      }),
    [weekStart],
  );

  // Tasks toggle locally when the parent doesn't handle selection.
  const [localDone, setLocalDone] = useState<Record<string, boolean>>({});
  const items = useMemo(
    () => itemsProp.map((i) => (i.id in localDone ? { ...i, done: localDone[i.id] } : i)),
    [itemsProp, localDone],
  );

  // Fit the visible range around everything this week.
  const [fromHour, toHour] = useMemo(() => {
    let lo = startHour;
    let hi = endHour;
    for (const it of items) {
      lo = Math.min(lo, Math.floor(it.start / 60));
      hi = Math.max(hi, Math.ceil(it.end / 60));
    }
    return [Math.max(0, lo), Math.min(24, Math.max(hi, lo + 1))];
  }, [items, startHour, endHour]);

  const [selected, setSelected] = useState(todayIndex);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState({ title: "", type: "event" as AgendaItem["type"], start: 14 * 60, duration: 30 });
  const scrollRef = useRef<HTMLDivElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const dayItems = useMemo(() => items.filter((i) => i.day === selected), [items, selected]);
  const placed = useMemo(() => layout(dayItems), [dayItems]);
  const events = dayItems.filter((i) => i.type === "event").length;
  const tasks = dayItems.filter((i) => i.type === "task");
  const tasksDone = tasks.filter((t) => t.done).length;

  const nowMin = now.getHours() * 60 + now.getMinutes();
  const isToday = selected === todayIndex;
  const showNow = isToday && nowMin >= fromHour * 60 && nowMin <= toHour * 60;
  const hours = Array.from({ length: toHour - fromHour + 1 }, (_, i) => fromHour + i);
  const toY = (min: number) => ((min - fromHour * 60) / 60) * HOUR_PX;

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const first = [...dayItems].sort((a, b) => a.start - b.start)[0];
    const target = first ? toY(first.start) - 16 : showNow ? toY(nowMin) - 70 : 0;
    el.scrollTo({ top: Math.max(target, 0), behavior: reduceMotion ? "auto" : "smooth" });
    // Re-anchor only when the day or the data changes, not every minute.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, dayItems.length, fromHour]);

  useEffect(() => {
    if (!adding) return;
    inputRef.current?.focus();
    const close = (e: MouseEvent) => {
      if (!popRef.current?.contains(e.target as Node)) setAdding(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setAdding(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [adding]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const title = draft.title.trim();
    if (!title || !onAdd) return;
    onAdd({ title, type: draft.type, day: selected, start: draft.start, duration: draft.duration });
    setDraft((d) => ({ ...d, title: "" }));
    setAdding(false);
  };

  const activate = (item: AgendaItem) => {
    if (onItemSelect) onItemSelect(item);
    else if (item.type === "task") setLocalDone((prev) => ({ ...prev, [item.id]: !item.done }));
  };

  const slotOptions = Array.from({ length: (toHour - fromHour) * 2 }, (_, i) => fromHour * 60 + i * 30);
  const selectedDate = days[selected];
  const cal = labels.calendar;
  const wd = (d: Date) => (d.getDay() + 6) % 7;
  const weekdayShort = (d: Date) => (cal ? cal.weekdaysShort[wd(d)] : d.toLocaleDateString(locale, { weekday: "short" }));
  const dayFull = (d: Date) =>
    cal
      ? `${cal.weekdaysLong[wd(d)]}, ${d.getDate()} ${cal.monthsLong[d.getMonth()]}`
      : d.toLocaleDateString(locale, { weekday: "long", month: "long", day: "numeric" });
  const dayHeader = (d: Date) =>
    cal
      ? `${cal.weekdaysLong[wd(d)]}, ${d.getDate()} ${cal.monthsShort[d.getMonth()]}`
      : d.toLocaleDateString(locale, { weekday: "long", month: "short", day: "numeric" });
  const dayCompact = (d: Date) =>
    cal
      ? `${cal.weekdaysShort[wd(d)]}, ${d.getDate()} ${cal.monthsShort[d.getMonth()]}`
      : d.toLocaleDateString(locale, { weekday: "short", month: "short", day: "numeric" });

  return (
    <div
      className={cn(
        "relative w-full rounded-[28px] border border-white/[0.08] bg-white/[0.03] p-5 text-[#ecebe6] shadow-[0_24px_60px_-30px_rgba(0,0,0,.9)]",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-white/10 bg-black/40 text-yellow-300 [&_svg]:h-5 [&_svg]:w-5">
            {icon ?? <CalendarDays aria-hidden="true" />}
          </div>
          <div className="min-w-0">
            <h2 className="font-serif text-xl leading-tight text-[#fdfbf7]">{labels.title}</h2>
            <p className="text-xs leading-5 text-white/55">
              <span className="block truncate first-letter:uppercase">{dayHeader(selectedDate)}</span>
              <span className="block">{labels.summary({ events, tasks: tasks.length, tasksDone })}</span>
            </p>
          </div>
        </div>

        {onAdd && (
          <div ref={popRef} className="relative">
            <motion.button
              type="button"
              whileTap={reduceMotion ? undefined : { scale: 0.92 }}
              onClick={() => setAdding((a) => !a)}
              aria-label={adding ? labels.closeAdd : labels.add}
              aria-expanded={adding}
              className={cn(
                "grid h-9 w-9 place-items-center rounded-xl bg-yellow-300 text-black shadow-[0_6px_16px_-6px_rgba(250,204,21,.6)] transition-colors hover:bg-yellow-200",
                focusRing,
              )}
            >
              <motion.span animate={{ rotate: adding ? 45 : 0 }} transition={{ type: "spring", stiffness: 400, damping: 22 }}>
                <Plus className="h-4 w-4" aria-hidden="true" />
              </motion.span>
            </motion.button>

            <AnimatePresence>
              {adding && (
                <motion.form
                  onSubmit={submit}
                  initial={{ opacity: 0, y: -6, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -6, scale: 0.97 }}
                  transition={{ duration: 0.15 }}
                  style={{ transformOrigin: "top right" }}
                  className="absolute right-0 top-full z-30 mt-2 w-64 rounded-2xl border border-white/10 bg-[#121212] p-3 shadow-[0_12px_40px_-12px_rgba(0,0,0,.8)]"
                >
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-[#fdfbf7]">
                      {labels.newOn(dayCompact(selectedDate))}
                    </p>
                    <button
                      type="button"
                      onClick={() => setAdding(false)}
                      aria-label={labels.close}
                      className={cn("grid h-6 w-6 place-items-center rounded-md text-white/45 hover:bg-white/10 hover:text-white", focusRing)}
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                  <div className="mt-2 flex rounded-lg bg-white/[0.06] p-0.5">
                    {(["event", "task"] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setDraft((d) => ({ ...d, type: t }))}
                        aria-pressed={draft.type === t}
                        className={cn(
                          "relative flex-1 rounded-md py-1 text-xs font-medium transition-colors",
                          draft.type === t ? "text-black" : "text-white/55",
                          focusRing,
                        )}
                      >
                        {draft.type === t && (
                          <motion.span
                            layoutId={`${uid}-type`}
                            className="absolute inset-0 rounded-md bg-yellow-300"
                            transition={{ type: "spring", stiffness: 420, damping: 34 }}
                          />
                        )}
                        <span className="relative">{t === "event" ? labels.event : labels.task}</span>
                      </button>
                    ))}
                  </div>
                  <input
                    ref={inputRef}
                    value={draft.title}
                    onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
                    placeholder={draft.type === "event" ? labels.eventPlaceholder : labels.taskPlaceholder}
                    aria-label={labels.titleField}
                    className="mt-2 h-8 w-full rounded-lg border border-white/10 bg-black/40 px-2.5 text-xs text-white placeholder:text-white/40 focus:border-yellow-300/60 focus:outline-none"
                  />
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <select
                      value={draft.start}
                      onChange={(e) => setDraft((d) => ({ ...d, start: Number(e.target.value) }))}
                      aria-label={labels.startField}
                      className="h-8 rounded-lg border border-white/10 bg-black/40 px-2 text-xs text-white/80 focus:border-yellow-300/60 focus:outline-none"
                    >
                      {slotOptions.map((m) => (
                        <option key={m} value={m}>
                          {fmt(m)}
                        </option>
                      ))}
                    </select>
                    <select
                      value={draft.duration}
                      onChange={(e) => setDraft((d) => ({ ...d, duration: Number(e.target.value) }))}
                      aria-label={labels.durationField}
                      className="h-8 rounded-lg border border-white/10 bg-black/40 px-2 text-xs text-white/80 focus:border-yellow-300/60 focus:outline-none"
                    >
                      {[30, 45, 60, 90].map((m) => (
                        <option key={m} value={m}>
                          {labels.durationOption(m)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <button
                    type="submit"
                    disabled={!draft.title.trim()}
                    className={cn(
                      "mt-3 h-8 w-full rounded-lg bg-yellow-300 text-xs font-semibold text-black transition-colors hover:bg-yellow-200 disabled:cursor-not-allowed disabled:opacity-40",
                      focusRing,
                    )}
                  >
                    {labels.submit}
                  </button>
                </motion.form>
              )}
            </AnimatePresence>
          </div>
        )}
      </div>

      <div role="tablist" aria-label={labels.dayTabs} className="mt-4 grid grid-cols-7 gap-1">
        {days.map((d, i) => {
          const active = i === selected;
          const count = items.filter((it) => it.day === i).length;
          return (
            <button
              key={i}
              type="button"
              role="tab"
              aria-selected={active}
              aria-label={dayFull(d)}
              onClick={() => setSelected(i)}
              className={cn(
                "relative flex flex-col items-center rounded-2xl py-2",
                active ? "bg-yellow-300 shadow-[0_8px_20px_-8px_rgba(250,204,21,.55)]" : "hover:bg-white/[0.05]",
                focusRing,
              )}
            >
              <span className={cn("relative text-[10px] font-medium", active ? "text-black/65" : "text-white/55")}>
                {weekdayShort(d)}
              </span>
              <span
                className={cn(
                  "relative mt-0.5 text-sm font-semibold tabular-nums",
                  active ? "text-black" : i === todayIndex ? "text-yellow-300" : "text-white/85",
                )}
              >
                {d.getDate()}
              </span>
              <span className="relative mt-1 flex h-1 gap-0.5" aria-hidden="true">
                {Array.from({ length: Math.min(count, 3) }, (_, k) => (
                  <span key={k} className={cn("h-1 w-1 rounded-full", active ? "bg-black/50" : "bg-white/30")} />
                ))}
              </span>
            </button>
          );
        })}
      </div>

      <div
        ref={scrollRef}
        role="tabpanel"
        aria-label={dayFull(selectedDate)}
        tabIndex={0}
        className={cn("relative mt-3 h-[260px] overflow-y-auto rounded-2xl border border-white/[0.07] bg-black/30 [scrollbar-width:thin]", focusRing)}
      >
        <div className="relative" style={{ height: (toHour - fromHour) * HOUR_PX + 16 }}>
          {hours.map((hr) => (
            <div key={hr} className="absolute left-0 right-0 flex items-start" style={{ top: toY(hr * 60) + 8 }}>
              <span className="w-12 -translate-y-1/2 pr-2 text-right text-[10px] tabular-nums text-white/55">{fmtHour(hr)}</span>
              <span className="mr-2 h-px flex-1 bg-white/[0.06]" />
            </div>
          ))}

          <AnimatePresence mode="popLayout" initial={false}>
            <motion.div
              key={selected}
              initial={reduceMotion ? false : { opacity: 0, x: 12 }}
              animate={{ opacity: 1, x: 0 }}
              exit={reduceMotion ? undefined : { opacity: 0, x: -12 }}
              transition={{ duration: 0.22 }}
              className="absolute bottom-0 left-12 right-2 top-2"
            >
              {placed.length === 0 && (
                <div className="absolute inset-x-4 top-16 text-center text-xs leading-5 text-white/55">{labels.empty}</div>
              )}
              {placed.map(({ it, lane, cols }, idx) => {
                const top = toY(it.start);
                const height = Math.max(toY(it.end) - top - 3, 28);
                const tone = TONES[it.tone ?? "gray"];
                const past = isToday && it.end <= nowMin;
                const compact = height < 44;
                const interactive = Boolean(onItemSelect) || it.type === "task";
                return (
                  <motion.div
                    key={it.id}
                    initial={reduceMotion ? false : { opacity: 0, y: 6 }}
                    animate={{ opacity: past && it.type === "event" ? 0.75 : 1, y: 0 }}
                    transition={{ duration: 0.25, delay: reduceMotion ? 0 : idx * 0.04 }}
                    className="absolute pr-1"
                    style={{ top, height, left: `${(lane / cols) * 100}%`, width: `${100 / cols}%` }}
                  >
                    {it.type === "event" ? (
                      <button
                        type="button"
                        disabled={!interactive}
                        onClick={() => activate(it)}
                        className={cn(
                          "relative flex h-full w-full flex-col overflow-hidden rounded-xl border pl-3 pr-2 text-left transition-colors enabled:hover:brightness-125",
                          compact ? "justify-center py-1" : "py-1.5",
                          tone.card,
                          focusRing,
                        )}
                      >
                        <span className={cn("absolute bottom-1.5 left-1 top-1.5 w-[3px] rounded-full", tone.bar, it.live && "animate-pulse")} />
                        <span className="flex min-w-0 items-center justify-between gap-2">
                          <span className={cn("truncate text-[12px] font-semibold leading-4", tone.text)}>{it.title}</span>
                          {compact && <span className="shrink-0 text-[10px] tabular-nums text-white/55">{fmt(it.start)}</span>}
                        </span>
                        {!compact && (
                          <span className="mt-auto flex min-w-0 items-center justify-between gap-2">
                            <span className="flex min-w-0 items-center gap-1 text-[10px] text-white/55 [&_svg]:h-3 [&_svg]:w-3 [&_svg]:shrink-0">
                              {it.icon ?? (it.online ? <Video aria-hidden="true" /> : it.location ? <MapPin aria-hidden="true" /> : null)}
                              <span className="truncate tabular-nums">
                                {fmtRange(it.start, it.end)}
                                {it.meta || it.location ? ` · ${it.meta ?? it.location}` : ""}
                              </span>
                            </span>
                            {it.attendees && it.attendees.length > 0 && (
                              <span className="flex shrink-0 -space-x-1.5">
                                {it.attendees.slice(0, 3).map((a) => (
                                  <img key={a} src={a} alt="" className="h-5 w-5 rounded-full object-cover ring-2 ring-[#111]" />
                                ))}
                                {it.attendees.length > 3 && (
                                  <span className="grid h-5 w-5 place-items-center rounded-full bg-white/15 text-[9px] font-medium text-white/80 ring-2 ring-[#111]">
                                    +{it.attendees.length - 3}
                                  </span>
                                )}
                              </span>
                            )}
                          </span>
                        )}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => activate(it)}
                        aria-pressed={onItemSelect ? undefined : Boolean(it.done)}
                        aria-label={onItemSelect ? undefined : it.done ? labels.markNotDone(it.title) : labels.markDone(it.title)}
                        className={cn(
                          "flex h-full w-full items-center gap-2 rounded-xl border border-white/10 bg-[#141414] px-2 text-left transition-colors hover:border-white/20",
                          focusRing,
                        )}
                      >
                        <span
                          className={cn(
                            "grid h-4 w-4 shrink-0 place-items-center rounded-[5px] border transition-colors [&_svg]:h-2.5 [&_svg]:w-2.5",
                            it.icon ? "border-transparent text-white/60" : it.done ? "border-yellow-300 bg-yellow-300 text-black" : "border-white/25",
                          )}
                        >
                          {it.icon ?? (
                            <AnimatePresence>
                              {it.done && (
                                <motion.span
                                  initial={reduceMotion ? false : { scale: 0 }}
                                  animate={{ scale: 1 }}
                                  exit={{ scale: 0 }}
                                  transition={{ type: "spring", stiffness: 500, damping: 25 }}
                                >
                                  <Check strokeWidth={3.5} aria-hidden="true" />
                                </motion.span>
                              )}
                            </AnimatePresence>
                          )}
                        </span>
                        <span
                          className={cn(
                            "min-w-0 flex-1 truncate text-[12px] font-medium",
                            it.done && !it.icon ? "text-white/40 line-through decoration-white/25" : "text-white/85",
                          )}
                        >
                          {it.title}
                        </span>
                        <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", tone.bar)} aria-hidden="true" />
                        <span className="shrink-0 text-[10px] tabular-nums text-white/55">{fmt(it.start)}</span>
                      </button>
                    )}
                  </motion.div>
                );
              })}
            </motion.div>
          </AnimatePresence>

          {showNow && (
            <div className="pointer-events-none absolute left-0 right-0 z-10 flex items-center" style={{ top: toY(nowMin) + 8 }} aria-hidden="true">
              <span className="ml-1 -translate-y-px rounded-md bg-yellow-300 px-1 py-px text-[9px] font-semibold tabular-nums text-black">
                {fmt(nowMin)}
              </span>
              <span className="relative h-px flex-1 bg-yellow-300/80">
                <span className="absolute -left-1 -top-[3px] h-[7px] w-[7px] rounded-full bg-yellow-300" />
                {!reduceMotion && (
                  <motion.span
                    className="absolute -left-1 -top-[3px] h-[7px] w-[7px] rounded-full bg-yellow-300"
                    animate={{ scale: [1, 2.4], opacity: [0.6, 0] }}
                    transition={{ duration: 1.6, repeat: Infinity, ease: "easeOut" }}
                  />
                )}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default TasksEventsTimeline;
