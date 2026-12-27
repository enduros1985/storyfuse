import type { Role } from './game';

export type LivePhase = 'lobby' | 'writing' | 'voting' | 'results' | 'finished';

export interface LiveMember {
  id: string;
  name: string;
  role: Role;
  host: boolean;
  isBot?: boolean;
  submitted: boolean;
  voted: boolean;
  penalties: number;
}

export interface LiveEntry {
  id: string;
  number: number;
  text: string;
  votes: number;
  winning: boolean;
  isOwn: boolean;
  authorId?: string;
  authorName?: string;
}

export interface LiveStoryLine {
  id: string;
  round: number;
  text: string;
  votes: number;
  authorId?: string;
  authorName?: string;
}

export interface LiveTieInfo {
  round: number;
  winnerId: string;
  candidates: { id: string; label: string; text: string; votes: number }[];
}

export interface LiveStanding {
  id: string;
  name: string;
  points: number;
  penalties: number;
}

export interface LiveChatMessage {
  id: string;
  senderId: string;
  sender: string;
  text: string;
  time: string;
  isBot?: boolean;
}

export interface LiveRoom {
  code: string;
  title: string;
  genre: string;
  openingLine: string;
  visibility: 'public' | 'private';
  hostId: string;
  phase: LivePhase;
  round: number;
  maxRounds: number;
  writeSeconds: number;
  voteSeconds: number;
  deadlineMs: number;
  notice: string;
  lastTie: LiveTieInfo | null;
  members: LiveMember[];
  entries: LiveEntry[];
  story: LiveStoryLine[];
  chat: LiveChatMessage[];
  mySubmitted: boolean;
  myVote: string | null;
  voteCount: number;
  standings: LiveStanding[];
  updatedAt: number;
}

export interface PublicRoomSummary {
  code: string;
  title: string;
  genre: string;
  phase: LivePhase;
  players: number;
  maxPlayers: number;
}

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export function listPublicRooms(): Promise<{ rooms: PublicRoomSummary[] }> {
  return apiJson('/api/rooms');
}

export function createLiveRoom(opts: {
  title: string;
  genre: string;
  openingLine: string;
  visibility: 'public' | 'private';
  maxRounds: number;
  writeSeconds: number;
  hostName: string;
}): Promise<{ playerId: string; room: LiveRoom }> {
  return apiJson('/api/rooms', { method: 'POST', body: JSON.stringify(opts) });
}

export function joinLiveRoom(
  code: string,
  name: string,
  role: Role,
  playerId?: string
): Promise<{ playerId: string; room: LiveRoom }> {
  return apiJson(`/api/rooms/${encodeURIComponent(code.trim().toUpperCase())}/join`, {
    method: 'POST',
    body: JSON.stringify({ name, role, playerId }),
  });
}

export function leaveLiveRoom(code: string, playerId: string): Promise<{ ok: boolean }> {
  return apiJson(`/api/rooms/${encodeURIComponent(code)}/leave`, {
    method: 'POST',
    body: JSON.stringify({ playerId }),
  });
}

export function startLiveGame(code: string, playerId: string): Promise<{ ok: boolean }> {
  return apiJson(`/api/rooms/${encodeURIComponent(code)}/start`, {
    method: 'POST',
    body: JSON.stringify({ playerId }),
  });
}

export function submitLiveSentence(
  code: string,
  playerId: string,
  text: string
): Promise<{ ok: boolean }> {
  return apiJson(`/api/rooms/${encodeURIComponent(code)}/submit`, {
    method: 'POST',
    body: JSON.stringify({ playerId, text }),
  });
}

export function castLiveVote(
  code: string,
  playerId: string,
  entryId: string
): Promise<{ ok: boolean }> {
  return apiJson(`/api/rooms/${encodeURIComponent(code)}/vote`, {
    method: 'POST',
    body: JSON.stringify({ playerId, entryId }),
  });
}

export function closeLiveWriting(code: string, playerId: string): Promise<{ ok: boolean }> {
  return apiJson(`/api/rooms/${encodeURIComponent(code)}/close-writing`, {
    method: 'POST',
    body: JSON.stringify({ playerId }),
  });
}

export function closeLiveVoting(code: string, playerId: string): Promise<{ ok: boolean }> {
  return apiJson(`/api/rooms/${encodeURIComponent(code)}/close-voting`, {
    method: 'POST',
    body: JSON.stringify({ playerId }),
  });
}

export function nextLiveRound(code: string, playerId: string): Promise<{ ok: boolean }> {
  return apiJson(`/api/rooms/${encodeURIComponent(code)}/next`, {
    method: 'POST',
    body: JSON.stringify({ playerId }),
  });
}

export function resetLiveRoom(
  code: string,
  playerId: string,
  nextPrompt?: { title: string; genre: string; openingLine: string }
): Promise<{ ok: boolean }> {
  return apiJson(`/api/rooms/${encodeURIComponent(code)}/reset`, {
    method: 'POST',
    body: JSON.stringify({ playerId, ...(nextPrompt || {}) }),
  });
}

export function sendLiveChat(
  code: string,
  playerId: string,
  text: string
): Promise<{ ok: boolean }> {
  return apiJson(`/api/rooms/${encodeURIComponent(code)}/chat`, {
    method: 'POST',
    body: JSON.stringify({ playerId, text }),
  });
}

export function addLiveBot(code: string, playerId: string): Promise<{ ok: boolean }> {
  return apiJson(`/api/rooms/${encodeURIComponent(code)}/add-bot`, {
    method: 'POST',
    body: JSON.stringify({ playerId }),
  });
}

export function removeLiveBot(
  code: string,
  playerId: string,
  botId: string
): Promise<{ ok: boolean }> {
  return apiJson(`/api/rooms/${encodeURIComponent(code)}/remove-bot`, {
    method: 'POST',
    body: JSON.stringify({ playerId, botId }),
  });
}

export function subscribeLiveRoom(
  code: string,
  playerId: string,
  onRoom: (room: LiveRoom) => void,
  onError?: () => void
): () => void {
  const url = `/api/rooms/${encodeURIComponent(code)}/events?playerId=${encodeURIComponent(playerId)}`;
  const source = new EventSource(url);
  source.onmessage = (evt) => {
    try {
      const room = JSON.parse(evt.data) as LiveRoom;
      onRoom(room);
    } catch {
      // ignore malformed frame
    }
  };
  source.onerror = () => {
    onError?.();
  };
  return () => source.close();
}

export function buildInviteUrl(code: string): string {
  if (typeof window === 'undefined') return `?room=${code}`;
  const url = new URL(window.location.href);
  url.search = `?room=${code}`;
  url.hash = '';
  return url.toString();
}
