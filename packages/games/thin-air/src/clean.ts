/**
 * Typed guesses and room-written words go up on a TV in front of everybody, so profanity and slurs are bleeped. Server
 * only. Best effort by design: it reads through digits-for-letters, stretched letters and spaced-out letters, and it never
 * flags a word only because a rude one hides inside it (wristwatch, peacock, grape). The lists are stored turned thirteen
 * letters round, so nobody has to read them here.
 */
const turn = (text: string) => text.replace(/[a-z]/g, char => String.fromCharCode((char.charCodeAt(0) - 84) % 26 + 97));
/** Rude wherever they appear inside a word. */
const STEMS = turn('shpx cuhpx fuvg phag ovgpu juber fyhg jnax avtt sntt nffubyr nefrubyr nffung nffjvcr nefrjvcr onfgneq obyybpx chffl qvpxurnq qvpxsnpr pbpxfhpx xabournq oryyraq zbgures wvmm qvyqb cbea ergneq jrgonpx gbjryurnq enturnq furznyr cvff oybjwbo unaqwbo evzwbo ohxxnxr tnatonat phzfubg pernzcvr crqbcuvy cnrqbcuvy').split(' ');
/** Rude only as a whole word, or its plural. */
const WORDS = new Set(turn('cuhx nff nefr pbpx qvpx cevpx gvgf gvggl gvggvrf gjng pyvg phz phzzvat snt qlxr xvxr puvax fcvp tbbx cnxv pbba genaal genaavrf fcnfgvp fcnm zbat jbt abapr fynt zvatr gbffre xlf avt ubzb yrfob encr encrf encrq encvat encvfg zbsb fgsh zvys crqb cnrqb spx shx shd shp shxva shxvat shxxre shxxn fulg ovngpu orlbgpu pahg').split(' '));
/** Innocent words that contain a stem. */
const FINE = new Set(['shiitake', 'shitake', 'mishit', 'scunthorpe', 'swank', 'swanky', 'niggle', 'niggles', 'niggling', 'snigger', 'sniggers', 'sniggering', 'retardant', 'pussycat', 'pussyfoot']);
const LEET: Record<string, string> = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's', '!': 'i' };
/** What the room sees instead of a rude guess. */
export const BLEEP = '#@$%!';

const bad = (token: string) => {
  if (FINE.has(token)) return false;
  // "fuuuuck": a run of three or more is one letter stretched; "fuuck" is the same word with a stutter.
  const tight = token.replace(/(.)\1{2,}/g, '$1$1'), flat = tight.replace(/(.)\1/g, '$1');
  for (const form of [token, tight, flat]) {
    if (WORDS.has(form) || form.endsWith('s') && WORDS.has(form.slice(0, -1)) || form.endsWith('es') && WORDS.has(form.slice(0, -2))) return true;
    if (STEMS.some(stem => form.includes(stem))) return true;
  }
  return false;
};
export function isRude(text: string): boolean {
  // An exclamation mark stands for a letter only inside a word ("sh!t"), not at the end of one ("ass!").
  const tokens = text.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/!+(?![a-z0-9])/g, ' ').replace(/[013457@$!]/g, char => LEET[char]).split(/[^a-z]+/).filter(Boolean);
  // Letters spelled out one at a time ("f u c k", "f.u.c.k") read as one word; so does a word cut in two ("fu ck").
  const words: string[] = []; let run = '';
  for (const token of [...tokens, '']) { if (token.length === 1) { run += token; continue; } if (run.length > 1) words.push(run); run = ''; if (token) words.push(token); }
  if (words.some(bad)) return true;
  return tokens.some((token, index) => index > 0 && (WORDS.has(tokens[index - 1] + token) || STEMS.includes(tokens[index - 1] + token)));
}
