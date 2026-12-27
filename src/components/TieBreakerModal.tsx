import { useEffect, useState } from 'react';
import { sfx } from '../sound';

export interface TieCandidate {
  id: string;
  label: string;
  text: string;
  votes: number;
}

interface TieBreakerModalProps {
  candidates: TieCandidate[];
  winnerId: string;
  onDone: () => void;
}

export default function TieBreakerModal({ candidates, winnerId, onDone }: TieBreakerModalProps) {
  const [activeIdx, setActiveIdx] = useState(0);
  const [locked, setLocked] = useState(false);

  useEffect(() => {
    if (candidates.length < 2) {
      onDone();
      return;
    }

    const winnerIdx = Math.max(0, candidates.findIndex((c) => c.id === winnerId));
    const totalSteps = 14 + winnerIdx; // guaranteed multiple cycles landing exactly on winnerIdx
    let step = 0;
    let timeoutId = 0;

    const tick = () => {
      step += 1;
      const idx = step % candidates.length;
      setActiveIdx(idx);
      if (step < totalSteps) {
        sfx.roulette();
        // Decelerate smoothly as we near the winner
        const progress = step / totalSteps;
        const delay = 65 + Math.pow(progress, 2.4) * 260;
        timeoutId = window.setTimeout(tick, delay);
      } else {
        setActiveIdx(winnerIdx);
        setLocked(true);
        sfx.tieWin();
      }
    };

    timeoutId = window.setTimeout(tick, 140);
    return () => window.clearTimeout(timeoutId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candidates, winnerId]);

  const winner = candidates.find((c) => c.id === winnerId) ?? candidates[0];

  return (
    <div className="win95-modal-backdrop" role="dialog" aria-modal="true" aria-label="Tie-Breaker Roulette">
      <div className="win95-window tie-modal">
        <div className="win95-titlebar">
          <span>🎲 tiebreaker.exe — {locked ? 'Winner Selected!' : 'Spinning...'}</span>
          <span className="win95-controls" aria-hidden="true">
            <span className="win95-ctrl">_</span>
            <span className="win95-ctrl">×</span>
          </span>
        </div>
        <div className="win95-body">
          <p className="tie-subtitle">
            {locked
              ? 'Tie broken! Only ONE sentence advances to the story:'
              : `${candidates.length}-way tie detected! Spinning random tie-breaker...`}
          </p>

          <div className="tie-list">
            {candidates.map((c, i) => {
              const isActive = i === activeIdx;
              const isWinner = locked && c.id === winnerId;
              return (
                <div
                  key={c.id}
                  className={`tie-item ${isActive ? 'active' : ''} ${isWinner ? 'winner' : ''}`}
                >
                  <div className="tie-item-head">
                    <strong>{c.label}</strong>
                    <span>{c.votes} vote{c.votes === 1 ? '' : 's'}</span>
                  </div>
                  <p>{c.text}</p>
                </div>
              );
            })}
          </div>

          <div className="tie-footer">
            {locked ? (
              <>
                <span className="tie-result-badge">★ SELECTED: {winner.label}</span>
                <button onClick={onDone}>OK — Continue →</button>
              </>
            ) : (
              <span className="tie-spinning-note">Choosing one entry at random...</span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
