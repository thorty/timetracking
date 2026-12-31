import styles from './worktime.module.css';

interface ProgressBarProps {
  label: string;
  valueMs: number;
  maxMs: number;
  variant: 'day' | 'week';
}

export default function ProgressBar({ label, valueMs, maxMs, variant }: ProgressBarProps) {
  const percent = Math.min(100, Math.round((valueMs / maxMs) * 100));
  return (
    <div
      className={styles.track}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
    >
      <div className={`${styles.fill} ${styles[variant]}`} style={{ width: `${percent}%` }} />
    </div>
  );
}
