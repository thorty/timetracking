import { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Pencil, Play, Plus, Square, Trash2 } from 'lucide-react';
import { api } from '@/lib/api';
import {
  MAX_DAY_MS,
  addDays,
  dayKey,
  formatDuration,
  isWeekend,
  netWorkMs,
  startOfWeek,
  summarizeWeek,
  targetReachedAt,
} from '@/lib/workingtime';
import type { DaySummary } from '@/lib/workingtime';
import type { WorkBooking, Worktime } from '@/types';
import { useToast } from '@/context/ToastContext';
import BookingForm from '@/components/worktime/BookingForm';
import ProgressBar from '@/components/worktime/ProgressBar';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import Card from '@/components/ui/Card';
import styles from '@/components/worktime/worktime.module.css';

const time = (value: string | number) =>
  new Date(value).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

const dayLabel = (date: Date) =>
  date.toLocaleDateString('en-GB', { weekday: 'long', day: '2-digit', month: '2-digit' });

const localTimeInput = (date: Date) =>
  `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;

export default function WorkingtimePage() {
  const { showToast } = useToast();
  const [now, setNow] = useState(() => Date.now());
  const [weekOffset, setWeekOffset] = useState(0);
  const [showWeekend, setShowWeekend] = useState(false);
  const [earlyStartOpen, setEarlyStartOpen] = useState(false);
  const [earlyStartTime, setEarlyStartTime] = useState('');
  const [editing, setEditing] = useState<{ key: string; booking: WorkBooking | null } | null>(null);
  const [weeks, setWeeks] = useState<Record<string, Worktime>>({});
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  const today = new Date(now);
  const currentKey = dayKey(startOfWeek(today));
  const selectedStart = addDays(startOfWeek(today), weekOffset * 7);
  const selectedKey = dayKey(selectedStart);

  const load = useCallback(async () => {
    try {
      const keys = [...new Set([currentKey, selectedKey])];
      const data = await Promise.all(keys.map((key) => api.worktime.get(new Date(`${key}T00:00`))));
      setWeeks(Object.fromEntries(keys.map((key, index) => [key, data[index]])));
      setLoadFailed(false);
    } catch (error) {
      console.error('Failed to load workingtime:', error);
      setLoadFailed(true);
    }
  }, [currentKey, selectedKey]);

  // The server holds all times; the browser only redraws and resyncs after being hidden or closed.
  useEffect(() => {
    load();
    const tick = setInterval(() => setNow(Date.now()), 5_000);
    const sync = setInterval(load, 30_000);
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      setNow(Date.now());
      load();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(tick);
      clearInterval(sync);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [load]);

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await action();
      setEditing(null);
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Action failed', 'error');
    } finally {
      setNow(Date.now());
      await load();
      setBusy(false);
    }
  };

  const current = weeks[currentKey];
  if (!current) {
    return (
      <div className={styles.page}>
        <h1 className={styles.title}>Workingtime</h1>
        <p role="status">{loadFailed ? 'Could not load your bookings. Retrying…' : 'Loading…'}</p>
      </div>
    );
  }

  const summarize = (weekStart: Date, data: Worktime) =>
    summarizeWeek(weekStart, data.bookings, data.absences, data.weekly_hours, now);
  const week = summarize(startOfWeek(today), current);
  const todayDay = week.days.find((day) => day.key === dayKey(today))!;
  const selected = weeks[selectedKey] && summarize(selectedStart, weeks[selectedKey]);
  const { running } = current;
  const runningEarlier = running && dayKey(new Date(running.start)) !== todayDay.key ? running : null;
  const reachedAt = targetReachedAt(todayDay.bookings, now, week.dailyMs);

  const todayStatus = () => {
    if (todayDay.absent) return 'Marked as absent';
    if (!todayDay.targetMs) return 'Weekend – no daily target';
    if (todayDay.totalMs >= todayDay.targetMs) return 'Daily target reached';
    if (reachedAt) return `Target reached at ${time(reachedAt)}`;
    return `${formatDuration(todayDay.targetMs - todayDay.totalMs)} remaining`;
  };

  const absentButton = (day: DaySummary) =>
    !isWeekend(day.date) && (
      <Button
        size="sm"
        variant={day.absent ? 'secondary' : 'outline'}
        aria-pressed={day.absent}
        disabled={busy || day.bookings.length > 0}
        onClick={() => run(() => api.worktime.setAbsent(day.date, !day.absent))}
      >
        Absent
      </Button>
    );

  const limitWarning = (ms: number) =>
    ms >= MAX_DAY_MS && (
      <p className={styles.warning} role="alert">
        10 h maximum daily working time reached.
      </p>
    );

  return (
    <div className={styles.page}>
      <h1 className={styles.title}>Workingtime</h1>
      {loadFailed && <p className={styles.warning} role="alert">Connection lost – data may be outdated.</p>}

      <div className={styles.top}>
        <Card className={styles.card}>
          <h2>This week</h2>
          <span className={styles.total}>{formatDuration(week.totalMs)}</span>
          <ProgressBar label="Weekly progress" valueMs={week.totalMs} maxMs={week.targetMs} variant="week" />
          <p className={styles.muted}>
            Goal {formatDuration(week.targetMs)}
            {week.totalMs < week.targetMs
              ? ` · ${formatDuration(week.targetMs - week.totalMs)} remaining`
              : ' · reached'}
          </p>
        </Card>

        <Card className={styles.card}>
          <h2>Today · {dayLabel(today)}</h2>
          <span className={styles.total}>{formatDuration(todayDay.totalMs)}</span>
          <ProgressBar label="Today's progress" valueMs={todayDay.totalMs} maxMs={week.dailyMs} variant="day" />
          <p className={styles.muted}>{todayStatus()}</p>
          {runningEarlier && (
            <p className={styles.warning} role="alert">
              Still running since {dayLabel(new Date(runningEarlier.start))}, {time(runningEarlier.start)}. It counts
              towards that day.
            </p>
          )}
          {limitWarning(runningEarlier ? netWorkMs([runningEarlier], now) : todayDay.totalMs)}
          <div className={`${styles.actions} ${styles.todayActions}`}>
            {running ? (
              <Button variant="destructive" disabled={busy} onClick={() => run(api.worktime.stop)}>
                <Square size={16} /> Stop
              </Button>
            ) : (
              <>
                <Button disabled={busy || todayDay.absent} onClick={() => run(api.worktime.start)}>
                  <Play size={16} /> Start
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy || todayDay.absent}
                  onClick={() => {
                    setEarlyStartTime(localTimeInput(new Date()));
                    setEarlyStartOpen(true);
                  }}
                >
                  Already started?
                </Button>
              </>
            )}
            {absentButton(todayDay)}
          </div>
          {earlyStartOpen && !running && (
            <form
              className={styles.form}
              onSubmit={(event) => {
                event.preventDefault();
                const [hours, minutes] = earlyStartTime.split(':').map(Number);
                const start = new Date(today);
                start.setHours(hours, minutes, 0, 0);
                void run(async () => {
                  await api.worktime.saveBooking(null, start, null);
                  setEarlyStartOpen(false);
                });
              }}
            >
              <Input
                type="time"
                label="Start time today"
                value={earlyStartTime}
                max={localTimeInput(today)}
                onChange={(event) => setEarlyStartTime(event.target.value)}
                required
                disabled={busy}
              />
              <Button type="submit" size="sm" disabled={busy || todayDay.absent}>
                Start from this time
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => setEarlyStartOpen(false)}
              >
                Cancel
              </Button>
            </form>
          )}
        </Card>
      </div>

      <div className={styles.row}>
        <div className={styles.actions}>
          <Button size="sm" variant="outline" aria-label="Previous week" onClick={() => setWeekOffset(weekOffset - 1)}>
            <ChevronLeft size={16} />
          </Button>
          <Button size="sm" variant="outline" aria-label="Next week" onClick={() => setWeekOffset(weekOffset + 1)}>
            <ChevronRight size={16} />
          </Button>
          {weekOffset !== 0 && (
            <Button size="sm" variant="ghost" onClick={() => setWeekOffset(0)}>Current week</Button>
          )}
        </div>
        <strong>
          Week of {selectedStart.toLocaleDateString('en-GB')}
          {selected && ` · ${formatDuration(selected.totalMs)}`}
        </strong>
        <Button size="sm" variant="ghost" aria-pressed={showWeekend} onClick={() => setShowWeekend(!showWeekend)}>
          {showWeekend ? 'Hide weekend' : 'Show weekend'}
        </Button>
      </div>

      {selected?.days
        .filter((day) => showWeekend || !isWeekend(day.date) || day.bookings.length > 0)
        .map((day) => (
          <Card key={day.key} className={styles.card}>
            <div className={styles.row}>
              <h3>{dayLabel(day.date)}</h3>
              <span>
                {day.absent && 'Absent · '}
                {formatDuration(day.totalMs)}
              </span>
            </div>
            <ProgressBar
              label={`Progress ${dayLabel(day.date)}`}
              valueMs={day.totalMs}
              maxMs={selected.dailyMs}
              variant="day"
            />
            {limitWarning(day.totalMs)}

            <ul className={styles.bookings}>
              {day.bookings.map((booking) => (
                <li key={booking.id} className={styles.row}>
                  <span>
                    {time(booking.start)} – {booking.end ? time(booking.end) : 'running'}
                    {booking.end && dayKey(new Date(booking.end)) !== day.key && ' (next day or later)'}
                  </span>
                  <span className={styles.actions}>
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`Edit booking from ${time(booking.start)}`}
                      onClick={() => setEditing({ key: day.key, booking })}
                    >
                      <Pencil size={16} />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`Delete booking from ${time(booking.start)}`}
                      disabled={busy}
                      onClick={() => {
                        if (window.confirm('Delete this booking?')) {
                          run(() => api.worktime.deleteBooking(booking.id));
                        }
                      }}
                    >
                      <Trash2 size={16} />
                    </Button>
                  </span>
                </li>
              ))}
            </ul>

            {editing?.key === day.key ? (
              <BookingForm
                key={editing.booking?.id ?? 'new'}
                day={day.date}
                booking={editing.booking}
                onCancel={() => setEditing(null)}
                onSave={(start, end) => run(() => api.worktime.saveBooking(editing.booking?.id ?? null, start, end))}
              />
            ) : (
              <div className={styles.actions}>
                {day.date <= today && !day.absent && (
                  <Button size="sm" variant="outline" onClick={() => setEditing({ key: day.key, booking: null })}>
                    <Plus size={16} /> Add booking
                  </Button>
                )}
                {absentButton(day)}
              </div>
            )}
          </Card>
        ))}
    </div>
  );
}
