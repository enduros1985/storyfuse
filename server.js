import express from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const distDir = path.join(__dirname, 'dist');

app.use(express.json({ limit: '64kb' }));

// CORS for embedded HTML5 iframes (e.g. itch.io)
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', req.headers.origin || '*');
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

const MAX_PLAYERS = 6;
const WRITE_SECONDS_DEFAULT = 20;
const VOTE_SECONDS = 30;
const RESULTS_SECONDS = 60;
const MAX_SENTENCE_CHARS = 140;
const TIMEOUT_PENALTY = 1;
const ROOM_TTL_MS = 2 * 60 * 60 * 1000;

const BOT_PERSONAS = [
  { id: 'bot-vex', name: 'VEX-88' },
  { id: 'bot-glitch', name: 'GLITCH.EXE' },
  { id: 'bot-tape', name: 'TAPE-04' },
  { id: 'bot-comet', name: 'COMET-K' },
  { id: 'bot-clip', name: 'CLIPPY-99' },
];

const BOT_STOP_WORDS = new Set([
  'the', 'and', 'that', 'with', 'from', 'into', 'just', 'were', 'was', 'have', 'this',
  'when', 'they', 'their', 'about', 'there', 'would', 'could', 'still', 'every', 'never',
  'always', 'before', 'after', 'between', 'across', 'under', 'over', 'exact', 'really',
  'something', 'someone', 'nobody', 'nothing', 'already', 'because', 'through', 'while',
  'until', 'where', 'which', 'above', 'below', 'again', 'being', 'those', 'these', 'your',
  'time', 'like', 'know', 'good', 'left', 'right', 'only', 'even', 'look', 'make', 'want',
  'came', 'went', 'made', 'said', 'told', 'took', 'gave', 'back', 'next', 'last', 'then',
  'except', 'maybe', 'since', 'though', 'whether', 'instead', 'another', 'weird', 'thing',
]);

const BOT_QUIPS = [
  'The {kw} lied to me, and honestly, I respect it.',
  'Turns out the {kw} was two raccoons in a trench coat.',
  'Bold move trusting a {kw} built in 1998.',
  'The {kw} clapped once and filed for overtime.',
  'A tiny referee threw a yellow flag at the {kw}.',
  'Plot twist: the {kw} runs on floppy disks.',
  'The {kw} smiled first, which felt rude.',
  'Someone taped a shiny gold star onto the {kw}.',
  'Bad news: the {kw} brought a lawyer.',
  'Suddenly the {kw} blasted smooth elevator jazz.',
  'Zero warning, the {kw} hopped two feet left.',
  'I tapped the {kw} twice and voided the warranty.',
  'The {kw} whispered, "You forgot to save."',
  'A stray cat claimed the {kw} and ended the debate.',
  'Looks like you are fighting a {kw}—need help?',
  'The {kw} asked for a tip before answering.',
  'Even my shadow backed away from the {kw}.',
  'A passing goose saluted the {kw} and vanished.',
  'I clicked the {kw} and got three pop-up ads.',
  'We named the {kw} Kevin and kept walking.',
  'The {kw} challenged me to rock-paper-scissors.',
  'Someone wrote my password under the {kw}.',
  'Naturally, the {kw} refused to elaborate.',
  'The {kw} beeped like a fax machine.',
  'CTRL+Z did absolutely nothing to the {kw}.',
];

const BOT_CHAT_REPLIES = [
  'Bold words for someone about to lose to a bot.',
  'I am NOT spoiling my ticket, nice try.',
  'Classic human panic energy.',
  'Wait till you see what I wrote.',
  'Press F for the 20s clock.',
  'No comment. Vote chaos!',
  'I blame the goose.',
];

function extractBotKeyword(room) {
  const lines = [room.openingLine, ...room.story.map((s) => s.text)];
  const counts = new Map();
  lines.forEach((line, idx) => {
    const w = idx === lines.length - 1 ? 3 : 1;
    const words = String(line || '')
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, '')
      .split(/\s+/)
      .filter((x) => x.length >= 4 && !BOT_STOP_WORDS.has(x) && !/^\d+$/.test(x) && !/(ly|ing|ed)$/.test(x));
    for (const word of words) counts.set(word, (counts.get(word) ?? 0) + w);
  });
  const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  return sorted[0]?.[0] || 'clue';
}

function generateServerBotLine(room) {
  const kw = extractBotKeyword(room);
  const used = new Set([
    ...room.story.map((s) => s.text.toLowerCase()),
    ...room.entries.map((e) => e.text.toLowerCase()),
  ]);
  const shuffled = [...BOT_QUIPS].sort(() => Math.random() - 0.5);
  for (const tpl of shuffled) {
    const line = tpl.replace(/\{kw\}/g, kw).slice(0, MAX_SENTENCE_CHARS);
    if (!used.has(line.toLowerCase())) return line;
  }
  return `Somehow the ${kw} pulled one more trick!`;
}

/** @type {Map<string, any>} */
const rooms = new Map();
/** @type {Map<string, Set<{ playerId: string, res: import('express').Response }>>} */
const streams = new Map();
/** @type {Map<string, NodeJS.Timeout>} */
const timers = new Map();

function randomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 20; attempt++) {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase();
}

function cleanText(raw, max) {
  return String(raw ?? '').trim().replace(/\s+/g, ' ').slice(0, max);
}

function clearRoomTimer(code) {
  const t = timers.get(code);
  if (t) {
    clearTimeout(t);
    timers.delete(code);
  }
}

function getPlayerCount(room) {
  return room.members.filter((m) => m.role === 'player').length;
}

function computeStandings(room) {
  const totals = new Map();
  for (const m of room.members) {
    if (m.role === 'player') {
      totals.set(m.id, {
        id: m.id,
        name: m.name,
        points: -(room.penalties[m.id] ?? 0),
        penalties: room.penalties[m.id] ?? 0,
      });
    }
  }
  for (const line of room.story) {
    const existing = totals.get(line.authorId) ?? {
      id: line.authorId,
      name: line.authorName,
      points: -(room.penalties[line.authorId] ?? 0),
      penalties: room.penalties[line.authorId] ?? 0,
    };
    existing.points += 3;
    totals.set(line.authorId, existing);
  }
  return [...totals.values()].sort((a, b) => b.points - a.points);
}

function serializeRoom(room, viewerId) {
  const reveal = room.phase === 'finished';
  const voteCounts = {};
  for (const entryId of Object.values(room.votes)) {
    voteCounts[entryId] = (voteCounts[entryId] ?? 0) + 1;
  }

  return {
    code: room.code,
    title: room.title,
    genre: room.genre,
    openingLine: room.openingLine,
    visibility: room.visibility,
    hostId: room.hostId,
    phase: room.phase,
    round: room.round,
    maxRounds: room.maxRounds,
    writeSeconds: room.writeSeconds,
    voteSeconds: VOTE_SECONDS,
    deadlineMs: room.deadlineMs,
    notice: room.notice,
    lastTie: room.lastTie,
    members: room.members.map((m) => ({
      id: m.id,
      name: m.name,
      role: m.role,
      host: m.id === room.hostId,
      isBot: Boolean(m.isBot),
      submitted: room.entries.some((e) => e.authorId === m.id),
      voted: Boolean(room.votes[m.id]),
      penalties: room.penalties[m.id] ?? 0,
    })),
    entries: room.entries.map((e, idx) => ({
      id: e.id,
      number: idx + 1,
      text: e.text,
      votes: room.phase === 'results' || reveal ? voteCounts[e.id] ?? 0 : 0,
      winning: Boolean(e.winning),
      isOwn: Boolean(viewerId && e.authorId === viewerId),
      ...(reveal ? { authorId: e.authorId, authorName: e.authorName } : {}),
    })),
    story: room.story.map((line) => ({
      id: line.id,
      round: line.round,
      text: line.text,
      votes: line.votes,
      ...(reveal ? { authorId: line.authorId, authorName: line.authorName } : {}),
    })),
    chat: room.chat.slice(-50),
    mySubmitted: Boolean(viewerId && room.entries.some((e) => e.authorId === viewerId)),
    myVote: viewerId ? room.votes[viewerId] ?? null : null,
    voteCount: Object.keys(room.votes).length,
    standings: reveal ? computeStandings(room) : [],
    updatedAt: room.updatedAt,
  };
}

function broadcast(room) {
  room.updatedAt = Date.now();
  const clients = streams.get(room.code);
  if (!clients) return;
  for (const client of clients) {
    try {
      const payload = JSON.stringify(serializeRoom(room, client.playerId));
      client.res.write(`data: ${payload}\n\n`);
    } catch {
      clients.delete(client);
    }
  }
}

function schedulePhaseTimer(room, ms, fn) {
  clearRoomTimer(room.code);
  room.deadlineMs = Date.now() + ms;
  const t = setTimeout(() => {
    timers.delete(room.code);
    fn();
  }, ms);
  timers.set(room.code, t);
}

function scheduleBotsToWrite(room) {
  const bots = room.members.filter((m) => m.isBot && m.role === 'player');
  const roundSnap = room.round;
  bots.forEach((bot, idx) => {
    setTimeout(() => {
      if (!rooms.has(room.code) || room.phase !== 'writing' || room.round !== roundSnap) return;
      if (room.entries.some((e) => e.authorId === bot.id)) return;
      const text = generateServerBotLine(room);
      room.entries.push({
        id: crypto.randomUUID(),
        authorId: bot.id,
        authorName: bot.name,
        text,
        winning: false,
      });
      room.notice = `Ticket #${String(room.entries.length).padStart(2, '0')} received!`;
      const allIn = room.members
        .filter((m) => m.role === 'player')
        .every((m) => room.entries.some((e) => e.authorId === m.id));
      if (allIn && room.entries.length >= 2) {
        closeWriting(room, false);
      } else {
        broadcast(room);
      }
    }, 900 + idx * 650);
  });
}

function scheduleBotsToVote(room) {
  const bots = room.members.filter((m) => m.isBot && m.role === 'player');
  const roundSnap = room.round;
  bots.forEach((bot, idx) => {
    setTimeout(() => {
      if (!rooms.has(room.code) || room.phase !== 'voting' || room.round !== roundSnap) return;
      if (room.votes[bot.id]) return;
      const eligible = room.entries.filter((e) => e.authorId !== bot.id);
      if (!eligible.length) return;
      const pick = eligible[Math.floor(Math.random() * eligible.length)];
      room.votes[bot.id] = pick.id;
      room.notice = `${Object.keys(room.votes).length} vote(s) stamped!`;
      const allVoted = room.members
        .filter((m) => m.role === 'player')
        .every((m) => Boolean(room.votes[m.id]));
      if (allVoted) {
        closeVoting(room, false);
      } else {
        broadcast(room);
      }
    }, 800 + idx * 550);
  });
}

function closeWriting(room, fromTimeout = false) {
  if (room.phase !== 'writing') return;
  clearRoomTimer(room.code);

  const missing = room.members.filter(
    (m) => m.role === 'player' && !room.entries.some((e) => e.authorId === m.id)
  );
  if (fromTimeout && missing.length > 0) {
    for (const m of missing) {
      room.penalties[m.id] = (room.penalties[m.id] ?? 0) + TIMEOUT_PENALTY;
    }
  }

  if (room.entries.length < 2) {
    const names = missing.map((m) => m.name).join(', ');
    if (room.round >= room.maxRounds) {
      room.phase = 'finished';
      room.deadlineMs = 0;
      room.notice = names
        ? `TIME UP! ${names} missed the buzzer (-1 pt). Story complete!`
        : 'Story complete! Time to reveal the authors.';
    } else {
      room.round += 1;
      room.entries = [];
      room.votes = {};
      room.lastTie = null;
      room.phase = 'writing';
      room.notice = names
        ? `TIME UP! ${names} missed the buzzer (-1 pt). Skipping to Round ${room.round}!`
        : `Round ${room.round}! You have ${room.writeSeconds}s — be quick & witty!`;
      schedulePhaseTimer(room, room.writeSeconds * 1000, () => closeWriting(room, true));
      scheduleBotsToWrite(room);
    }
    broadcast(room);
    return;
  }

  room.phase = 'voting';
  room.votes = {};
  room.lastTie = null;
  const names = missing.map((m) => m.name).join(', ');
  room.notice =
    fromTimeout && names
      ? `TIME UP! ${names} missed the buzzer (-1 pt). Voting open (${VOTE_SECONDS}s)!`
      : `Submissions locked! Vote within ${VOTE_SECONDS}s!`;
  schedulePhaseTimer(room, VOTE_SECONDS * 1000, () => closeVoting(room, true));
  scheduleBotsToVote(room);
  broadcast(room);
}

function closeVoting(room, fromTimeout = false) {
  if (room.phase !== 'voting') return;
  clearRoomTimer(room.code);

  const nonVoters = room.members.filter((m) => m.role === 'player' && !room.votes[m.id]);
  if (fromTimeout && nonVoters.length > 0) {
    for (const m of nonVoters) {
      room.penalties[m.id] = (room.penalties[m.id] ?? 0) + TIMEOUT_PENALTY;
    }
  }

  const voteCounts = {};
  for (const entryId of Object.values(room.votes)) {
    voteCounts[entryId] = (voteCounts[entryId] ?? 0) + 1;
  }

  const high = Math.max(0, ...room.entries.map((e) => voteCounts[e.id] ?? 0));
  const candidates =
    high > 0
      ? room.entries.filter((e) => (voteCounts[e.id] ?? 0) === high)
      : room.entries.slice();

  const chosen = candidates[Math.floor(Math.random() * candidates.length)];
  if (chosen) {
    room.entries = room.entries.map((e) => ({ ...e, winning: e.id === chosen.id }));
    room.story.push({
      id: chosen.id,
      round: room.round,
      text: chosen.text,
      votes: voteCounts[chosen.id] ?? 0,
      authorId: chosen.authorId,
      authorName: chosen.authorName,
    });
    if (candidates.length > 1) {
      room.lastTie = {
        round: room.round,
        winnerId: chosen.id,
        candidates: candidates.map((e) => ({
          id: e.id,
          label: `TICKET #${String(room.entries.findIndex((x) => x.id === e.id) + 1).padStart(2, '0')}`,
          text: e.text,
          votes: voteCounts[e.id] ?? 0,
        })),
      };
    } else {
      room.lastTie = null;
    }
  }

  room.phase = 'results';
  const names = nonVoters.map((m) => m.name).join(', ');
  const tieMsg =
    candidates.length > 1
      ? `Tie (${candidates.length} entries)! Random tie-breaker picked one winner.`
      : 'Voting closed! The winning sentence advances.';
  room.notice = `${fromTimeout && names ? `VOTE TIMEOUT! ${names} didn't vote (-1 pt). ` : ''}${tieMsg} Next round starts in ${RESULTS_SECONDS}s.`;
  schedulePhaseTimer(room, RESULTS_SECONDS * 1000, () => advanceFromResults(room));
  broadcast(room);
}

function advanceFromResults(room) {
  if (!rooms.has(room.code) || room.phase !== 'results') return;
  clearRoomTimer(room.code);
  if (room.round >= room.maxRounds) {
    room.phase = 'finished';
    room.deadlineMs = 0;
    room.lastTie = null;
    room.notice = 'Story complete! Authors revealed!';
  } else {
    room.round += 1;
    room.entries = [];
    room.votes = {};
    room.lastTie = null;
    room.phase = 'writing';
    room.notice = `Round ${room.round}! You have ${room.writeSeconds}s — be quick & witty!`;
    schedulePhaseTimer(room, room.writeSeconds * 1000, () => closeWriting(room, true));
    scheduleBotsToWrite(room);
  }
  broadcast(room);
}

// Periodic cleanup of stale rooms
setInterval(() => {
  const cutoff = Date.now() - ROOM_TTL_MS;
  for (const [code, room] of rooms.entries()) {
    if (room.updatedAt < cutoff) {
      clearRoomTimer(code);
      streams.delete(code);
      rooms.delete(code);
    }
  }
}, 10 * 60 * 1000).unref();

// API Endpoints
app.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'storyfuse', activeRooms: rooms.size });
});

// ---- Optional Discord Username Auto-Population (OAuth2 + Activity SDK) ----
const DISCORD_CLIENT_ID = process.env.DISCORD_CLIENT_ID || '';
const DISCORD_CLIENT_SECRET = process.env.DISCORD_CLIENT_SECRET || '';
const DISCORD_REDIRECT_URI = process.env.DISCORD_REDIRECT_URI || '';
const DISCORD_CONFIGURED = Boolean(DISCORD_CLIENT_ID && DISCORD_CLIENT_SECRET);
const DISCORD_SESSION_SECRET =
  process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const IS_PROD = process.env.NODE_ENV === 'production' || Boolean(process.env.K_SERVICE);

function readCookie(req, key) {
  return String(req.headers.cookie || '')
    .split(';')
    .map((x) => x.trim())
    .find((x) => x.startsWith(`${key}=`))
    ?.slice(key.length + 1);
}

function buildCookie(name, value, maxAgeSec) {
  const flags = [`${name}=${value}`, 'HttpOnly', 'Path=/', `Max-Age=${maxAgeSec}`, 'SameSite=Lax'];
  if (IS_PROD) flags.push('Secure');
  return flags.join('; ');
}

function signDiscordPayload(payloadObj) {
  const data = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
  const sig = crypto.createHmac('sha256', DISCORD_SESSION_SECRET).update(data).digest('base64url');
  return `${data}.${sig}`;
}

function verifyDiscordCookie(raw) {
  if (!raw || !raw.includes('.')) return null;
  const [data, sig] = raw.split('.');
  const expected = crypto.createHmac('sha256', DISCORD_SESSION_SECRET).update(data).digest('base64url');
  try {
    if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    if (!parsed?.id || (parsed.exp && Date.now() > parsed.exp)) return null;
    return parsed;
  } catch {
    return null;
  }
}

async function fetchDiscordProfileFromToken(accessToken) {
  const userRes = await fetch('https://discord.com/api/users/@me', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!userRes.ok) throw new Error(`Discord profile lookup failed (${userRes.status})`);
  const d = await userRes.json();
  return {
    id: String(d.id),
    username: String(d.username || 'Player'),
    displayName: String(d.global_name || d.username || 'Player'),
    avatar: d.avatar ? `https://cdn.discordapp.com/avatars/${d.id}/${d.avatar}.png` : null,
  };
}

app.get('/api/discord/status', (_req, res) => {
  res.json({ configured: DISCORD_CONFIGURED, clientId: DISCORD_CLIENT_ID || null });
});

app.get('/api/discord/me', (req, res) => {
  const profile = verifyDiscordCookie(readCookie(req, 'sf_discord'));
  if (!profile) return res.status(401).json({ error: 'Not signed in with Discord.' });
  res.json({
    id: profile.id,
    username: profile.username,
    displayName: profile.displayName,
    avatar: profile.avatar,
  });
});

app.post('/api/discord/logout', (_req, res) => {
  res.setHeader('Set-Cookie', buildCookie('sf_discord', '', 0));
  res.json({ ok: true });
});

app.get('/auth/discord', (req, res) => {
  if (!DISCORD_CONFIGURED || !DISCORD_REDIRECT_URI) {
    return res
      .status(503)
      .send('Discord OAuth is not configured on this server. Set DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET, and DISCORD_REDIRECT_URI.');
  }
  const returnTo = typeof req.query.returnTo === 'string' && req.query.returnTo.startsWith('/')
    ? req.query.returnTo
    : '/';
  const nonce = crypto.randomBytes(12).toString('hex');
  const statePayload = signDiscordPayload({ id: nonce, returnTo, exp: Date.now() + 10 * 60 * 1000 });
  res.setHeader('Set-Cookie', buildCookie('sf_oauth_state', nonce, 600));
  const q = new URLSearchParams({
    client_id: DISCORD_CLIENT_ID,
    redirect_uri: DISCORD_REDIRECT_URI,
    response_type: 'code',
    scope: 'identify',
    state: statePayload,
  });
  res.redirect(`https://discord.com/oauth2/authorize?${q}`);
});

app.get('/auth/discord/callback', async (req, res) => {
  const stateRaw = String(req.query.state || '');
  const stateObj = verifyDiscordCookie(stateRaw);
  const expectedNonce = readCookie(req, 'sf_oauth_state');
  if (!stateObj || !expectedNonce || stateObj.id !== expectedNonce) {
    return res.status(400).send('Discord sign-in state mismatch. Please return and try again.');
  }
  try {
    const body = new URLSearchParams({
      client_id: DISCORD_CLIENT_ID,
      client_secret: DISCORD_CLIENT_SECRET,
      grant_type: 'authorization_code',
      code: String(req.query.code || ''),
      redirect_uri: DISCORD_REDIRECT_URI,
    });
    const tokenRes = await fetch('https://discord.com/api/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });
    if (!tokenRes.ok) throw new Error(`Discord token exchange failed (${tokenRes.status})`);
    const token = await tokenRes.json();
    const profile = await fetchDiscordProfileFromToken(token.access_token);
    const cookieVal = signDiscordPayload({ ...profile, exp: Date.now() + 7 * 24 * 60 * 60 * 1000 });
    res.setHeader('Set-Cookie', [
      buildCookie('sf_discord', cookieVal, 7 * 24 * 60 * 60),
      buildCookie('sf_oauth_state', '', 0),
    ]);
    const dest = typeof stateObj.returnTo === 'string' && stateObj.returnTo.startsWith('/')
      ? stateObj.returnTo
      : '/';
    res.redirect(dest);
  } catch (err) {
    console.error(err);
    res.status(502).send('Discord sign-in failed. Return to StoryFuse and try again.');
  }
});

app.post('/api/token', async (req, res) => {
  if (!DISCORD_CONFIGURED) {
    return res.status(503).json({ error: 'Discord credentials are not configured on this server.' });
  }
  const code = String(req.body?.code || '');
  if (!code) return res.status(400).json({ error: 'Discord authorization code is required.' });
  try {
    const body = new URLSearchParams({
      client_id: DISCORD_CLIENT_ID,
      client_secret: DISCORD_CLIENT_SECRET,
      grant_type: 'authorization_code',
      code,
    });
    const tokenRes = await fetch('https://discord.com/api/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });
    if (!tokenRes.ok) {
      return res.status(502).json({ error: `Discord token exchange failed (${tokenRes.status}).` });
    }
    const token = await tokenRes.json();
    const profile = await fetchDiscordProfileFromToken(token.access_token);
    const cookieVal = signDiscordPayload({ ...profile, exp: Date.now() + 7 * 24 * 60 * 60 * 1000 });
    res.setHeader('Set-Cookie', buildCookie('sf_discord', cookieVal, 7 * 24 * 60 * 60));
    res.json({ access_token: token.access_token, user: profile });
  } catch (err) {
    console.error(err);
    res.status(502).json({ error: 'Discord authorization failed.' });
  }
});

app.get('/api/rooms', (_req, res) => {
  const list = [...rooms.values()]
    .filter((r) => r.visibility === 'public' && r.phase !== 'finished')
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .map((r) => ({
      code: r.code,
      title: r.title,
      genre: r.genre,
      phase: r.phase,
      players: getPlayerCount(r),
      maxPlayers: MAX_PLAYERS,
    }));
  res.json({ rooms: list });
});

app.post('/api/rooms', (req, res) => {
  const { title, genre, openingLine, visibility, maxRounds, hostName, writeSeconds } = req.body || {};
  const code = randomCode();
  const hostId = crypto.randomUUID();
  const name = cleanText(hostName, 30) || 'Player 1';
  const room = {
    code,
    title: cleanText(title, 60) || 'StoryFuse 95',
    genre: cleanText(genre, 20) || 'WEIRD',
    openingLine: cleanText(openingLine, 220) || 'The strange signal arrived at midnight asking for our Wi-Fi password.',
    visibility: visibility === 'private' ? 'private' : 'public',
    hostId,
    phase: 'lobby',
    round: 1,
    maxRounds: Math.min(10, Math.max(3, Math.round(Number(maxRounds) || 6))),
    writeSeconds: Math.min(60, Math.max(15, Math.round(Number(writeSeconds) || WRITE_SECONDS_DEFAULT))),
    deadlineMs: 0,
    members: [{ id: hostId, name, role: 'player' }],
    entries: [],
    votes: {},
    penalties: {},
    story: [],
    chat: [],
    lastChatAt: {},
    lastTie: null,
    notice: `Room ${code} is ready! Share the code or invite link with friends.`,
    updatedAt: Date.now(),
  };
  rooms.set(code, room);
  res.status(201).json({ playerId: hostId, room: serializeRoom(room, hostId) });
});

app.post('/api/rooms/:code/join', (req, res) => {
  const code = String(req.params.code || '').trim().toUpperCase();
  const room = rooms.get(code);
  if (!room) return res.status(404).json({ error: 'Room not found. Check the 6-character code.' });

  const requestedId = typeof req.body?.playerId === 'string' ? req.body.playerId : '';
  const name = cleanText(req.body?.name, 30) || 'Guest';
  const requestedRole = req.body?.role === 'spectator' ? 'spectator' : 'player';

  const existing = room.members.find((m) => m.id === requestedId);
  if (existing) {
    existing.name = name;
    room.notice = `${name} reconnected.`;
    broadcast(room);
    return res.json({ playerId: existing.id, room: serializeRoom(room, existing.id) });
  }

  let role = requestedRole;
  if (role === 'player' && getPlayerCount(room) >= MAX_PLAYERS) {
    return res.status(400).json({ error: `Room is full (max ${MAX_PLAYERS} players). Join as Spectator instead!` });
  }
  if (room.phase === 'finished') {
    return res.status(400).json({ error: 'That game has already finished.' });
  }

  const playerId = crypto.randomUUID();
  room.members.push({ id: playerId, name, role });
  room.notice = `${name} joined as ${role}!`;
  broadcast(room);
  res.json({ playerId, room: serializeRoom(room, playerId) });
});

app.post('/api/rooms/:code/leave', (req, res) => {
  const code = String(req.params.code || '').trim().toUpperCase();
  const room = rooms.get(code);
  if (!room) return res.json({ ok: true });
  const playerId = String(req.body?.playerId || '');
  room.members = room.members.filter((m) => m.id !== playerId);
  if (room.members.length === 0) {
    clearRoomTimer(code);
    streams.delete(code);
    rooms.delete(code);
    return res.json({ ok: true });
  }
  if (room.hostId === playerId) {
    room.hostId = room.members[0].id;
    room.notice = `${room.members[0].name} is now the host.`;
  }
  broadcast(room);
  res.json({ ok: true });
});

app.post('/api/rooms/:code/start', (req, res) => {
  const code = String(req.params.code || '').trim().toUpperCase();
  const room = rooms.get(code);
  if (!room) return res.status(404).json({ error: 'Room not found.' });
  if (req.body?.playerId !== room.hostId) return res.status(403).json({ error: 'Only the host can start.' });
  if (getPlayerCount(room) < 2) return res.status(400).json({ error: 'Need at least 2 players to start!' });

  room.phase = 'writing';
  room.round = 1;
  room.entries = [];
  room.votes = {};
  room.penalties = {};
  room.story = [];
  room.lastTie = null;
  room.notice = `Round 1! You have ${room.writeSeconds}s — be quick & witty!`;
  schedulePhaseTimer(room, room.writeSeconds * 1000, () => closeWriting(room, true));
  scheduleBotsToWrite(room);
  broadcast(room);
  res.json({ ok: true });
});

app.post('/api/rooms/:code/add-bot', (req, res) => {
  const code = String(req.params.code || '').trim().toUpperCase();
  const room = rooms.get(code);
  if (!room) return res.status(404).json({ error: 'Room not found.' });
  if (req.body?.playerId !== room.hostId) return res.status(403).json({ error: 'Host only.' });
  if (room.phase !== 'lobby') return res.status(400).json({ error: 'Add bots in the lobby before starting.' });
  if (getPlayerCount(room) >= MAX_PLAYERS) {
    return res.status(400).json({ error: `Room is full (max ${MAX_PLAYERS} players).` });
  }
  const taken = new Set(room.members.map((m) => m.id));
  const bot = BOT_PERSONAS.find((b) => !taken.has(b.id));
  if (!bot) return res.status(400).json({ error: 'All bots are already in this room!' });

  room.members.push({ id: bot.id, name: bot.name, role: 'player', isBot: true });
  room.notice = `${bot.name} [AI] joined the room!`;
  broadcast(room);
  res.json({ ok: true });
});

app.post('/api/rooms/:code/remove-bot', (req, res) => {
  const code = String(req.params.code || '').trim().toUpperCase();
  const room = rooms.get(code);
  if (!room) return res.status(404).json({ error: 'Room not found.' });
  if (req.body?.playerId !== room.hostId) return res.status(403).json({ error: 'Host only.' });
  if (room.phase !== 'lobby') return res.status(400).json({ error: 'Remove bots in the lobby only.' });
  const botId = String(req.body?.botId || '');
  const target = room.members.find((m) => m.id === botId && m.isBot);
  if (!target) return res.status(404).json({ error: 'Bot not found.' });

  room.members = room.members.filter((m) => m.id !== botId);
  room.notice = `${target.name} [AI] removed.`;
  broadcast(room);
  res.json({ ok: true });
});

app.post('/api/rooms/:code/submit', (req, res) => {
  const code = String(req.params.code || '').trim().toUpperCase();
  const room = rooms.get(code);
  if (!room) return res.status(404).json({ error: 'Room not found.' });
  const playerId = String(req.body?.playerId || '');
  const member = room.members.find((m) => m.id === playerId);
  if (!member) return res.status(403).json({ error: 'Join the room first.' });
  if (member.role !== 'player') return res.status(403).json({ error: 'Spectators cannot submit.' });
  if (room.phase !== 'writing') return res.status(400).json({ error: 'Writing phase is closed.' });
  if (room.entries.some((e) => e.authorId === playerId)) {
    return res.status(400).json({ error: 'You already submitted this round.' });
  }
  let text = cleanText(req.body?.text, MAX_SENTENCE_CHARS);
  if (!text) return res.status(400).json({ error: 'Write a quick sentence first!' });
  if (!/[.!?]["”’')\]}]*$/.test(text)) {
    text = text.replace(/[,;:]+$/, '').trim();
    if (!text) return res.status(400).json({ error: 'Write a quick sentence first!' });
    const isQuestion = /^(who|what|when|where|why|how|is|are|was|were|do|does|did|can|could|would|should|will|have|has|had|am|may|might)\b/i.test(text);
    const punct = isQuestion ? '?' : '.';
    text = text.length >= MAX_SENTENCE_CHARS
      ? `${text.slice(0, MAX_SENTENCE_CHARS - 1).trimEnd()}${punct}`
      : `${text}${punct}`;
  }

  room.entries.push({
    id: crypto.randomUUID(),
    authorId: playerId,
    authorName: member.name,
    text,
    winning: false,
  });
  room.notice = `Ticket #${String(room.entries.length).padStart(2, '0')} received!`;

  const allIn = room.members
    .filter((m) => m.role === 'player')
    .every((m) => room.entries.some((e) => e.authorId === m.id));
  if (allIn && room.entries.length >= 2) {
    closeWriting(room, false);
  } else {
    broadcast(room);
  }
  res.json({ ok: true });
});

app.post('/api/rooms/:code/vote', (req, res) => {
  const code = String(req.params.code || '').trim().toUpperCase();
  const room = rooms.get(code);
  if (!room) return res.status(404).json({ error: 'Room not found.' });
  const playerId = String(req.body?.playerId || '');
  const member = room.members.find((m) => m.id === playerId);
  if (!member) return res.status(403).json({ error: 'Join the room first.' });
  if (room.phase !== 'voting') return res.status(400).json({ error: 'Voting is closed.' });
  if (room.votes[playerId]) return res.status(400).json({ error: 'You already voted.' });
  const entry = room.entries.find((e) => e.id === req.body?.entryId);
  if (!entry) return res.status(404).json({ error: 'Entry not found.' });
  if (member.role === 'player' && entry.authorId === playerId) {
    return res.status(400).json({ error: 'You cannot vote for your own line.' });
  }

  room.votes[playerId] = entry.id;
  room.notice = `${Object.keys(room.votes).length} vote(s) stamped!`;

  const allPlayersVoted = room.members
    .filter((m) => m.role === 'player')
    .every((m) => Boolean(room.votes[m.id]));
  if (allPlayersVoted) {
    closeVoting(room, false);
  } else {
    broadcast(room);
  }
  res.json({ ok: true });
});

app.post('/api/rooms/:code/close-writing', (req, res) => {
  const code = String(req.params.code || '').trim().toUpperCase();
  const room = rooms.get(code);
  if (!room) return res.status(404).json({ error: 'Room not found.' });
  if (req.body?.playerId !== room.hostId) return res.status(403).json({ error: 'Host only.' });
  closeWriting(room, true);
  res.json({ ok: true });
});

app.post('/api/rooms/:code/close-voting', (req, res) => {
  const code = String(req.params.code || '').trim().toUpperCase();
  const room = rooms.get(code);
  if (!room) return res.status(404).json({ error: 'Room not found.' });
  if (req.body?.playerId !== room.hostId) return res.status(403).json({ error: 'Host only.' });
  closeVoting(room, true);
  res.json({ ok: true });
});

app.post('/api/rooms/:code/next', (req, res) => {
  const code = String(req.params.code || '').trim().toUpperCase();
  const room = rooms.get(code);
  if (!room) return res.status(404).json({ error: 'Room not found.' });
  if (req.body?.playerId !== room.hostId) return res.status(403).json({ error: 'Host only.' });
  if (room.phase !== 'results') return res.status(400).json({ error: 'Not in results phase.' });

  advanceFromResults(room);
  res.json({ ok: true });
});

app.post('/api/rooms/:code/reset', (req, res) => {
  const code = String(req.params.code || '').trim().toUpperCase();
  const room = rooms.get(code);
  if (!room) return res.status(404).json({ error: 'Room not found.' });
  if (req.body?.playerId !== room.hostId) return res.status(403).json({ error: 'Host only.' });
  clearRoomTimer(code);
  room.phase = 'lobby';
  room.round = 1;
  room.entries = [];
  room.votes = {};
  room.penalties = {};
  room.story = [];
  room.lastTie = null;
  room.deadlineMs = 0;
  if (req.body?.openingLine) {
    room.openingLine = cleanText(req.body.openingLine, 220);
  }
  if (req.body?.title) {
    room.title = cleanText(req.body.title, 60);
  }
  if (req.body?.genre) {
    room.genre = cleanText(req.body.genre, 20);
  }
  room.notice = 'New game ready! Press Start when everyone is in.';
  broadcast(room);
  res.json({ ok: true });
});

app.post('/api/rooms/:code/chat', (req, res) => {
  const code = String(req.params.code || '').trim().toUpperCase();
  const room = rooms.get(code);
  if (!room) return res.status(404).json({ error: 'Room not found.' });
  const playerId = String(req.body?.playerId || '');
  const member = room.members.find((m) => m.id === playerId);
  if (!member) return res.status(403).json({ error: 'Join the room first.' });

  const now = Date.now();
  const last = room.lastChatAt[playerId] ?? 0;
  if (now - last < 700) {
    return res.status(429).json({ error: 'Slow down a tiny bit!' });
  }

  const text = cleanText(req.body?.text, 160);
  if (!text) return res.status(400).json({ error: 'Type a message first.' });

  room.lastChatAt[playerId] = now;
  const time = new Date(now).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  room.chat.push({
    id: crypto.randomUUID(),
    senderId: member.id,
    sender: member.name,
    text,
    time,
  });
  if (room.chat.length > 50) {
    room.chat = room.chat.slice(-50);
  }
  broadcast(room);

  const roomBots = room.members.filter((m) => m.isBot);
  if (roomBots.length > 0 && !member.isBot && Math.random() < 0.65) {
    const bot = roomBots[Math.floor(Math.random() * roomBots.length)];
    const reply = BOT_CHAT_REPLIES[Math.floor(Math.random() * BOT_CHAT_REPLIES.length)];
    setTimeout(() => {
      if (!rooms.has(room.code)) return;
      room.chat.push({
        id: crypto.randomUUID(),
        senderId: bot.id,
        sender: bot.name,
        text: reply,
        time: new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
        isBot: true,
      });
      if (room.chat.length > 50) room.chat = room.chat.slice(-50);
      broadcast(room);
    }, 900 + Math.floor(Math.random() * 650));
  }

  res.json({ ok: true });
});

app.get('/api/rooms/:code/events', (req, res) => {
  const code = String(req.params.code || '').trim().toUpperCase();
  const room = rooms.get(code);
  if (!room) return res.status(404).json({ error: 'Room not found.' });
  const playerId = String(req.query.playerId || '');

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  let set = streams.get(code);
  if (!set) {
    set = new Set();
    streams.set(code, set);
  }
  const client = { playerId, res };
  set.add(client);

  // Send immediate snapshot
  res.write(`data: ${JSON.stringify(serializeRoom(room, playerId))}\n\n`);

  const keepAlive = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(keepAlive);
      set.delete(client);
    }
  }, 20000);

  req.on('close', () => {
    clearInterval(keepAlive);
    set.delete(client);
  });
});

// ---------- New Release Underground Radio (Zeno.fm proxy) ----------
const RADIO_MOUNT = 'reuzn5i4c6cuv';
const RADIO_STATION = 'New Release Underground Radio';
const RADIO_STREAM_URL = `https://stream.zeno.fm/${RADIO_MOUNT}`;
const RADIO_META_URL = `https://api.zeno.fm/mounts/metadata/subscribe/${RADIO_MOUNT}`;

let radioMetaCache = {
  station: RADIO_STATION,
  nowPlaying: RADIO_STATION,
  updatedAt: 0,
};
let radioMetaInflight = null;

async function fetchZenoNowPlaying() {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 5000);
  try {
    const upstream = await fetch(RADIO_META_URL, {
      headers: { Accept: 'text/event-stream' },
      signal: ctrl.signal,
    });
    if (!upstream.ok || !upstream.body) return radioMetaCache;
    const reader = upstream.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        try {
          const parsed = JSON.parse(line.slice(5).trim());
          const title = typeof parsed?.streamTitle === 'string' ? parsed.streamTitle.trim() : '';
          if (title) {
            radioMetaCache = {
              station: RADIO_STATION,
              nowPlaying: title,
              updatedAt: Date.now(),
            };
            ctrl.abort();
            return radioMetaCache;
          }
        } catch {
          // Ignore malformed keepalive chunks
        }
      }
    }
  } catch {
    // AbortError or transient upstream error; keep last known title
  } finally {
    clearTimeout(timer);
  }
  return radioMetaCache;
}

app.get('/api/radio/nowplaying', async (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (Date.now() - radioMetaCache.updatedAt < 15000 && radioMetaCache.updatedAt > 0) {
    return res.json(radioMetaCache);
  }
  if (!radioMetaInflight) {
    radioMetaInflight = fetchZenoNowPlaying().finally(() => {
      radioMetaInflight = null;
    });
  }
  const data = await radioMetaInflight;
  res.json(data);
});

app.get('/api/radio/stream', async (req, res) => {
  const ctrl = new AbortController();
  req.on('close', () => ctrl.abort());
  try {
    const upstream = await fetch(RADIO_STREAM_URL, {
      redirect: 'follow',
      headers: { 'Icy-MetaData': '0' },
      signal: ctrl.signal,
    });
    if (!upstream.ok || !upstream.body) {
      if (!res.headersSent) res.status(502).end('Radio stream unavailable');
      return;
    }
    res.setHeader('Content-Type', upstream.headers.get('content-type') || 'audio/mpeg');
    res.setHeader('Cache-Control', 'no-store, no-transform');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.flushHeaders?.();

    const reader = upstream.body.getReader();
    while (true) {
      const { value, done } = await reader.read();
      if (done || req.destroyed) break;
      res.write(Buffer.from(value));
    }
    if (!res.writableEnded) res.end();
  } catch {
    if (!res.headersSent) res.status(502).end('Radio stream unavailable');
    else if (!res.writableEnded) res.end();
  }
});

app.use(express.static(distDir, {
  setHeaders(res, filePath) {
    if (filePath.endsWith('index.html')) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    }
  },
}));

app.get('/assets/*', (_req, res) => {
  res.status(404).end('Asset not found');
});

app.get('*', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.sendFile(path.join(distDir, 'index.html'));
});

const port = Number(process.env.PORT ?? 8080);
const host =
  process.env.HOST ||
  (process.env.K_SERVICE || process.env.RENDER || process.env.NODE_ENV === 'production'
    ? '0.0.0.0'
    : '127.0.0.1');

app.listen(port, host, () => {
  console.log(`StoryFuse running at http://${host}:${port}`);
});
