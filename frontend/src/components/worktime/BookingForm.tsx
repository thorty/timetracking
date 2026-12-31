import { useState } from 'react';
import type { WorkBooking } from '@/types';
import { dayKey } from '@/lib/workingtime';
import Button from '../ui/Button';
import Input from '../ui/Input';
import styles from './worktime.module.css';

interface BookingFormProps {
  day: Date;
  booking: WorkBooking | null;
  onSave: (start: Date, end: Date | null) => void;
  onCancel: () => void;
}

function toLocalInput(value: string): string {
  const date = new Date(value);
  return `${dayKey(date)}T${date.toTimeString().slice(0, 5)}`;
}

export default function BookingForm({ day, booking, onSave, onCancel }: BookingFormProps) {
  const running = booking !== null && !booking.end;
  const [start, setStart] = useState(booking ? toLocalInput(booking.start) : `${dayKey(day)}T08:00`);
  const [end, setEnd] = useState(() => {
    if (!booking) return `${dayKey(day)}T16:30`;
    return booking.end ? toLocalInput(booking.end) : '';
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(new Date(start), end ? new Date(end) : null);
  };

  return (
    <form className={styles.form} onSubmit={handleSubmit}>
      <Input
        type="datetime-local"
        label="Start"
        value={start}
        onChange={(e) => setStart(e.target.value)}
        required
      />
      <Input
        type="datetime-local"
        label={running ? 'End (empty = still running)' : 'End'}
        value={end}
        onChange={(e) => setEnd(e.target.value)}
        required={!running}
      />
      <Button type="submit" size="sm">Save</Button>
      <Button type="button" size="sm" variant="outline" onClick={onCancel}>Cancel</Button>
    </form>
  );
}
