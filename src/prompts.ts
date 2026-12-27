export type Genre = 'SCI-FI' | 'NOIR' | 'WEIRD' | 'COZY' | 'HORROR';

export interface SignalPrompt {
  id: string;
  genre: Genre;
  title: string;
  line: string;
}

export const SIGNAL_PROMPTS: SignalPrompt[] = [
  // SCI-FI
  { id: 'sf-1', genre: 'SCI-FI', title: 'Dial-Up Alien', line: 'The first message from Mars was just a coupon for free breadsticks.' },
  { id: 'sf-2', genre: 'SCI-FI', title: 'Y2K Backup', line: 'My old pager beeped with coordinates to a parking spot in the year 2099.' },
  { id: 'sf-3', genre: 'SCI-FI', title: 'Wrong Timeline', line: 'The time machine worked, except pigeons are now the landlords.' },
  { id: 'sf-4', genre: 'SCI-FI', title: 'Moon Motel', line: 'Check-out was at noon, which got weird after the moon blinked.' },
  { id: 'sf-5', genre: 'SCI-FI', title: 'Midnight Signal', line: 'The strange signal arrived at midnight asking for our Wi-Fi password.' },
  // NOIR
  { id: 'nr-1', genre: 'NOIR', title: 'Bad Alibi', line: 'She walked into my office holding a duck and zero good explanations.' },
  { id: 'nr-2', genre: 'NOIR', title: 'Booth Seven', line: 'He ordered two coffees, drank both, and slipped me a Monopoly card.' },
  { id: 'nr-3', genre: 'NOIR', title: 'Last Ferry Out', line: 'The ransom note was written on a Taco Bell napkin in glitter pen.' },
  { id: 'nr-4', genre: 'NOIR', title: 'Wet Trenchcoat', line: 'I told myself I was retired, right before the mayor stole my toaster.' },
  { id: 'nr-5', genre: 'NOIR', title: 'Payphone Ring', line: 'The payphone rang twice, breathed heavily, and asked if I had floss.' },
  // WEIRD
  { id: 'wd-1', genre: 'WEIRD', title: 'Floor Thirteen-B', line: 'The elevator stopped between floors to let in a goose wearing a tie.' },
  { id: 'wd-2', genre: 'WEIRD', title: 'Static Pigeon', line: 'A pigeon tapped Morse code on the glass and billed me forty dollars.' },
  { id: 'wd-3', genre: 'WEIRD', title: 'Lost & Found', line: 'My microwave just printed a tiny receipt that said "Try harder."' },
  { id: 'wd-4', genre: 'WEIRD', title: 'Haunted Couch', line: 'We bought a thrift-store sofa that quietly applauded every bad joke.' },
  { id: 'wd-5', genre: 'WEIRD', title: 'Coupon Book', line: 'Every mirror in town started showing me ten seconds more confident.' },
  // COZY
  { id: 'cz-1', genre: 'COZY', title: 'Night Bakery', line: 'Someone kept leaving warm sourdough and dramatic cat drawings on my porch.' },
  { id: 'cz-2', genre: 'COZY', title: 'Rainy Diner', line: 'The waitress refilled my mug and whispered that my horoscope lied.' },
  { id: 'cz-3', genre: 'COZY', title: 'Corner Bookshop', line: 'The store cat glared at me until I bought the weirdest paperback there.' },
  { id: 'cz-4', genre: 'COZY', title: 'Sunday Yard Sale', line: 'I paid two bucks for a snow globe that actually predicted my commute.' },
  { id: 'cz-5', genre: 'COZY', title: 'Bus Stop', line: 'A grandma handed me a butterscotch and told me not to text my ex.' },
  // HORROR
  { id: 'hr-1', genre: 'HORROR', title: 'Reel Four', line: 'The VHS tape I returned yesterday was sitting dry inside my fridge.' },
  { id: 'hr-2', genre: 'HORROR', title: 'Attic Wi-Fi', line: 'A new network popped up called "STOP_LOOKING_UP" with full bars.' },
  { id: 'hr-3', genre: 'HORROR', title: 'Bad Voicemail', line: 'The voice on my answering machine sounded exactly like me, only happier.' },
  { id: 'hr-4', genre: 'HORROR', title: 'Third Knock', line: 'Everyone locked the doors, yet the garden gnome moved to the kitchen.' },
  { id: 'hr-5', genre: 'HORROR', title: 'Mirror Delay', line: 'I smiled in the bathroom mirror and my reflection rolled its eyes.' },
];

export const GENRES: Genre[] = ['SCI-FI', 'NOIR', 'WEIRD', 'COZY', 'HORROR'];

export function pickFreshPrompt(genre?: Genre, excludeLine?: string): SignalPrompt {
  const base = genre ? SIGNAL_PROMPTS.filter((p) => p.genre === genre) : SIGNAL_PROMPTS;
  const filtered = excludeLine ? base.filter((p) => p.line !== excludeLine) : base;
  const pool = filtered.length > 0 ? filtered : SIGNAL_PROMPTS.filter((p) => p.line !== excludeLine);
  const finalPool = pool.length > 0 ? pool : SIGNAL_PROMPTS;
  return finalPool[Math.floor(Math.random() * finalPool.length)];
}
