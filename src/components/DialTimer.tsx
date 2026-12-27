import { useEffect, useRef, useState } from 'react';
import { sfx } from '../sound';

interface DialTimerProps {
  deadlineMs: number;
  totalSeconds: number;
  active: boolean;
  label?: string;
  subtext?: string;
  floating?: boolean;
  variant?: 'dial' | 'floating' | 'taskbar';
  onExpire?: () => void;
}

export default function DialTimer({
  deadlineMs,
  totalSeconds,
  active,
  label = 'TIME',
  subtext = '-1 pt on timeout',
  floating = false,
  variant,
  onExpire,
}: DialTimerProps) {
  const [remaining, setRemaining] = useState(totalSeconds);
  const lastWarnRef = useRef(-1);
  const firedRef = useRef(false);
  const onExpireRef = useRef(onExpire);
  onExpireRef.current = onExpire;

  useEffect(() => {
    firedRef.current = false;
    lastWarnRef.current = -1;
    if (!active || !deadlineMs) {
      setRemaining(totalSeconds);
      return;
    }

    const update = () => {
      const secs = Math.max(0, Math.ceil((deadlineMs - Date.now()) / 1000));
      setRemaining(secs);
      if (secs > 0 && secs <= 5 && secs !== lastWarnRef.current) {
        lastWarnRef.current = secs;
        sfx.warning();
      }
      if (secs === 0 && !firedRef.current) {
        firedRef.current = true;
        onExpireRef.current?.();
      }
    };

    update();
    const id = window.setInterval(update, 200);
    return () => window.clearInterval(id);
  }, [deadlineMs, totalSeconds, active]);

  const ratio = active && deadlineMs ? Math.max(0, Math.min(1, remaining / Math.max(1, totalSeconds))) : 1;
  const r = 30;
  const circ = 2 * Math.PI * r;
  const offset = circ * (1 - ratio);
  const urgent = active && remaining <= 6;
  const ss = String(remaining).padStart(2, '0');

  const gauge = (
    <div className={`dial-timer ${urgent ? 'urgent' : ''} ${!active ? 'idle' : ''}`} aria-label={`Timer ${remaining} seconds`}>
      <svg viewBox="0 0 76 76" className="dial-svg">
        <circle cx="38" cy="38" r={r} className="dial-track" />
        <circle
          cx="38"
          cy="38"
          r={r}
          className="dial-arc"
          strokeDasharray={circ}
          strokeDashoffset={offset}
          transform="rotate(-90 38 38)"
        />
      </svg>
      <div className="dial-readout">
        <strong>{ss}s</strong>
        <span>{active ? label : 'READY'}</span>
      </div>
    </div>
  );

  const mode = variant ?? (floating ? 'floating' : 'dial');

  if (mode === 'taskbar') {
    const pct = Math.round(ratio * 100);
    return (
      <div
        className={`taskbar-timer ${urgent ? 'urgent' : ''}`}
        role="timer"
        aria-live="polite"
        title={subtext}
      >
        <span className="taskbar-timer-badge">{active ? label : 'READY'}</span>
        <strong className="taskbar-timer-secs">{ss}s</strong>
        <span className="taskbar-timer-track" aria-hidden="true">
          <span className="taskbar-timer-fill" style={{ width: `${pct}%` }} />
        </span>
        <small className="taskbar-timer-hint">{urgent ? 'HURRY!' : subtext}</small>
      </div>
    );
  }

  if (mode === 'dial') return gauge;

  return (
    <div className={`floating-timer-win ${urgent ? 'urgent' : ''}`} role="timer" aria-live="polite">
      <div className="floating-timer-bar">
        <span>{label} CLOCK</span>
      </div>
      <div className="floating-timer-body">
        {gauge}
        <div className="floating-timer-meta">
          <strong>{urgent ? 'HURRY!' : `${ss}s LEFT`}</strong>
          <small>{subtext}</small>
        </div>
      </div>
    </div>
  );
}
