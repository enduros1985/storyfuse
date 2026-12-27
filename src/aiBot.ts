import type { Genre } from './prompts';

export interface BotPersona {
  id: string;
  name: string;
  tag: string;
  vibe: 'noir' | 'glitch' | 'analog' | 'cozy' | 'snark';
}

export const BOT_PERSONAS: BotPersona[] = [
  { id: 'bot-vex', name: 'VEX-88', tag: 'NOIR AI', vibe: 'noir' },
  { id: 'bot-glitch', name: 'GLITCH.EXE', tag: 'WILDCARD AI', vibe: 'glitch' },
  { id: 'bot-tape', name: 'TAPE-04', tag: 'MYSTERY AI', vibe: 'analog' },
  { id: 'bot-comet', name: 'COMET-K', tag: 'COMEDY AI', vibe: 'cozy' },
  { id: 'bot-clip', name: 'CLIPPY-99', tag: 'SNARK AI', vibe: 'snark' },
];

export function isBotId(id: string): boolean {
  return id.startsWith('bot-');
}

const STOP_WORDS = new Set([
  'the', 'and', 'that', 'with', 'from', 'into', 'just', 'were', 'was', 'have', 'this',
  'when', 'they', 'their', 'about', 'there', 'would', 'could', 'still', 'every', 'never',
  'always', 'before', 'after', 'between', 'across', 'under', 'over', 'exact', 'really',
  'something', 'someone', 'nobody', 'nothing', 'already', 'because', 'through', 'while',
  'until', 'where', 'which', 'above', 'below', 'again', 'being', 'those', 'these', 'your',
  'time', 'like', 'know', 'good', 'left', 'right', 'only', 'even', 'look', 'make', 'want',
  'came', 'went', 'made', 'said', 'told', 'took', 'gave', 'back', 'next', 'last', 'then',
  'them', 'than', 'also', 'very', 'much', 'more', 'most', 'some', 'such', 'same', 'else',
  'once', 'both', 'here', 'ever', 'each', 'many', 'down', 'away', 'turn', 'kept', 'felt',
  'knew', 'seen', 'told', 'ask', 'used', 'goes', 'came', 'goes', 'stop', 'wait', 'need',
  'weird', 'thing', 'stuff', 'round', 'first', 'second', 'third', 'today', 'night', 'morning',
  'yesterday', 'tomorrow', 'midnight', 'noon', 'year', 'years', 'days', 'minutes', 'hours',
  'except', 'maybe', 'since', 'though', 'whether', 'instead', 'another', 'never', 'really',
]);

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function extractKeywords(lines: string[]): string[] {
  const counts = new Map<string, number>();
  lines.forEach((line, idx) => {
    const weight = idx === lines.length - 1 ? 3 : 1;
    const words = line
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, '')
      .split(/\s+/)
      .filter((w) => {
        if (w.length < 4) return false;
        if (STOP_WORDS.has(w)) return false;
        if (/^\d+$/.test(w)) return false;
        if (/(ly|ing|ed)$/.test(w) && w.length > 5) return false;
        return true;
      });
    for (const w of words) {
      counts.set(w, (counts.get(w) ?? 0) + weight);
    }
  });
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([w]) => w)
    .slice(0, 6);
}

// Short, punchy, witty templates (all well under 140 chars!)
const QUIP_LINES: Record<Genre, string[]> = {
  'SCI-FI': [
    'The {kw} rebooted in safe mode and sighed.',
    'Turns out the {kw} was two raccoons in a trench coat.',
    'Bold move trusting a {kw} built in 1998.',
    'The {kw} asked for a tip before answering.',
    'Even aliens know you never poke the glowing {kw}.',
    'Suddenly the {kw} blasted smooth elevator jazz.',
    'Our scanner labeled the {kw} "probably haunted."',
    'The {kw} flashed a green warning: "NO REFUNDS."',
    'Someone replaced the warp core with a spare {kw}.',
    'I tapped the {kw} twice and voided the warranty.',
    'A tiny alien beamed down just to borrow the {kw}.',
    'Plot twist: the {kw} is our new manager.',
  ],
  NOIR: [
    'The {kw} lied to me, and honestly, I respect it.',
    'Bad news: the {kw} brought a lawyer.',
    'I hid the {kw} behind my worst excuse.',
    'Nobody in town remembers that {kw}—convenient.',
    'The {kw} cost five bucks and my last shred of dignity.',
    'She blamed the {kw} and walked out smiling.',
    'Rain fell harder the second I touched the {kw}.',
    'The {kw} had a sticky note: "Nice try, pal."',
    'Even the bartender pretended not to see the {kw}.',
    'That {kw} spelled trouble in neon capitals.',
    'I offered twenty bucks to forget the {kw}.',
    'The chief confiscated the {kw} for "lunch."',
  ],
  WEIRD: [
    'The {kw} clapped once and filed for overtime.',
    'Zero warning, the {kw} became a judgmental loaf of bread.',
    'A tiny referee threw a yellow flag at the {kw}.',
    'The {kw} politely handed me its resignation letter.',
    'Nobody blinked when the {kw} started keeping score.',
    'Out of spite, the {kw} hopped two feet left.',
    'A passing goose saluted the {kw} and vanished.',
    'The {kw} challenged me to rock-paper-scissors.',
    'Suddenly a spotlight hit the {kw} with zero context.',
    'The {kw} printed a coupon for free confusion.',
    'Three squirrels formed a committee around the {kw}.',
    'The {kw} muttered a spoiler and froze.',
  ],
  COZY: [
    'Honestly, the {kw} just needed a nap and snacks.',
    'A stray cat claimed the {kw} and ended the debate.',
    'Someone taped a shiny gold star onto the {kw}.',
    'We settled it over lukewarm tea next to the {kw}.',
    'The {kw} looked weirdly proud of itself.',
    'Somehow the {kw} made the whole mess adorable.',
    'A friendly grandma knitted a sweater for the {kw}.',
    'The {kw} earned a round of polite applause.',
    'Someone set out tiny biscuits beside the {kw}.',
    'We named the {kw} Kevin and kept walking.',
    'The {kw} hummed like a happy toaster.',
    'Even the neighbors waved cheerfully at the {kw}.',
  ],
  HORROR: [
    'The {kw} smiled first, which felt rude.',
    'Weird—the {kw} wasn\'t breathing a second ago.',
    'Nope, the {kw} definitely just moved.',
    'Someone wrote my password under the {kw}.',
    'The {kw} whispered, "You forgot to save."',
    'Even my shadow backed away from the {kw}.',
    'The {kw} blinked at me in slow motion.',
    'I locked the closet, yet the {kw} knocked back.',
    'A cold breeze carried the smell of the {kw}.',
    'The flashlight died right on top of the {kw}.',
    'Wait—why are there two copies of the {kw}?',
    'The floor creaked right beneath the {kw}.',
  ],
};

const PERSONA_SNARK: Record<BotPersona['vibe'], string[]> = {
  noir: [
    'I blamed the {kw} before anyone blamed me.',
    'Classic trap—never sniff a suspicious {kw}.',
    'That {kw} had guilt written all over it.',
    'I tossed the {kw} in the harbor and sighed.',
    'Two coffees later, the {kw} still wasn\'t talking.',
  ],
  glitch: [
    'Somehow the {kw} duplicated itself and waved.',
    'Plot twist: the {kw} runs on floppy disks.',
    'I clicked the {kw} and got three pop-up ads.',
    'Half the {kw} turned into bright blue pixels.',
    'CTRL+Z did absolutely nothing to the {kw}.',
  ],
  analog: [
    'Rewind that—did the {kw} just wink?',
    'The tape caught the {kw} muttering our names.',
    'Two clicks later, the {kw} went dead silent.',
    'The static cleared just enough to hear the {kw}.',
    'Someone taped a warning label over the {kw}.',
  ],
  cozy: [
    'Ten out of ten drama, zero regrets about the {kw}.',
    'We cheered for the {kw} anyway.',
    'I packed snacks just in case the {kw} exploded.',
    'Honestly, the {kw} deserves its own sitcom.',
    'Nobody panicked, which felt like a personal win.',
  ],
  snark: [
    'Looks like you\'re fighting a {kw}—need help?',
    'Bold choice leaving the {kw} unsupervised!',
    'I\'d have bolted two sentences ago.',
    'Not great, not terrible—just peak {kw} energy.',
    'Give the {kw} a badge and call it a day.',
  ],
};

const FALLBACK_OPENERS = [
  'And then',
  'Of course,',
  'Naturally,',
  'For some reason,',
  'Against all odds,',
  'Right on cue,',
  'Without warning,',
  'Honestly,',
];

const FALLBACK_ACTIONS = [
  'the {kw} stole the spotlight.',
  'nobody wanted to claim the {kw}.',
  'a stray pigeon claimed the {kw}.',
  'the {kw} refused to elaborate.',
  'everybody blamed the {kw}.',
  'the {kw} beeped like a fax machine.',
  'someone sold tickets to see the {kw}.',
  'the {kw} turned out to be decoy cheese.',
];

function cleanShort(raw: string): string {
  let s = raw.trim().replace(/\s+/g, ' ');
  s = s.charAt(0).toUpperCase() + s.slice(1);
  if (s.length > 135) {
    s = s.slice(0, 132).replace(/\s+\S*$/, '') + '.';
  }
  if (!/[.!?]["”']?$/.test(s)) s += '.';
  return s;
}

export function generateBotSentence(
  persona: BotPersona,
  genre: Genre,
  storySoFar: string[],
  usedTexts: string[]
): string {
  const latest = storySoFar[storySoFar.length - 1] ?? 'The signal arrived at midnight.';
  const keywords = extractKeywords(storySoFar);
  const kw = keywords[0] ?? 'clue';
  const kwAlt = keywords[1] ?? kw;
  const usedSet = new Set(usedTexts.map((t) => t.toLowerCase()));

  const candidates: string[] = [];
  if (/\?\s*$/.test(latest)) {
    candidates.push(`"Ask the ${kw}," I said, pointing outside.`);
    candidates.push(`Short answer: blame the ${kw}.`);
    candidates.push(`Nobody answered, so the ${kw} did.`);
  } else if (/!\s*$/.test(latest)) {
    candidates.push(`I dropped everything except the ${kw}!`);
    candidates.push(`Too late—the ${kw} beat us to it!`);
  }

  candidates.push(...(PERSONA_SNARK[persona.vibe] ?? []).map((t) => t.replace(/\{kw\}/g, kw)));
  candidates.push(...(QUIP_LINES[genre] ?? QUIP_LINES['WEIRD']).map((t, i) => t.replace(/\{kw\}/g, i % 3 === 0 ? kwAlt : kw)));

  const shuffled = candidates.sort(() => Math.random() - 0.5);
  for (const c of shuffled) {
    const cleaned = cleanShort(c);
    if (!usedSet.has(cleaned.toLowerCase())) {
      return cleaned;
    }
  }

  // Combinatorial fallback guarantees virtually zero repeats even in 6p × 12rd games
  for (let i = 0; i < 16; i++) {
    const line = cleanShort(`${pick(FALLBACK_OPENERS)} ${pick(FALLBACK_ACTIONS).replace(/\{kw\}/g, i % 2 === 0 ? kw : kwAlt)}`);
    if (!usedSet.has(line.toLowerCase())) return line;
  }

  return cleanShort(`Somehow the ${kw} pulled one more trick!`);
}

export function pickBotVote<T extends { id: string; authorId: string; text: string }>(
  botId: string,
  submissions: T[],
  storySoFar: string[] = []
): T | null {
  const eligible = submissions.filter((s) => s.authorId !== botId);
  if (!eligible.length) return null;

  const keywords = new Set(extractKeywords(storySoFar));
  const scored = eligible.map((s) => {
    const lower = s.text.toLowerCase();
    let score = Math.random() * 6;
    if (s.text.length >= 20 && s.text.length <= 115) score += 2.2;
    if (/["“”!?]/.test(s.text)) score += 1.5;
    for (const kw of keywords) {
      if (lower.includes(kw)) score += 1.6;
    }
    return { s, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored[0].s;
}
