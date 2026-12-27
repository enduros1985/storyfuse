import { useEffect, useState } from 'react';

interface WakeScreenProps {
  elapsedSec: number;
  onPlayOffline: () => void;
}

const MESSAGES = [
  'Dialing StoryFuse 95...',
  'Handshaking with the 56k modem...',
  'Waking up the server hamster...',
  'Untangling floppy disks...',
  'Checking for spare arcade quarters...',
  'Almost there! Free servers need coffee too...',
];

export default function WakeScreen({ elapsedSec, onPlayOffline }: WakeScreenProps) {
  const [msgIdx, setMsgIdx] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => {
      setMsgIdx((i) => (i + 1) % MESSAGES.length);
    }, 4000);
    return () => window.clearInterval(id);
  }, []);

  // Smooth asymptotic bar capped at 94% until /health responds
  const progress = Math.min(94, Math.round(12 + (elapsedSec / 45) * 82));
  const filledBlocks = Math.max(1, Math.round((progress / 100) * 14));

  return (
    <div className="win95-modal-backdrop wake-backdrop" role="status" aria-live="polite">
      <div className="win95-window wake-modal">
        <div className="win95-titlebar">
          <span>connect.exe — Connecting to StoryFuse 95</span>
          <span className="win95-controls" aria-hidden="true">
            <span className="win95-ctrl">_</span>
          </span>
        </div>
        <div className="win95-body">
          <div className="wake-head">
            <div className="wake-icon" aria-hidden="true">☎</div>
            <div>
              <strong>Waking up the server...</strong>
              <p className="wake-msg">{MESSAGES[msgIdx]}</p>
            </div>
          </div>

          <div className="wake-progress" aria-label={`Connecting ${progress}%`}>
            {Array.from({ length: 14 }, (_, i) => (
              <div key={i} className={`wake-block ${i < filledBlocks ? 'on' : ''}`} />
            ))}
          </div>

          <div className="wake-meta">
            <span>Elapsed: {elapsedSec}s</span>
            <span>Connecting...</span>
          </div>

          <p className="wake-disclaimer">
            <strong>Heads up:</strong> StoryFuse 95 is completely free to play! Because it runs on a free server, it may take 30–60 seconds to spin up if nobody has played recently.
          </p>

          <div className="button-row" style={{ justifyContent: 'flex-end', marginTop: 12 }}>
            <button className="amber" onClick={onPlayOffline}>
              Play vs AI bots while waiting ★
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
