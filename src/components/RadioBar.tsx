import { useEffect, useRef, useState } from 'react';

interface RadioBarProps {
  serverReady: boolean;
}

const STATION_NAME = 'New Release Underground Radio';

export default function RadioBar({ serverReady }: RadioBarProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [nowPlaying, setNowPlaying] = useState(STATION_NAME);

  useEffect(() => {
    if (!serverReady) return;
    let cancelled = false;
    const poll = () => {
      fetch('/api/radio/nowplaying', { cache: 'no-store' })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (cancelled || !data?.nowPlaying) return;
          setNowPlaying(String(data.nowPlaying));
        })
        .catch(() => {});
    };
    poll();
    const id = window.setInterval(poll, 20000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [serverReady]);

  async function togglePlay() {
    const audio = audioRef.current;
    if (!audio) return;

    if (playing || loading) {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      setPlaying(false);
      setLoading(false);
      setError(false);
      return;
    }

    setError(false);
    setLoading(true);
    // Cache-bust so re-pressing Play always gets a fresh live edge
    audio.src = `/api/radio/stream?t=${Date.now()}`;
    try {
      await audio.play();
      setPlaying(true);
    } catch {
      setError(true);
      setPlaying(false);
    } finally {
      setLoading(false);
    }
  }

  const displayText = error ? 'Stream offline — retry' : nowPlaying;
  const fullTitle = `${STATION_NAME} — ${displayText}`;

  return (
    <div className={`radio-bar ${playing ? 'playing' : ''}`} title={fullTitle} aria-label="Radio player">
      <audio
        ref={audioRef}
        preload="none"
        onWaiting={() => setLoading(true)}
        onPlaying={() => {
          setLoading(false);
          setPlaying(true);
          setError(false);
        }}
        onError={() => {
          setLoading(false);
          setPlaying(false);
          setError(true);
        }}
      />
      <button
        type="button"
        className="radio-play-btn"
        onClick={togglePlay}
        aria-label={playing ? 'Pause radio' : 'Play radio'}
        title={playing ? 'Pause' : `Play ${STATION_NAME}`}
      >
        {loading ? '…' : playing ? '❚❚' : '▶'}
      </button>
      <div className="radio-lcd" aria-live="off">
        <span className="radio-dot" aria-hidden="true" />
        <span className="radio-track-wrap">
          <span className={`radio-track ${playing && displayText.length > 22 ? 'scroll' : ''}`}>
            {displayText}
          </span>
        </span>
      </div>
    </div>
  );
}
