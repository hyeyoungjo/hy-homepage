// Marks the stressed syllable of English words for the /record page.
// The CMU Pronouncing Dictionary gives each vowel sound a stress digit (1 = primary).
// Spelling is matched to it vowel group by vowel group (no hyphenation dictionary), then
// the stressed syllable is cut out with the usual onset rule: consonants between two
// vowels go to the later syllable as far as they form a valid English onset (str, pl, th…).
// Words that do not line up, one-syllable words, and unknown words are left plain.
import { dictionary } from 'cmu-pronouncing-dictionary';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const ONSETS = new Set(
  'bl br ch cl cr dr fl fr gl gr kn ph pl pr qu sc sch scr sh shr sk sl sm sn sp spl spr squ st str sw th thr tr tw wh wr'.split(' '),
);
const isVowel = (c: string) => /[aeiouy]/i.test(c);

/** Index (0-based) of the primary-stressed vowel and the vowel count, from CMU phones. */
function stressOf(word: string): { at: number; count: number } | null {
  const w = word.toLowerCase();
  const phones = dictionary[w] ?? dictionary[w.replace(/'s$/, '')];
  if (!phones) return null;
  const vowels = phones.split(' ').filter((p) => /\d$/.test(p));
  const at = vowels.findIndex((v) => v.endsWith('1'));
  return at < 0 ? null : { at, count: vowels.length };
}

type Span = { start: number; end: number };

/** Vowel-letter groups; y before another vowel starts its own group, a final silent e is dropped. */
function vowelGroups(word: string): Span[] {
  const groups: Span[] = [];
  for (const m of word.matchAll(/[aeiouy]+/gi)) {
    let start = m.index!;
    const end = start + m[0].length;
    if (start === 0 && /^y[aeiou]/i.test(m[0])) start += 1; // "you", "yes": y is a consonant
    // "flying", "Ryan", "enjoyed": split after a y that is followed by another vowel.
    const y = m[0].search(/y(?=[aeiou])/i);
    if (y >= 0 && start === m.index) {
      const cut = m.index! + y + 1;
      if (cut > start) groups.push({ start, end: cut });
      groups.push({ start: cut, end });
    } else if (start < end) groups.push({ start, end });
  }
  const last = groups.at(-1);
  if (groups.length > 1 && last && last.end === word.length && last.end - last.start === 1 && /e$/i.test(word) && !/[^aeiou]le$/i.test(word))
    groups.pop();
  return groups;
}

/** Longest tail of a consonant run that can begin a syllable. */
function onsetLength(run: string, next = '') {
  if (/gh$/i.test(run)) return 0; // "through|out": gh closes the syllable before
  if (/[^aeiouy]l$/i.test(run) && /^e/i.test(next)) return 2; // "ti|tle", "ti|tled"
  for (let n = Math.min(3, run.length); n > 1; n--) if (ONSETS.has(run.slice(-n).toLowerCase())) return n;
  return run.length ? 1 : 0;
}

function syllable(word: string, groups: Span[], i: number): Span {
  const g = groups[i];
  const prevEnd = i > 0 ? groups[i - 1].end : 0;
  const before = word.slice(prevEnd, g.start);
  const start = i === 0 ? 0 : g.start - onsetLength(before, word.slice(g.start));
  if (i === groups.length - 1) return { start, end: word.length }; // last syllable runs to the end
  const after = word.slice(g.end, groups[i + 1].start);
  return { start, end: g.end + (after.length - onsetLength(after, word.slice(groups[i + 1].start))) };
}

function markWord(word: string): string {
  const s = stressOf(word);
  if (!s || s.count < 2) return esc(word);
  const base = word.replace(/'s$/i, '');
  const groups = vowelGroups(base);
  // A silent -ed or -es ("enjoyed", "faces" stays): drop that e when it is one group too many.
  if (groups.length === s.count + 1 && /e[ds]$/i.test(base)) groups.pop();
  let i = -1;
  if (groups.length === s.count) i = s.at;
  else if (s.at === 0 && groups.length > 1) i = 0; // first-syllable stress is safe even when counts differ
  if (i < 0) return esc(word);
  const { start, end } = syllable(base, groups, i);
  if (start >= end || [...base.slice(start, end)].every((c) => !isVowel(c))) return esc(word);
  return esc(word.slice(0, start)) + '<b>' + esc(word.slice(start, end)) + '</b>' + esc(word.slice(end));
}

/** Plain text -> HTML with the stressed syllable of each English word in <b>. */
export function markStress(text: string): string {
  let out = '';
  let last = 0;
  for (const m of text.matchAll(/[A-Za-z]+(?:'[A-Za-z]+)?/g)) {
    out += esc(text.slice(last, m.index)) + markWord(m[0]);
    last = m.index! + m[0].length;
  }
  return out + esc(text.slice(last));
}
