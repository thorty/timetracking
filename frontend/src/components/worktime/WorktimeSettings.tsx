import { useEffect, useState } from 'react';
import { Briefcase } from 'lucide-react';
import { useToast } from '@/context/ToastContext';
import { api } from '@/lib/api';
import { startOfWeek } from '@/lib/workingtime';
import Input from '../ui/Input';
import Button from '../ui/Button';
import Card from '../ui/Card';
import styles from '../PomodoroSettings.module.css';

export default function WorktimeSettings() {
  const { showToast } = useToast();
  const [weeklyHours, setWeeklyHours] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    let stale = false;
    api.worktime
      .get(startOfWeek(new Date()))
      .then((data) => {
        if (!stale) setWeeklyHours(String(data.weekly_hours));
      })
      .catch((error) => console.error('Failed to fetch workingtime settings:', error));
    return () => {
      stale = true;
    };
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      await api.worktime.setWeeklyHours(Number(weeklyHours));
      showToast('Settings saved successfully!', 'success');
    } catch (error) {
      console.error('Failed to update settings:', error);
      showToast('Failed to save settings', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Card className={styles.card}>
      <div className={styles.header}>
        <Briefcase size={24} className={styles.icon} />
        <div>
          <h3 className={styles.title}>Workingtime</h3>
          <p className={styles.subtitle}>Weekly goal, split evenly over Monday to Friday</p>
        </div>
      </div>

      <form onSubmit={handleSave} className={styles.form}>
        <Input
          type="number"
          label="Weekly hours"
          value={weeklyHours}
          onChange={(e) => setWeeklyHours(e.target.value)}
          min={1}
          max={60}
          step={0.5}
          required
        />
        <div className={styles.actions}>
          <Button type="submit" disabled={isSaving}>
            {isSaving ? 'Saving...' : 'Save Settings'}
          </Button>
        </div>
      </form>
    </Card>
  );
}
