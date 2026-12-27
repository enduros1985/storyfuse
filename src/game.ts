export type Role = "player" | "spectator";
export type Phase = "lobby" | "writing" | "voting" | "results" | "reveal" | "finished";

export const MAX_PLAYERS = 6;
export const TURN_SECONDS = 20;
export const VOTE_SECONDS = 30;
export const RESULTS_SECONDS = 60;
export const MAX_SENTENCE_CHARS = 140;
export const TIMEOUT_PENALTY = 1;

export interface Participant {
  id: string;
  name: string;
  role: Role;
}

export interface Submission {
  id: string;
  authorId: string;
  text: string;
  votes: number;
  winning: boolean;
}

export interface Round {
  number: number;
  submissions: Submission[];
  winnerIds: string[];
}

export interface GameState {
  title: string;
  phase: Phase;
  roundNumber: number;
  maxRounds: number;
  secondsPerPhase: number;
  openingLine: string;
  participants: Participant[];
  rounds: Round[];
  currentSubmissions: Submission[];
  currentVotes: Record<string, string>;
  penalties: Record<string, number>;
  story: Submission[];
  notice: string;
}

export const initialGame: GameState = {
  title: "StoryFuse 95",
  phase: "lobby",
  roundNumber: 1,
  maxRounds: 6,
  secondsPerPhase: TURN_SECONDS,
  openingLine: "The strange signal arrived at midnight asking for our Wi-Fi password.",
  participants: [
    { id: "p1", name: "Player 1", role: "player" },
    { id: "p2", name: "Byte", role: "player" },
    { id: "p3", name: "Moth", role: "player" },
  ],
  rounds: [],
  currentSubmissions: [],
  currentVotes: {},
  penalties: {},
  story: [],
  notice: "Up to 6 players. 20s per turn — miss the buzzer and lose 1 pt!"
};

export function makeId() {
  return Math.random().toString(36).slice(2, 10);
}

export function normalizeSentence(input: string): string {
  let clean = input.trim().replace(/\s+/g, " ");
  if (!clean) return "";
  if (/[.!?]["”’')\]}]*$/.test(clean)) return clean;
  clean = clean.replace(/[,;:]+$/, "").trim();
  if (!clean) return "";
  const isQuestion = /^(who|what|when|where|why|how|is|are|was|were|do|does|did|can|could|would|should|will|have|has|had|am|may|might)\b/i.test(clean);
  const punct = isQuestion ? "?" : ".";
  if (clean.length >= MAX_SENTENCE_CHARS) {
    return `${clean.slice(0, MAX_SENTENCE_CHARS - 1).trimEnd()}${punct}`;
  }
  return `${clean}${punct}`;
}

export function validateSubmission(state: GameState, participantId: string, text: string): string | null {
  const participant = state.participants.find(p => p.id === participantId);
  if (!participant) return "Choose a participant first.";
  if (participant.role !== "player") return "Spectators cannot submit sentences.";
  if (state.phase !== "writing") return "The writing phase is closed.";
  if (state.currentSubmissions.some(s => s.authorId === participantId)) return "This player has already submitted this round.";
  const clean = normalizeSentence(text);
  if (!clean) return "Write a quick sentence before submitting.";
  if (clean.length > MAX_SENTENCE_CHARS) return `Keep it snappy — ${MAX_SENTENCE_CHARS} characters or fewer.`;
  return null;
}

export function addSubmission(state: GameState, participantId: string, text: string): GameState {
  const error = validateSubmission(state, participantId, text);
  if (error) return { ...state, notice: error };
  const clean = normalizeSentence(text);
  return {
    ...state,
    currentSubmissions: [...state.currentSubmissions, {
      id: makeId(), authorId: participantId, text: clean, votes: 0, winning: false
    }],
    notice: "Sentence submitted! Your identity stays hidden until the finale."
  };
}

export function applyTimeoutPenalty(state: GameState, participantId: string): GameState {
  const p = state.participants.find((x) => x.id === participantId);
  if (!p || p.role !== "player") return state;
  const prev = state.penalties[participantId] ?? 0;
  return {
    ...state,
    penalties: { ...state.penalties, [participantId]: prev + TIMEOUT_PENALTY },
    notice: `TIME UP! ${p.name} missed the ${state.secondsPerPhase}s buzzer (-${TIMEOUT_PENALTY} pt).`
  };
}

export function closeWriting(state: GameState): GameState {
  if (state.currentSubmissions.length < 2) {
    return { ...state, notice: "At least two sentences are needed to start voting." };
  }
  return { ...state, phase: "voting", notice: "Submissions locked! Cast your vote." };
}

export function castVote(state: GameState, voterId: string, submissionId: string): GameState {
  if (state.phase !== "voting") return { ...state, notice: "Voting is not open." };
  const voter = state.participants.find(p => p.id === voterId);
  if (!voter) return { ...state, notice: "Choose a participant identity." };
  if (state.currentVotes[voterId]) return { ...state, notice: "Already voted this round." };
  const target = state.currentSubmissions.find(s => s.id === submissionId);
  if (!target) return { ...state, notice: "That submission could not be found." };
  if (voter.role === "player" && target.authorId === voterId) {
    return { ...state, notice: "Players cannot vote for their own sentence." };
  }
  const submissions = state.currentSubmissions.map(s =>
    s.id === submissionId ? { ...s, votes: s.votes + 1 } : s
  );
  return {
    ...state,
    currentSubmissions: submissions,
    currentVotes: { ...state.currentVotes, [voterId]: submissionId },
    notice: "Vote recorded anonymously."
  };
}

export function closeVoting(state: GameState): GameState {
  if (state.phase !== "voting") return state;
  if (Object.keys(state.currentVotes).length === 0) {
    return { ...state, notice: "At least one vote is required to resolve this round." };
  }
  const high = Math.max(...state.currentSubmissions.map(s => s.votes));
  const tied = state.currentSubmissions.filter(s => s.votes === high && high > 0);
  const chosen = tied[Math.floor(Math.random() * tied.length)];
  const marked = state.currentSubmissions.map(s => ({ ...s, winning: s.id === chosen.id }));
  const round: Round = {
    number: state.roundNumber,
    submissions: marked,
    winnerIds: [chosen.id]
  };
  return {
    ...state,
    phase: "results",
    currentSubmissions: marked,
    rounds: [...state.rounds, round],
    notice: tied.length > 1
      ? `Tie (${tied.length} entries)! Random tie-breaker picked one winner.`
      : "Voting closed! The winning sentence advances."
  };
}

export function advanceOrReveal(state: GameState): GameState {
  const winner = state.currentSubmissions.find(s => s.winning);
  const newStory = winner ? [...state.story, winner] : state.story;
  if (state.roundNumber >= state.maxRounds) {
    return { ...state, story: newStory, phase: "reveal", notice: "The story is complete. Time to reveal the authors!" };
  }
  return {
    ...state,
    story: newStory,
    roundNumber: state.roundNumber + 1,
    phase: "writing",
    currentSubmissions: [],
    currentVotes: {},
    notice: `Round ${state.roundNumber + 1}! You have ${state.secondsPerPhase}s — be quick & witty!`
  };
}

export function finishReveal(state: GameState): GameState {
  return { ...state, phase: "finished", notice: "StoryFuse 95 complete!" };
}

export function getScores(state: GameState): Record<string, number> {
  const scores: Record<string, number> = {};
  state.participants.filter(p => p.role === "player").forEach(p => {
    scores[p.id] = -(state.penalties[p.id] ?? 0);
  });
  state.rounds.forEach(round => {
    round.submissions.filter(s => s.winning).forEach(s => {
      scores[s.authorId] = (scores[s.authorId] ?? 0) + 3;
    });
  });
  return scores;
}
