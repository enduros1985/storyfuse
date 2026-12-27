import { useEffect, useMemo, useRef, useState } from 'react';
import SignalBackdrop from './components/SignalBackdrop';
import DialTimer from './components/DialTimer';
import TieBreakerModal, { type TieCandidate } from './components/TieBreakerModal';
import ChatBox, { type ChatMessage } from './components/ChatBox';
import WakeScreen from './components/WakeScreen';
import RadioBar from './components/RadioBar';
import {
  addSubmission,
  advanceOrReveal,
  applyTimeoutPenalty,
  castVote,
  closeVoting,
  closeWriting,
  finishReveal,
  getScores,
  initialGame,
  makeId,
  MAX_PLAYERS,
  MAX_SENTENCE_CHARS,
  RESULTS_SECONDS,
  TURN_SECONDS,
  VOTE_SECONDS,
  type GameState,
  type Role,
} from './game';
import {
  addLiveBot,
  buildInviteUrl,
  castLiveVote,
  closeLiveVoting,
  closeLiveWriting,
  createLiveRoom,
  joinLiveRoom,
  leaveLiveRoom,
  listPublicRooms,
  nextLiveRound,
  removeLiveBot,
  resetLiveRoom,
  sendLiveChat,
  startLiveGame,
  submitLiveSentence,
  subscribeLiveRoom,
  type LiveRoom,
  type PublicRoomSummary,
} from './liveRooms';
import {
  BOT_PERSONAS,
  generateBotSentence,
  isBotId,
  pickBotVote,
} from './aiBot';
import { GENRES, pickFreshPrompt, SIGNAL_PROMPTS, type Genre } from './prompts';
import {
  buildDiscordLoginUrl,
  detectDiscordUser,
  getDiscordStatus,
  logoutDiscordUser,
  type DiscordProfile,
  type DiscordStatus,
} from './discordUser';
import { isMuted, setMuted, sfx } from './sound';

type Screen = 'home' | 'online' | 'demo';

export default function App() {
  const [screen, setScreen] = useState<Screen>('home');
  const [muted, setMutedState] = useState(isMuted());
  const [showRules, setShowRules] = useState(false);
  const [sideTab, setSideTab] = useState<'chat' | 'info'>('chat');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [tieState, setTieState] = useState<{ candidates: TieCandidate[]; winnerId: string } | null>(null);
  const [clockText, setClockText] = useState(() =>
    new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  );

  // Home / Room creation
  const [callsign, setCallsign] = useState('');
  const [roomTitle, setRoomTitle] = useState('StoryFuse 95');
  const [selectedGenre, setSelectedGenre] = useState<Genre>('WEIRD');
  const [openingLine, setOpeningLine] = useState(SIGNAL_PROMPTS[0].line);
  const [visibility, setVisibility] = useState<'public' | 'private'>('public');
  const [maxRounds, setMaxRounds] = useState(6);
  const [writeSeconds, setWriteSeconds] = useState(TURN_SECONDS);
  const [joinCode, setJoinCode] = useState('');
  const [joinRole, setJoinRole] = useState<Role>('player');
  const [inviteBanner, setInviteBanner] = useState<string | null>(null);
  const [showHostModal, setShowHostModal] = useState(false);
  const [hostDraft, setHostDraft] = useState('');
  const [discordStatus, setDiscordStatus] = useState<DiscordStatus>({ configured: false, clientId: null });
  const [discordUser, setDiscordUser] = useState<DiscordProfile | null>(null);
  const [serverReady, setServerReady] = useState(false);
  const [showWake, setShowWake] = useState(false);
  const [wakeElapsed, setWakeElapsed] = useState(0);
  const [wakeDismissed, setWakeDismissed] = useState(false);

  // Wake-up ping for Render free tier (only shows splash if /health takes > 450ms)
  useEffect(() => {
    let cancelled = false;
    let resolved = false;
    let retryId: number | null = null;

    const showTimer = window.setTimeout(() => {
      if (!cancelled && !resolved) setShowWake(true);
    }, 450);

    const ping = async () => {
      if (cancelled || resolved) return;
      const ctrl = new AbortController();
      const timeoutId = window.setTimeout(() => ctrl.abort(), 8000);
      try {
        const res = await fetch('/health', { cache: 'no-store', signal: ctrl.signal });
        if (res.ok && !cancelled) {
          resolved = true;
          window.clearTimeout(showTimer);
          setServerReady(true);
          setShowWake(false);
          return;
        }
      } catch {
        // Server still spinning up; retry shortly
      } finally {
        window.clearTimeout(timeoutId);
      }
      if (!cancelled && !resolved) {
        retryId = window.setTimeout(ping, 3000);
      }
    };

    ping();

    return () => {
      cancelled = true;
      window.clearTimeout(showTimer);
      if (retryId !== null) window.clearTimeout(retryId);
    };
  }, []);

  // Increment elapsed counter while the wake dialog is visible
  useEffect(() => {
    if (!showWake || serverReady) return;
    const id = window.setInterval(() => setWakeElapsed((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [showWake, serverReady]);

  // Check Discord OAuth / Activity SDK once the server is awake
  useEffect(() => {
    if (!serverReady) return;
    let cancelled = false;
    getDiscordStatus().then(async (status) => {
      if (cancelled) return;
      setDiscordStatus(status);
      const profile = await detectDiscordUser(status);
      if (cancelled || !profile) return;
      setDiscordUser(profile);
      setCallsign((prev) => prev || profile.displayName.slice(0, 30));
      setHostDraft((prev) => prev || profile.displayName.slice(0, 30));
    });
    return () => {
      cancelled = true;
    };
  }, [serverReady]);

  // Live multiplayer state (NO sign-in required!)
  const [publicRooms, setPublicRooms] = useState<PublicRoomSummary[]>([]);
  const [playerId, setPlayerId] = useState<string | null>(null);
  const [liveRoom, setLiveRoom] = useState<LiveRoom | null>(null);
  const [liveSentence, setLiveSentence] = useState('');
  const [revealCount, setRevealCount] = useState(0);
  const prevPhaseRef = useRef<string>('lobby');
  const shownTieRoundRef = useRef<number>(-1);

  // Offline / Vs. AI Bots state
  const [game, setGame] = useState<GameState>(initialGame);
  const [selectedId, setSelectedId] = useState('p1');
  const [sentence, setSentence] = useState('');
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState<Role>('player');
  const [demoRevealCount, setDemoRevealCount] = useState(0);
  const [demoDeadlineMs, setDemoDeadlineMs] = useState(0);
  const [demoChat, setDemoChat] = useState<ChatMessage[]>([]);

  // Clock
  useEffect(() => {
    const id = window.setInterval(() => {
      setClockText(new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }));
    }, 15000);
    return () => window.clearInterval(id);
  }, []);

  // Pick up ?room=AB12CD invite link on load
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const roomParam = (params.get('room') || '').trim().toUpperCase().slice(0, 6);
    if (/^[A-Z0-9]{6}$/.test(roomParam)) {
      setJoinCode(roomParam);
      setInviteBanner(roomParam);
    }
  }, []);

  // Poll public rooms list on Home screen (no login required!)
  useEffect(() => {
    if (screen !== 'home' || !serverReady) return;
    let cancelled = false;
    const load = () => {
      listPublicRooms()
        .then((res) => {
          if (!cancelled) setPublicRooms(res.rooms);
        })
        .catch(() => {});
    };
    load();
    const id = window.setInterval(load, 6000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [screen, serverReady]);

  // Subscribe to live room SSE stream
  useEffect(() => {
    if (screen !== 'online' || !liveRoom?.code || !playerId) return;
    const unsub = subscribeLiveRoom(
      liveRoom.code,
      playerId,
      (next) => {
        if (prevPhaseRef.current !== next.phase) {
          prevPhaseRef.current = next.phase;
          if (next.phase === 'finished') {
            sfx.finale();
            setRevealCount(0);
          } else if (next.phase !== 'results') {
            sfx.phaseChange();
          }
        }
        if (
          next.phase === 'results' &&
          next.lastTie &&
          shownTieRoundRef.current !== next.lastTie.round
        ) {
          shownTieRoundRef.current = next.lastTie.round;
          setTieState({
            candidates: next.lastTie.candidates,
            winnerId: next.lastTie.winnerId,
          });
        }
        setLiveRoom(next);
      },
      () => {}
    );
    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen, liveRoom?.code, playerId]);

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    setMutedState(next);
    if (!next) sfx.tick();
  };

  function pickGenrePrompt(genre: Genre) {
    setSelectedGenre(genre);
    const p = pickFreshPrompt(genre, openingLine);
    setRoomTitle(p.title);
    setOpeningLine(p.line);
    sfx.tick();
  }

  function shufflePrompt() {
    const p = pickFreshPrompt(undefined, openingLine);
    setSelectedGenre(p.genre);
    setRoomTitle(p.title);
    setOpeningLine(p.line);
    sfx.tick();
  }

  function copyText(text: string, which: 'code' | 'link') {
    navigator.clipboard?.writeText(text).catch(() => {});
    sfx.tick();
    if (which === 'code') {
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } else {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    }
  }

  // ---- LIVE ROOM ACTIONS (NO SIGN-IN!) ----
  function openHostModal() {
    setHostDraft(callsign);
    setShowHostModal(true);
    sfx.tick();
  }

  async function handleCreateRoom(overrideName?: string) {
    const finalName = (overrideName ?? callsign).trim();
    if (!finalName) {
      openHostModal();
      return;
    }
    setCallsign(finalName);
    setShowHostModal(false);
    setErrorMsg(null);
    setBusy(true);
    try {
      const fresh = pickFreshPrompt(undefined, openingLine);
      setSelectedGenre(fresh.genre);
      setRoomTitle(fresh.title);
      setOpeningLine(fresh.line);

      const res = await createLiveRoom({
        title: fresh.title,
        genre: fresh.genre,
        openingLine: fresh.line,
        visibility,
        maxRounds,
        writeSeconds,
        hostName: finalName,
      });
      prevPhaseRef.current = res.room.phase;
      shownTieRoundRef.current = -1;
      setPlayerId(res.playerId);
      setLiveRoom(res.room);
      setLiveSentence('');
      setScreen('online');
      sfx.coin();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not create room.');
    } finally {
      setBusy(false);
    }
  }

  async function handleJoinRoom(code: string, role: Role = joinRole) {
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await joinLiveRoom(code, callsign.trim() || 'Guest', role);
      prevPhaseRef.current = res.room.phase;
      shownTieRoundRef.current = -1;
      setPlayerId(res.playerId);
      setLiveRoom(res.room);
      setJoinCode('');
      setInviteBanner(null);
      setLiveSentence('');
      setScreen('online');
      sfx.phaseChange();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not join room.');
    } finally {
      setBusy(false);
    }
  }

  async function handleLeaveRoom() {
    if (liveRoom && playerId) {
      leaveLiveRoom(liveRoom.code, playerId).catch(() => {});
    }
    setLiveRoom(null);
    setPlayerId(null);
    setScreen('home');
  }

  async function runLiveAction(fn: () => Promise<unknown>, okSfx?: () => void) {
    setErrorMsg(null);
    setBusy(true);
    try {
      await fn();
      okSfx?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusy(false);
    }
  }

  // ---- VS AI BOTS / OFFLINE DEMO ACTIONS ----
  function updateDemo(fn: (current: GameState) => GameState) {
    setGame((current) => fn(current));
  }

  function addDemoPerson() {
    const name = newName.trim();
    if (!name) return;
    if (newRole === 'player' && game.participants.filter((p) => p.role === 'player').length >= MAX_PLAYERS) {
      updateDemo((s) => ({ ...s, notice: `Room full — max ${MAX_PLAYERS} players!` }));
      return;
    }
    if (game.participants.some((p) => p.name.toLowerCase() === name.toLowerCase())) {
      updateDemo((s) => ({ ...s, notice: 'That name is already in this room.' }));
      return;
    }
    const person = { id: makeId(), name, role: newRole };
    setGame((s) => ({ ...s, participants: [...s.participants, person], notice: `${name} joined as ${newRole}.` }));
    setSelectedId(person.id);
    setNewName('');
    sfx.tick();
  }

  function startDemo() {
    const fresh = pickFreshPrompt(undefined, openingLine);
    setSelectedGenre(fresh.genre);
    setRoomTitle(fresh.title);
    setOpeningLine(fresh.line);

    const playerName = callsign.trim() || 'Player 1';
    const bots = BOT_PERSONAS.slice(0, 3).map((b) => ({
      id: b.id,
      name: b.name,
      role: 'player' as Role,
    }));
    const secs = writeSeconds || TURN_SECONDS;
    setGame({
      ...initialGame,
      title: fresh.title,
      openingLine: fresh.line,
      maxRounds: Math.min(8, Math.max(3, maxRounds)),
      secondsPerPhase: secs,
      participants: [{ id: 'p1', name: playerName, role: 'player' }, ...bots],
      penalties: {},
      phase: 'writing',
      notice: `Round 1! You have ${secs}s — be quick & witty!`,
    });
    setSelectedId('p1');
    setDemoRevealCount(0);
    setDemoChat([
      {
        id: makeId(),
        sender: 'SYSTEM',
        text: 'Open chat enabled. Chaos encouraged.',
        time: new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
        isSystem: true,
      },
    ]);
    setDemoDeadlineMs(Date.now() + secs * 1000);
    setScreen('demo');
    sfx.coin();
  }

  function sendDemoChat(text: string) {
    const time = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    const sender = game.participants.find((p) => p.id === selectedId)?.name || 'Player 1';
    setDemoChat((prev) => [...prev.slice(-49), { id: makeId(), sender, text, time }]);
    sfx.tick();

    const bots = game.participants.filter((p) => isBotId(p.id));
    if (bots.length > 0 && Math.random() < 0.75) {
      const bot = bots[Math.floor(Math.random() * bots.length)];
      const quips = [
        'Bold words for someone about to lose to a bot.',
        'I am NOT spoiling my ticket, nice try.',
        'Honestly that belongs in the story.',
        'Classic human panic energy.',
        'No comment. Vote Ticket Mystery!',
        'Wait till you see what I wrote.',
        'Press F for the 20s clock.',
      ];
      const reply = quips[Math.floor(Math.random() * quips.length)];
      window.setTimeout(() => {
        setDemoChat((prev) => [
          ...prev.slice(-49),
          {
            id: makeId(),
            sender: bot.name,
            text: reply,
            time: new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
            isBot: true,
          },
        ]);
      }, 850 + Math.floor(Math.random() * 650));
    }
  }

  function addBotToDemo() {
    if (game.participants.filter((p) => p.role === 'player').length >= MAX_PLAYERS) {
      updateDemo((s) => ({ ...s, notice: `Room full — max ${MAX_PLAYERS} players!` }));
      return;
    }
    const existingIds = new Set(game.participants.map((p) => p.id));
    const nextBot = BOT_PERSONAS.find((b) => !existingIds.has(b.id));
    if (!nextBot) return;
    setGame((s) => ({
      ...s,
      participants: [...s.participants, { id: nextBot.id, name: nextBot.name, role: 'player' }],
      notice: `${nextBot.name} (${nextBot.tag}) joined the chaos!`,
    }));
    sfx.coin();
  }

  function handleDemoTimeout() {
    setGame((curr) => {
      if (curr.phase === 'writing') {
        const missing = curr.participants.filter(
          (p) => p.role === 'player' && !curr.currentSubmissions.some((s) => s.authorId === p.id)
        );
        let next = curr;
        for (const m of missing) next = applyTimeoutPenalty(next, m.id);
        if (next.currentSubmissions.length >= 2) {
          const names = missing.map((m) => m.name).join(', ');
          return {
            ...closeWriting(next),
            notice: missing.length
              ? `TIME UP! ${names} missed the buzzer (-1 pt). Vote within ${VOTE_SECONDS}s!`
              : `Submissions locked! Vote within ${VOTE_SECONDS}s.`,
          };
        }
        return advanceOrReveal(next);
      }

      if (curr.phase === 'voting') {
        const nonVoters = curr.participants.filter((p) => p.role === 'player' && !curr.currentVotes[p.id]);
        let next = curr;
        for (const p of nonVoters) next = applyTimeoutPenalty(next, p.id);
        if (Object.keys(next.currentVotes).length > 0) {
          const closed = closeVoting(next);
          const high = Math.max(...closed.currentSubmissions.map((s) => s.votes));
          const tied = closed.currentSubmissions.filter((s) => s.votes === high && high > 0);
          const winner = closed.currentSubmissions.find((s) => s.winning);
          if (tied.length > 1 && winner) {
            const candidates = tied.map((s) => {
              const origNum = closed.currentSubmissions.findIndex((x) => x.id === s.id) + 1;
              return { id: s.id, label: `TICKET #${String(origNum).padStart(2, '0')}`, text: s.text, votes: s.votes };
            });
            setTimeout(() => setTieState({ candidates, winnerId: winner.id }), 0);
          }
          const names = nonVoters.map((p) => p.name).join(', ');
          return {
            ...closed,
            notice: nonVoters.length
              ? `VOTE TIMEOUT! ${names} didn't vote (-1 pt). ${closed.notice}`
              : closed.notice,
          };
        }
        return advanceOrReveal(next);
      }
      if (curr.phase === 'results') {
        return advanceOrReveal(curr);
      }

      return curr;
    });
  }

  useEffect(() => {
    if (screen !== 'demo') return;
    if (game.phase === 'writing') {
      setDemoDeadlineMs(Date.now() + (game.secondsPerPhase || TURN_SECONDS) * 1000);
    } else if (game.phase === 'voting') {
      setDemoDeadlineMs(Date.now() + VOTE_SECONDS * 1000);
    } else if (game.phase === 'results') {
      setDemoDeadlineMs(Date.now() + RESULTS_SECONDS * 1000);
    } else {
      setDemoDeadlineMs(0);
    }
  }, [screen, game.phase, game.roundNumber, game.secondsPerPhase]);

  // Auto-run AI bots in Vs. Bots mode
  useEffect(() => {
    if (screen !== 'demo') return;
    if (game.phase !== 'writing' && game.phase !== 'voting') return;
    const bots = game.participants.filter((p) => p.role === 'player' && isBotId(p.id));
    const timers: number[] = [];

    if (game.phase === 'writing') {
      bots.forEach((bot, idx) => {
        if (game.currentSubmissions.some((s) => s.authorId === bot.id)) return;
        const tid = window.setTimeout(() => {
          setGame((curr) => {
            if (curr.phase !== 'writing' || curr.currentSubmissions.some((s) => s.authorId === bot.id)) return curr;
            const persona = BOT_PERSONAS.find((b) => b.id === bot.id) ?? BOT_PERSONAS[0];
            const storyLines = [curr.openingLine, ...curr.story.map((s) => s.text)];
            const used = [
              ...curr.story.map((s) => s.text),
              ...curr.currentSubmissions.map((s) => s.text),
              ...curr.rounds.flatMap((r) => r.submissions.map((s) => s.text)),
            ];
            sfx.tick();
            return addSubmission(curr, bot.id, generateBotSentence(persona, selectedGenre, storyLines, used));
          });
        }, 700 + idx * 650);
        timers.push(tid);
      });
    }

    if (game.phase === 'voting') {
      bots.forEach((bot, idx) => {
        if (game.currentVotes[bot.id]) return;
        const tid = window.setTimeout(() => {
          setGame((curr) => {
            if (curr.phase !== 'voting' || curr.currentVotes[bot.id]) return curr;
            const storyLines = [curr.openingLine, ...curr.story.map((s) => s.text)];
            const pick = pickBotVote(bot.id, curr.currentSubmissions, storyLines);
            if (!pick) return curr;
            sfx.vote();
            return castVote(curr, bot.id, pick.id);
          });
        }, 650 + idx * 550);
        timers.push(tid);
      });
    }

    return () => timers.forEach((t) => window.clearTimeout(t));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen, game.phase, game.roundNumber, game.participants.length]);

  const demoScores = useMemo(() => getScores(game), [game]);
  const demoSelected = game.participants.find((p) => p.id === selectedId);
  const demoTotalVotes = Object.keys(game.currentVotes).length;
  const isLiveHost = Boolean(liveRoom && playerId && liveRoom.hostId === playerId);
  const myLiveMember = liveRoom && playerId ? liveRoom.members.find((m) => m.id === playerId) : undefined;
  const liveInviteUrl = liveRoom ? buildInviteUrl(liveRoom.code) : '';

  function playReveal(len: number, setter: (n: number) => void) {
    setter(0);
    for (let i = 0; i < len; i++) {
      setTimeout(() => {
        setter(i + 1);
        sfx.revealCard();
      }, (i + 1) * 600);
    }
  }

  return (
    <>
      <SignalBackdrop phase="lobby" pulseKey={0} />

      <main className="shell" data-screen={screen}>
        <header className="topbar">
          <div className="topbar-titlebar">
            <div className="brand" onClick={() => setScreen('home')}>
              <span className="brand-mark">SF</span>
              <div>
                <strong>StoryFuse 95</strong>
                <small>No Sign-In Needed · Room Codes &amp; Direct Links</small>
              </div>
            </div>
          </div>
          <div className="top-actions">
            <span className="freq-pill">
              <span className="live-dot" />
              {screen === 'online' && liveRoom
                ? 'LIVE'
                : screen === 'demo'
                  ? 'VS AI BOTS'
                  : 'READY'}
            </span>
            <button className="ghost" onClick={toggleMute}>{muted ? 'SFX OFF' : 'SFX ON'}</button>
            <button className="ghost" onClick={() => setShowRules((v) => !v)}>Rules</button>
            {discordUser ? (
              <button
                className="ghost"
                title={`Signed in with Discord as @${discordUser.username}`}
                onClick={async () => {
                  await logoutDiscordUser();
                  setDiscordUser(null);
                }}
              >
                Discord: {discordUser.displayName} ×
              </button>
            ) : discordStatus.configured ? (
              <button
                className="ghost"
                onClick={() => {
                  window.location.href = buildDiscordLoginUrl();
                }}
              >
                Use Discord name
              </button>
            ) : null}
          </div>
        </header>

        {errorMsg && (
          <div className="alert-banner" role="alert">
            <span>{errorMsg}</span>
            <button className="ghost" onClick={() => setErrorMsg(null)}>OK</button>
          </div>
        )}

        {inviteBanner && screen === 'home' && (
          <div className="iframe-signin-bar">
            <span>You were invited to room <strong>{inviteBanner}</strong>! Enter a nickname and click Join.</span>
            <button className="primary" onClick={() => handleJoinRoom(inviteBanner, joinRole)} disabled={busy}>
              Join Room {inviteBanner} →
            </button>
          </div>
        )}

        {showRules && (
          <section className="panel" style={{ marginBottom: 14 }}>
            <div className="panel-head">
              <h2>StoryFuse Rules</h2>
              <button className="ghost" onClick={() => setShowRules(false)}>Close</button>
            </div>
            <div className="rule-grid">
              <div className="rule-box"><b>01 / WRITE (20s)</b><p>Write one short, witty sentence (max 140 chars) ending in ., !, or ?. Miss the buzzer: -1 pt.</p></div>
              <div className="rule-box"><b>02 / VOTE (30s)</b><p>Vote blindly on your favorite ticket. No self-voting. Skip voting: -1 pt.</p></div>
              <div className="rule-box"><b>03 / TIE-BREAKER</b><p>Only one sentence wins each round. Ties spin tiebreaker.exe to pick one!</p></div>
              <div className="rule-box"><b>04 / REVEAL</b><p>Authors stay hidden until the end. Each winning line scores +3 pts.</p></div>
            </div>
          </section>
        )}

        {/* HOME */}
        {screen === 'home' && (
          <>
            <section className="hero">
              <div className="hero-window">
                <div className="hero-titlebar">
                  <span>Welcome to StoryFuse 95</span>
                  <span className="win95-controls" aria-hidden="true">
                    <span className="win95-ctrl">_</span>
                    <span className="win95-ctrl">□</span>
                    <span className="win95-ctrl">×</span>
                  </span>
                </div>
                <span className="eyebrow">NO SIGN-IN · UP TO 6 PLAYERS</span>
                <h1>One story.<em>Zero filter.</em></h1>
                <p className="hero-sub">
                  Host a room in one click and share the code or direct link with friends — or jump
                  straight into a hilarious quick-fire match against our built-in AI bots.
                </p>
                <div className="hero-actions">
                  <button className="primary" onClick={openHostModal} disabled={busy}>
                    {busy ? 'Creating...' : 'Host live room →'}
                  </button>
                  <button className="amber" onClick={startDemo}>Play vs AI bots ★</button>
                </div>
              </div>

              <div className="zine-card">
                <div className="zine-top">
                  <span>📄 opening_line.txt — Notepad</span>
                  <span className="stamp stamp-lime">{selectedGenre}</span>
                </div>
                <blockquote>“{openingLine}”</blockquote>
                <div className="zine-meta">
                  <span>{roomTitle}</span>
                  <span>{writeSeconds}s write · {VOTE_SECONDS}s vote</span>
                </div>
              </div>
            </section>

            <section className="hub-grid">
              <div className="panel">
                <div className="panel-head">
                  <h2>Host a Room (No Login!)</h2>
                  <button className="ghost" onClick={shufflePrompt}>Shuffle</button>
                </div>
                <div className="genre-pills">
                  {GENRES.map((g) => (
                    <button key={g} type="button" className={`genre-pill ${selectedGenre === g ? 'active' : ''}`} onClick={() => pickGenrePrompt(g)}>
                      {g}
                    </button>
                  ))}
                </div>
                <div className="room-form-grid">
                  <div>
                    <label className="field-label">Your nickname</label>
                    <input
                      value={callsign}
                      onChange={(e) => setCallsign(e.target.value)}
                      placeholder="Player 1"
                      maxLength={30}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !busy) {
                          e.preventDefault();
                          handleCreateRoom();
                        }
                      }}
                    />
                  </div>
                  <div>
                    <label className="field-label">Visibility</label>
                    <select value={visibility} onChange={(e) => setVisibility(e.target.value as 'public' | 'private')}>
                      <option value="public">Public (listed)</option>
                      <option value="private">Private (code/link only)</option>
                    </select>
                  </div>
                  <div>
                    <label className="field-label">Rounds</label>
                    <select value={maxRounds} onChange={(e) => setMaxRounds(Number(e.target.value))}>
                      {[3, 4, 5, 6, 8, 10].map((n) => <option key={n} value={n}>{n} rounds</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="field-label">Write timer</label>
                    <select value={writeSeconds} onChange={(e) => setWriteSeconds(Number(e.target.value))}>
                      {[20, 30, 45, 60].map((s) => <option key={s} value={s}>{s}s</option>)}
                    </select>
                  </div>
                </div>
                <div className="button-row">
                  <button className="primary" onClick={() => handleCreateRoom()} disabled={busy}>
                    Create room &amp; get link →
                  </button>
                  <button className="secondary" onClick={startDemo}>Play vs AI bots</button>
                </div>
              </div>

              <div className="panel">
                <div className="panel-head">
                  <h2>Join a Room</h2>
                  <select value={joinRole} onChange={(e) => setJoinRole(e.target.value as Role)} style={{ width: 112, padding: '3px 6px', fontSize: 11 }}>
                    <option value="player">Player</option>
                    <option value="spectator">Spectator</option>
                  </select>
                </div>
                <label className="field-label">Your nickname</label>
                <input
                  value={callsign}
                  onChange={(e) => setCallsign(e.target.value)}
                  placeholder="Guest"
                  maxLength={30}
                  style={{ marginBottom: 8 }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !busy && joinCode.length === 6) {
                      e.preventDefault();
                      handleJoinRoom(joinCode);
                    }
                  }}
                />
                <label className="field-label">6-character room code</label>
                <div className="join-row">
                  <input
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase().slice(0, 6))}
                    placeholder="AB12CD"
                    maxLength={6}
                    onKeyDown={(e) => e.key === 'Enter' && joinCode.length === 6 && handleJoinRoom(joinCode)}
                  />
                  <button className="primary" onClick={() => handleJoinRoom(joinCode)} disabled={busy || joinCode.length !== 6}>
                    Join
                  </button>
                </div>
                <label className="field-label">Open public rooms</label>
                {publicRooms.length === 0 ? (
                  <p className="hint" style={{ margin: '6px 0 0' }}>No public rooms open yet. Click Create room to start one!</p>
                ) : (
                  <div className="room-list">
                    {publicRooms.map((r) => (
                      <div className="room-row" key={r.code}>
                        <div>
                          <strong>{r.title}</strong>
                          <small>{r.code} · {r.players}/{r.maxPlayers} players · {r.phase}</small>
                        </div>
                        <button className="ghost" onClick={() => handleJoinRoom(r.code, joinRole)} disabled={busy}>Join</button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </>
        )}

        {/* LIVE MULTIPLAYER ROOM */}
        {screen === 'online' && liveRoom && (
          <section className="game-layout">
            <div className="main-col">
              <div className="panel">
                <div className="panel-head">
                  <h2>{liveRoom.title} — {liveRoom.phase.toUpperCase()}</h2>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <button className="ghost" onClick={() => copyText(liveRoom.code, 'code')}>
                      {copiedCode ? 'Copied code ✓' : `Code: ${liveRoom.code}`}
                    </button>
                    <button className="ghost" onClick={() => copyText(liveInviteUrl, 'link')}>
                      {copiedLink ? 'Copied link ✓' : 'Copy invite link'}
                    </button>
                  </div>
                </div>
                <div className="progress-rail">
                  {Array.from({ length: liveRoom.maxRounds }, (_, i) => {
                    const n = i + 1;
                    return <div key={n} className={`progress-seg ${n < liveRoom.round ? 'done' : n === liveRoom.round ? 'current' : ''}`} />;
                  })}
                </div>
                <div className="round-meta">
                  <span>Round {liveRoom.round} of {liveRoom.maxRounds}</span>
                  <span>{liveRoom.writeSeconds}s write · {liveRoom.voteSeconds}s vote · -1 pt timeout</span>
                </div>
                <div className="manuscript">
                  <div className="manuscript-head"><span>transcript.txt</span><span>{liveRoom.story.length + 1} {liveRoom.story.length + 1 === 1 ? 'line' : 'lines'}</span></div>
                  <div className="manuscript-line opening"><span className="ln">00</span><span>{liveRoom.openingLine}</span></div>
                  {liveRoom.story.map((line, i) => (
                    <div className="manuscript-line" key={line.id}>
                      <span className="ln">{String(i + 1).padStart(2, '0')}</span>
                      <span>{line.text}</span>
                    </div>
                  ))}
                  {liveRoom.phase === 'writing' && (
                    <div className="manuscript-line">
                      <span className="ln">{String(liveRoom.story.length + 1).padStart(2, '0')}</span>
                      <span style={{ color: '#666', fontStyle: 'italic' }}>Waiting for next line<span className="cursor-blink" /></span>
                    </div>
                  )}
                </div>
              </div>

              {liveRoom.phase === 'lobby' && (
                <div className="panel">
                  <div className="panel-head">
                    <h2>Lobby ({liveRoom.members.filter((m) => m.role === 'player').length}/{MAX_PLAYERS} players)</h2>
                    <button className="ghost" onClick={() => copyText(liveInviteUrl, 'link')}>
                      {copiedLink ? 'Link copied ✓' : 'Share invite link'}
                    </button>
                  </div>
                  <div className="participant-grid">
                    {liveRoom.members.map((m) => (
                      <div className={`participant-card ${m.isBot ? 'bot' : ''}`} key={m.id}>
                        <span className={`avatar ${m.isBot ? 'bot' : m.role === 'spectator' ? 'spec' : ''}`}>
                          {m.isBot ? 'AI' : m.name.slice(0, 1).toUpperCase()}
                        </span>
                        <div className="participant-info" style={{ flex: 1, minWidth: 0 }}>
                          <strong>{m.name}{m.host ? ' ★' : ''}</strong>
                          <span>{m.isBot ? 'AI BOT' : m.role}</span>
                        </div>
                        {isLiveHost && m.isBot && (
                          <button
                            className="ghost"
                            style={{ padding: '2px 6px', minHeight: 20, fontSize: 10 }}
                            title={`Remove ${m.name}`}
                            disabled={busy}
                            onClick={() => runLiveAction(() => removeLiveBot(liveRoom.code, playerId!, m.id), sfx.tick)}
                          >
                            ×
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                  <div className="button-row">
                    {isLiveHost ? (
                      <>
                        <button
                          className="primary"
                          onClick={() => runLiveAction(() => startLiveGame(liveRoom.code, playerId!), sfx.coin)}
                          disabled={busy || liveRoom.members.filter((m) => m.role === 'player').length < 2}
                        >
                          Start game →
                        </button>
                        <button
                          className="amber"
                          onClick={() => runLiveAction(() => addLiveBot(liveRoom.code, playerId!), sfx.coin)}
                          disabled={busy || liveRoom.members.filter((m) => m.role === 'player').length >= MAX_PLAYERS}
                        >
                          + Add bot
                        </button>
                      </>
                    ) : (
                      <p className="hint">Waiting for the host to start! Send friends the invite link above.</p>
                    )}
                    <button className="secondary" onClick={handleLeaveRoom}>Leave room</button>
                  </div>
                </div>
              )}

              {liveRoom.phase === 'writing' && (
                <div className="panel">
                  <div className="panel-head">
                    <h2>Round {liveRoom.round} — Write!</h2>
                    <span className="freq-pill">{liveRoom.entries.length}/{liveRoom.members.filter((m) => m.role === 'player').length} in</span>
                  </div>
                  {myLiveMember?.role === 'spectator' ? (
                    <p className="hint">Spectating — you can vote once submissions lock!</p>
                  ) : liveRoom.mySubmitted ? (
                    <p className="notice-text">Sentence locked in anonymously! Waiting on the rest of the room...</p>
                  ) : (
                    <>
                      <label className="field-label">Your short, witty sentence</label>
                      <textarea
                        value={liveSentence}
                        onChange={(e) => setLiveSentence(e.target.value)}
                        placeholder="Make it funny, weird, or unexpected!"
                        maxLength={MAX_SENTENCE_CHARS}
                        rows={2}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey && !busy && liveSentence.trim()) {
                            e.preventDefault();
                            runLiveAction(async () => {
                              await submitLiveSentence(liveRoom.code, playerId!, liveSentence);
                              setLiveSentence('');
                            }, sfx.transmit);
                          }
                        }}
                      />
                      <div className="form-foot">
                        <span>{liveSentence.length}/{MAX_SENTENCE_CHARS} · Enter to submit</span>
                        <button
                          className="primary"
                          disabled={busy || !liveSentence.trim()}
                          onClick={() =>
                            runLiveAction(async () => {
                              await submitLiveSentence(liveRoom.code, playerId!, liveSentence);
                              setLiveSentence('');
                            }, sfx.transmit)
                          }
                        >
                          Submit line ↗
                        </button>
                      </div>
                    </>
                  )}
                  <div className="signal-chips">
                    {liveRoom.entries.map((e) => <span className="chip" key={e.id}>TICKET #{String(e.number).padStart(2, '0')} ✓</span>)}
                  </div>
                  {isLiveHost && (
                    <div className="button-row">
                      <button className="secondary" onClick={() => runLiveAction(() => closeLiveWriting(liveRoom.code, playerId!))}>
                        Lock writing early →
                      </button>
                    </div>
                  )}
                </div>
              )}

              {liveRoom.phase === 'voting' && (
                <div className="panel">
                  <div className="panel-head">
                    <h2>Round {liveRoom.round} — Vote Blind!</h2>
                    <span className="freq-pill">{liveRoom.voteCount} votes</span>
                  </div>
                  <div className="ticket-grid">
                    {liveRoom.entries.map((e) => {
                      const own = myLiveMember?.role === 'player' && e.isOwn;
                      const votedThis = liveRoom.myVote === e.id;
                      const already = Boolean(liveRoom.myVote);
                      return (
                        <article key={e.id} className={`ticket-card ${own ? 'own' : ''} ${votedThis ? 'voted' : ''}`}>
                          <div className="ticket-top">
                            <span>TICKET #{String(e.number).padStart(2, '0')}</span>
                            <span className={`stamp ${own ? 'stamp-lime' : 'stamp-amber'}`}>
                              {own ? 'YOUR LINE' : votedThis ? 'VOTED' : 'ANONYMOUS'}
                            </span>
                          </div>
                          <p>{e.text}</p>
                          <div className="ticket-foot">
                            <span>{own ? 'Cannot vote for yourself.' : 'Author hidden on server.'}</span>
                            <button
                              disabled={busy || own || already}
                              onClick={() => runLiveAction(() => castLiveVote(liveRoom.code, playerId!, e.id), sfx.vote)}
                            >
                              {votedThis ? 'Voted ✓' : already ? 'Locked' : own ? 'Own line' : 'Vote ↗'}
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                  {isLiveHost && (
                    <div className="button-row">
                      <button className="secondary" onClick={() => runLiveAction(() => closeLiveVoting(liveRoom.code, playerId!))}>
                        Close voting early →
                      </button>
                    </div>
                  )}
                </div>
              )}

              {liveRoom.phase === 'results' && (
                <div className="panel">
                  <div className="panel-head">
                    <h2>Round {liveRoom.round} Results</h2>
                    <span className="stamp stamp-bright">AUTHORS STILL HIDDEN</span>
                  </div>
                  {(() => {
                    const maxV = Math.max(1, ...liveRoom.entries.map((e) => e.votes));
                    return liveRoom.entries.slice().sort((a, b) => b.votes - a.votes).map((e) => (
                      <div className={`result-row ${e.winning ? 'winner' : ''}`} key={e.id}>
                        <div style={{ flex: 1 }}>
                          <span className="eyebrow">TICKET #{String(e.number).padStart(2, '0')} {e.winning ? '· WINNER' : ''}</span>
                          <p>{e.text}</p>
                          <div className="vote-bar-track"><div className="vote-bar-fill" style={{ width: `${(e.votes / maxV) * 100}%` }} /></div>
                        </div>
                        <div className="result-score"><strong>{e.votes}</strong><small>votes</small></div>
                      </div>
                    ));
                  })()}
                  {isLiveHost && (
                    <div className="button-row">
                      <button className="primary" onClick={() => runLiveAction(() => nextLiveRound(liveRoom.code, playerId!))}>
                        {liveRoom.round >= liveRoom.maxRounds ? 'Reveal authors →' : 'Next round →'}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {liveRoom.phase === 'finished' && (
                <div className="panel">
                  <div className="panel-head">
                    <h2>Final Reveal!</h2>
                    <span className="stamp stamp-violet">REVEALED</span>
                  </div>
                  <div className="button-row" style={{ marginTop: 0, marginBottom: 12 }}>
                    <button className="violet" onClick={() => playReveal(liveRoom.story.length, setRevealCount)}>Play dramatic reveal ▶</button>
                    <button className="secondary" onClick={() => setRevealCount(liveRoom.story.length)}>Show all</button>
                  </div>
                  {liveRoom.story.slice(0, revealCount || liveRoom.story.length).map((line, i) => (
                    <div className="reveal-card winner" key={line.id}>
                      <div className="ticket-top">
                        <span>LINE {String(i + 1).padStart(2, '0')} · ROUND {line.round}</span>
                        <span className="stamp stamp-violet">{line.votes} votes</span>
                      </div>
                      <p>{line.text}</p>
                      <div className="reveal-author-bar">
                        <span>AUTHOR: <strong>{line.authorName}</strong></span>
                        <span>+3 pts</span>
                      </div>
                    </div>
                  ))}
                  <h3 style={{ marginTop: 16 }}>Final Standings</h3>
                  <div className="leaderboard">
                    {liveRoom.standings.map((p, i) => (
                      <div className={`leader-row ${i === 0 ? 'first' : ''}`} key={p.id}>
                        <span>{i + 1}. {p.name} {p.penalties > 0 ? `(-${p.penalties} timeout)` : ''}</span>
                        <strong>{p.points} pts</strong>
                      </div>
                    ))}
                  </div>
                  <div className="button-row">
                    {isLiveHost && (
                      <button
                        className="primary"
                        onClick={() => {
                          const fresh = pickFreshPrompt(undefined, liveRoom.openingLine);
                          runLiveAction(() => resetLiveRoom(liveRoom.code, playerId!, { title: fresh.title, genre: fresh.genre, openingLine: fresh.line }));
                        }}
                      >
                        Play again (new starter!)
                      </button>
                    )}
                    <button className="secondary" onClick={handleLeaveRoom}>Back home</button>
                  </div>
                </div>
              )}
            </div>

            <aside className="side-col" data-tab={sideTab}>
              <div className="side-tabs" role="tablist" aria-label="Sidebar view">
                <button
                  type="button"
                  role="tab"
                  aria-selected={sideTab === 'chat'}
                  className={sideTab === 'chat' ? 'active' : ''}
                  onClick={() => setSideTab('chat')}
                >
                  Chat ({liveRoom.chat?.length ?? 0})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={sideTab === 'info'}
                  className={sideTab === 'info' ? 'active' : ''}
                  onClick={() => setSideTab('info')}
                >
                  Room / Invite
                </button>
              </div>
              <ChatBox
                messages={liveRoom.chat || []}
                onSend={(text) => {
                  if (!playerId) return;
                  sendLiveChat(liveRoom.code, playerId, text).catch((err) =>
                    setErrorMsg(err instanceof Error ? err.message : 'Chat failed.')
                  );
                }}
              />
              <div className="side-info-group">
                <div className="panel">
                  <div className="panel-head"><h2>Room Info</h2></div>
                  <div className="stat-row"><strong>{liveRoom.members.filter((m) => m.role === 'player').length}/{MAX_PLAYERS}</strong><span>Players</span></div>
                  <div className="stat-row"><strong>{liveRoom.members.filter((m) => m.role === 'spectator').length}</strong><span>Spectators</span></div>
                  <div className="stat-row"><strong>{liveRoom.maxRounds}</strong><span>Rounds</span></div>
                </div>
                <div className="panel">
                  <div className="panel-head"><h2>Notice</h2></div>
                  <p className="notice-text">{liveRoom.notice}</p>
                </div>
                <div className="panel">
                  <div className="panel-head"><h2>Invite Friends</h2></div>
                  <p className="hint" style={{ margin: '0 0 8px' }}>No login required — just share:</p>
                  <div style={{ display: 'grid', gap: 6 }}>
                    <button className="primary" onClick={() => copyText(liveInviteUrl, 'link')}>
                      {copiedLink ? 'Link copied ✓' : 'Copy direct link'}
                    </button>
                    <button className="secondary" onClick={handleLeaveRoom}>Leave room</button>
                  </div>
                </div>
              </div>
            </aside>
          </section>
        )}

        {/* VS AI BOTS / DEMO */}
        {screen === 'demo' && (
          <section className="game-layout">
            <div className="main-col">
              <div className="panel">
                <div className="panel-head">
                  <h2>{game.title} — {game.phase.toUpperCase()}</h2>
                  <span className="freq-pill">VS AI BOTS</span>
                </div>
                <div className="progress-rail">
                  {Array.from({ length: game.maxRounds }, (_, i) => {
                    const n = i + 1;
                    return <div key={n} className={`progress-seg ${n < game.roundNumber ? 'done' : n === game.roundNumber ? 'current' : ''}`} />;
                  })}
                </div>
                <div className="round-meta">
                  <span>Round {game.roundNumber} of {game.maxRounds}</span>
                  <span>{game.secondsPerPhase}s write · {VOTE_SECONDS}s vote · -1 pt timeout</span>
                </div>
                <div className="manuscript">
                  <div className="manuscript-head"><span>transcript.txt</span><span>{game.story.length + 1} {game.story.length + 1 === 1 ? 'line' : 'lines'}</span></div>
                  <div className="manuscript-line opening"><span className="ln">00</span><span>{game.openingLine}</span></div>
                  {game.story.map((s, i) => (
                    <div className="manuscript-line" key={s.id}>
                      <span className="ln">{String(i + 1).padStart(2, '0')}</span>
                      <span>{s.text}</span>
                    </div>
                  ))}
                </div>
              </div>

              {game.phase === 'lobby' && (
                <div className="panel">
                  <div className="panel-head">
                    <h2>Lineup ({game.participants.filter((p) => p.role === 'player').length}/{MAX_PLAYERS})</h2>
                  </div>
                  <div className="participant-grid">
                    {game.participants.map((p) => (
                      <div className={`participant-card ${isBotId(p.id) ? 'bot' : ''}`} key={p.id}>
                        <span className={`avatar ${isBotId(p.id) ? 'bot' : p.role === 'spectator' ? 'spec' : ''}`}>{isBotId(p.id) ? 'AI' : p.name.slice(0, 1).toUpperCase()}</span>
                        <div className="participant-info"><strong>{p.name}</strong><span>{isBotId(p.id) ? 'AI BOT' : p.role}</span></div>
                      </div>
                    ))}
                  </div>
                  <div className="add-person">
                    <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Add human name" onKeyDown={(e) => e.key === 'Enter' && addDemoPerson()} />
                    <select value={newRole} onChange={(e) => setNewRole(e.target.value as Role)}>
                      <option value="player">Player</option>
                      <option value="spectator">Spectator</option>
                    </select>
                    <button onClick={addDemoPerson}>Add</button>
                  </div>
                  <div className="button-row">
                    <button className="amber" onClick={addBotToDemo} disabled={game.participants.filter((p) => p.role === 'player').length >= MAX_PLAYERS}>+ Add AI bot</button>
                    <button className="primary" onClick={startDemo}>Start →</button>
                  </div>
                </div>
              )}

              {game.phase === 'writing' && (
                <div className="panel">
                  <div className="panel-head">
                    <h2>Round {game.roundNumber} — Write!</h2>
                    <span className="freq-pill">{game.currentSubmissions.length}/{game.participants.filter((p) => p.role === 'player').length} in</span>
                  </div>
                  <label className="field-label">Acting as</label>
                  <select value={selectedId} onChange={(e) => setSelectedId(e.target.value)} style={{ marginBottom: 8 }}>
                    {game.participants.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.role}</option>)}
                  </select>
                  <label className="field-label">Your short, witty sentence</label>
                  <textarea
                    value={sentence}
                    onChange={(e) => setSentence(e.target.value)}
                    placeholder="Make it funny, weird, or unexpected!"
                    maxLength={MAX_SENTENCE_CHARS}
                    rows={2}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey && sentence.trim()) {
                        e.preventDefault();
                        updateDemo((s) => addSubmission(s, selectedId, sentence));
                        setSentence('');
                        sfx.transmit();
                      }
                    }}
                  />
                  <div className="form-foot">
                    <span>{sentence.length}/{MAX_SENTENCE_CHARS} · Enter to submit</span>
                    <button className="primary" onClick={() => { updateDemo((s) => addSubmission(s, selectedId, sentence)); setSentence(''); sfx.transmit(); }} disabled={!sentence.trim()}>
                      Submit line ↗
                    </button>
                  </div>
                  <div className="signal-chips">
                    {game.currentSubmissions.map((s, i) => <span className="chip" key={s.id}>TICKET #{String(i + 1).padStart(2, '0')} ✓</span>)}
                  </div>
                  <div className="button-row">
                    <button className="secondary" onClick={() => { updateDemo(closeWriting); sfx.phaseChange(); }}>Lock &amp; vote →</button>
                  </div>
                </div>
              )}

              {game.phase === 'voting' && (
                <div className="panel">
                  <div className="panel-head">
                    <h2>Round {game.roundNumber} — Vote Blind!</h2>
                    <span className="freq-pill">{demoTotalVotes} votes</span>
                  </div>
                  <label className="field-label">Voting as</label>
                  <select value={selectedId} onChange={(e) => setSelectedId(e.target.value)}>
                    {game.participants.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.role}</option>)}
                  </select>
                  <div className="ticket-grid">
                    {game.currentSubmissions.map((s, i) => {
                      const own = demoSelected?.role === 'player' && s.authorId === selectedId;
                      const already = Boolean(game.currentVotes[selectedId]);
                      const votedThis = game.currentVotes[selectedId] === s.id;
                      return (
                        <article className={`ticket-card ${own ? 'own' : ''} ${votedThis ? 'voted' : ''}`} key={s.id}>
                          <div className="ticket-top">
                            <span>TICKET #{String(i + 1).padStart(2, '0')}</span>
                            <span className={`stamp ${own ? 'stamp-lime' : 'stamp-amber'}`}>{own ? 'YOUR LINE' : votedThis ? 'VOTED' : 'ANONYMOUS'}</span>
                          </div>
                          <p>{s.text}</p>
                          <div className="ticket-foot">
                            <span>{own ? 'Cannot self-vote.' : 'Author hidden.'}</span>
                            <button disabled={already || own} onClick={() => { updateDemo((g) => castVote(g, selectedId, s.id)); sfx.vote(); }}>
                              {votedThis ? 'Voted ✓' : already ? 'Locked' : own ? 'Own line' : 'Vote ↗'}
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                  <div className="button-row">
                    <button
                      className="secondary"
                      onClick={() => {
                        const next = closeVoting(game);
                        setGame(next);
                        if (next.phase === 'results') {
                          const high = Math.max(...next.currentSubmissions.map((s) => s.votes));
                          const tied = next.currentSubmissions.filter((s) => s.votes === high && high > 0);
                          const winner = next.currentSubmissions.find((s) => s.winning);
                          if (tied.length > 1 && winner) {
                            const candidates = tied.map((s) => ({
                              id: s.id,
                              label: `TICKET #${String(next.currentSubmissions.findIndex((x) => x.id === s.id) + 1).padStart(2, '0')}`,
                              text: s.text,
                              votes: s.votes,
                            }));
                            setTieState({ candidates, winnerId: winner.id });
                          } else {
                            sfx.phaseChange();
                          }
                        }
                      }}
                    >
                      Close voting &amp; tally →
                    </button>
                  </div>
                </div>
              )}

              {game.phase === 'results' && (
                <div className="panel">
                  <div className="panel-head"><h2>Round {game.roundNumber} Results</h2><span className="stamp stamp-bright">AUTHORS HIDDEN</span></div>
                  {(() => {
                    const maxV = Math.max(1, ...game.currentSubmissions.map((s) => s.votes));
                    return game.currentSubmissions.slice().sort((a, b) => b.votes - a.votes).map((s, i) => (
                      <div className={`result-row ${s.winning ? 'winner' : ''}`} key={s.id}>
                        <div style={{ flex: 1 }}>
                          <span className="eyebrow">TICKET {i + 1} {s.winning ? '· WINNER' : ''}</span>
                          <p>{s.text}</p>
                          <div className="vote-bar-track"><div className="vote-bar-fill" style={{ width: `${(s.votes / maxV) * 100}%` }} /></div>
                        </div>
                        <div className="result-score"><strong>{s.votes}</strong><small>votes</small></div>
                      </div>
                    ));
                  })()}
                  <div className="button-row">
                    <button className="primary" onClick={() => { updateDemo(advanceOrReveal); sfx.phaseChange(); }}>
                      {game.roundNumber >= game.maxRounds ? 'Reveal authors →' : 'Next round →'}
                    </button>
                  </div>
                </div>
              )}

              {(game.phase === 'reveal' || game.phase === 'finished') && (
                <div className="panel">
                  <div className="panel-head"><h2>Final Reveal — Human vs AI</h2><span className="stamp stamp-violet">REVEALED</span></div>
                  <div className="button-row" style={{ marginTop: 0, marginBottom: 12 }}>
                    <button className="violet" onClick={() => playReveal(game.story.length, setDemoRevealCount)}>Play dramatic reveal ▶</button>
                    <button className="secondary" onClick={() => setDemoRevealCount(game.story.length)}>Show all</button>
                  </div>
                  {(() => {
                    const hw = game.story.filter((s) => !isBotId(s.authorId)).length;
                    const bw = game.story.filter((s) => isBotId(s.authorId)).length;
                    return (
                      <div className="signal-chips" style={{ marginTop: 0, marginBottom: 12 }}>
                        <span className="chip">HUMANS: {hw}</span>
                        <span className="chip bot-chip">AI BOTS: {bw}</span>
                        <span className="chip">{hw > bw ? 'HUMANS WIN!' : bw > hw ? 'AI WINS!' : 'DEAD HEAT!'}</span>
                      </div>
                    );
                  })()}
                  {game.story.slice(0, demoRevealCount || game.story.length).map((s, i) => {
                    const author = game.participants.find((p) => p.id === s.authorId);
                    const bot = isBotId(s.authorId);
                    return (
                      <div className="reveal-card winner" key={s.id}>
                        <div className="ticket-top">
                          <span>LINE {String(i + 1).padStart(2, '0')} · {bot ? 'AI BOT' : 'HUMAN'}</span>
                          <span className={`stamp ${bot ? 'stamp-amber' : 'stamp-violet'}`}>{s.votes} votes</span>
                        </div>
                        <p>{s.text}</p>
                        <div className="reveal-author-bar"><span>AUTHOR: <strong>{author?.name ?? 'Unknown'}</strong></span><span>+3 pts</span></div>
                      </div>
                    );
                  })}
                  <h3 style={{ marginTop: 16 }}>Final Standings</h3>
                  <div className="leaderboard">
                    {game.participants.filter((p) => p.role === 'player').sort((a, b) => (demoScores[b.id] ?? 0) - (demoScores[a.id] ?? 0)).map((p, i) => (
                      <div className={`leader-row ${i === 0 ? 'first' : ''}`} key={p.id}>
                        <span>{i + 1}. {p.name} {isBotId(p.id) ? '(AI)' : '(YOU)'} {(game.penalties[p.id] ?? 0) > 0 ? `(-${game.penalties[p.id]} timeout)` : ''}</span>
                        <strong>{demoScores[p.id] ?? 0} pts</strong>
                      </div>
                    ))}
                  </div>
                  <div className="button-row">
                    <button className="primary" onClick={startDemo}>Play again (new starter!)</button>
                    <button className="secondary" onClick={() => updateDemo(finishReveal)}>Lock story</button>
                    <button className="secondary" onClick={() => setScreen('home')}>Back home</button>
                  </div>
                </div>
              )}
            </div>

            <aside className="side-col" data-tab={sideTab}>
              <div className="side-tabs" role="tablist" aria-label="Sidebar view">
                <button
                  type="button"
                  role="tab"
                  aria-selected={sideTab === 'chat'}
                  className={sideTab === 'chat' ? 'active' : ''}
                  onClick={() => setSideTab('chat')}
                >
                  Chat ({demoChat.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={sideTab === 'info'}
                  className={sideTab === 'info' ? 'active' : ''}
                  onClick={() => setSideTab('info')}
                >
                  Status
                </button>
              </div>
              <ChatBox
                messages={demoChat}
                onSend={sendDemoChat}
                title="chat.exe — Bot Chaos"
              />
              <div className="side-info-group">
                <div className="panel">
                  <div className="panel-head"><h2>Status</h2></div>
                  <div className="stat-row"><strong>{game.participants.filter((p) => p.role === 'player').length}/{MAX_PLAYERS}</strong><span>Players</span></div>
                  <div className="stat-row"><strong>{game.maxRounds}</strong><span>Rounds</span></div>
                </div>
                <div className="panel">
                  <div className="panel-head"><h2>Notice</h2></div>
                  <p className="notice-text">{game.notice}</p>
                </div>
                <div className="panel">
                  <button className="ghost" style={{ width: '100%' }} onClick={() => setScreen('home')}>← Exit</button>
                </div>
              </div>
            </aside>
          </section>
        )}

        <footer>
          <span>StoryFuse 95 — No login required · Up to 6 players</span>
          <span>HTML5 Edition</span>
        </footer>
      </main>

      {showHostModal && (
        <div className="win95-modal-backdrop" role="dialog" aria-modal="true" aria-label="Host Nickname">
          <div className="win95-window" style={{ width: 'min(400px, 100%)', padding: 3 }}>
            <div className="win95-titlebar">
              <span>nickname.exe — Host a Room</span>
              <span className="win95-controls" aria-hidden="true">
                <button
                  className="win95-ctrl"
                  style={{ minHeight: 15, padding: 0 }}
                  onClick={() => setShowHostModal(false)}
                  aria-label="Close"
                >
                  ×
                </button>
              </span>
            </div>
            <div className="win95-body">
              <p style={{ margin: '0 0 10px', fontSize: 13 }}>
                Pick your host nickname before opening the room. Friends will see this in the lobby and chat.
              </p>
              <label className="field-label" htmlFor="host-nickname-input">Your nickname</label>
              <input
                id="host-nickname-input"
                autoFocus
                value={hostDraft}
                onChange={(e) => setHostDraft(e.target.value)}
                placeholder="e.g. CaptainChaos"
                maxLength={30}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && hostDraft.trim()) {
                    handleCreateRoom(hostDraft);
                  } else if (e.key === 'Escape') {
                    setShowHostModal(false);
                  }
                }}
              />
              <div className="button-row" style={{ justifyContent: 'flex-end' }}>
                <button className="secondary" onClick={() => setShowHostModal(false)}>Cancel</button>
                <button
                  className="primary"
                  disabled={busy || !hostDraft.trim()}
                  onClick={() => handleCreateRoom(hostDraft)}
                >
                  Create room →
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showWake && !serverReady && !wakeDismissed && (
        <WakeScreen
          elapsedSec={wakeElapsed}
          onPlayOffline={() => {
            setWakeDismissed(true);
            startDemo();
          }}
        />
      )}

      {tieState && (
        <TieBreakerModal candidates={tieState.candidates} winnerId={tieState.winnerId} onDone={() => setTieState(null)} />
      )}

      <div className="win95-taskbar" role="toolbar" aria-label="Windows 95 Taskbar">
        <div className="taskbar-left">
          <button className="start-btn" onClick={() => setScreen('home')}>🪟 Start</button>
          <span className="task-item">
            {screen === 'online' && liveRoom ? 'Live Game' : screen === 'demo' ? 'Vs AI Bots' : 'StoryFuse 95'}
          </span>
          {(screen === 'online' || screen === 'demo') && (
            <button
              className="ghost taskbar-rules-btn"
              onClick={() => setShowRules((v) => !v)}
              title="Toggle Rules"
            >
              Rules
            </button>
          )}
        </div>

        <div className="taskbar-center">
          {screen === 'demo' && (game.phase === 'writing' || game.phase === 'voting' || game.phase === 'results') && (
            <DialTimer
              variant="taskbar"
              deadlineMs={demoDeadlineMs}
              totalSeconds={
                game.phase === 'results'
                  ? RESULTS_SECONDS
                  : game.phase === 'voting'
                    ? VOTE_SECONDS
                    : game.secondsPerPhase
              }
              active
              label={game.phase === 'results' ? 'NEXT' : game.phase === 'voting' ? 'VOTE' : 'WRITE'}
              subtext={game.phase === 'results' ? 'auto-next' : '-1 pt timeout'}
              onExpire={handleDemoTimeout}
            />
          )}

          {screen === 'online' && liveRoom && (liveRoom.phase === 'writing' || liveRoom.phase === 'voting' || liveRoom.phase === 'results') && (
            <DialTimer
              variant="taskbar"
              deadlineMs={liveRoom.deadlineMs}
              totalSeconds={
                liveRoom.phase === 'results'
                  ? RESULTS_SECONDS
                  : liveRoom.phase === 'voting'
                    ? liveRoom.voteSeconds
                    : liveRoom.writeSeconds
              }
              active
              label={liveRoom.phase === 'results' ? 'NEXT' : liveRoom.phase === 'voting' ? 'VOTE' : 'WRITE'}
              subtext={liveRoom.phase === 'results' ? 'auto-next' : '-1 pt timeout'}
            />
          )}
        </div>

        <div className="taskbar-tray">
          <RadioBar serverReady={serverReady} />
          <button className="ghost" style={{ padding: '1px 6px', minHeight: 20, fontSize: 10 }} onClick={toggleMute} aria-label="Toggle sound">
            {muted ? '🔇' : '🔊'}
          </button>
          <span className="taskbar-clock">{clockText}</span>
        </div>
      </div>
    </>
  );
}
