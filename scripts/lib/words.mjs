// Puts a sentence into one comparable form, so what Whisper writes ("$3,000", "50%", "center")
// matches what the script says ("three thousand dollars", "fifty percent", "centre").
// Both sides go through the same steps, so a rule only has to be consistent, not clever.

const UNITS = Object.fromEntries('zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'
  .split(' ').map((w, i) => [w, i]));
const TENS = Object.fromEntries('twenty thirty forty fifty sixty seventy eighty ninety'.split(' ').map((w, i) => [w, (i + 2) * 10]));
const SCALES = { thousand: 1e3, million: 1e6, billion: 1e9 };
const SMALL = new Set(['a', 'an', 'the']);

/** Joins runs of number words and digits into one number: ["fifty", "million"] and ["50", "million"] → ["50000000"]. */
function joinNumbers(words) {
  const out = [];
  let i = 0;
  while (i < words.length) {
    let total = 0, cur = null, last = '';
    const start = i;
    for (; i < words.length; i++) {
      const w = words[i];
      if (/^\d+(\.\d+)?$/.test(w)) {
        if (cur !== null && last !== 'scale') break;
        cur = (cur ?? 0) + Number(w); last = 'unit';
      } else if (w in TENS) {
        if (last === 'unit' || last === 'tens') break;
        cur = (cur ?? 0) + TENS[w]; last = 'tens';
      } else if (w in UNITS) {
        if (last === 'unit' || (last === 'tens' && (UNITS[w] > 9 || UNITS[w] === 0))) break;
        cur = (cur ?? 0) + UNITS[w]; last = 'unit';
      } else if (w === 'hundred' && cur !== null && last !== 'scale') {
        cur *= 100; last = 'hundred';
      } else if (w in SCALES && cur !== null) {
        total += cur * SCALES[w]; cur = 0; last = 'scale';
      } else if (w === 'and' && last === 'hundred' && (words[i + 1] in UNITS || words[i + 1] in TENS)) {
        continue;
      } else if (w === 'point' && last === 'unit' && words[i + 1] in UNITS) {
        let digits = '';
        while (words[i + 1] in UNITS) digits += UNITS[words[++i]];
        cur = Number(`${cur}.${digits}`); last = 'unit';
      } else break;
    }
    if (i === start) out.push(words[i++]);
    else out.push(String(+(total + (cur ?? 0)).toFixed(6)));
  }
  return out;
}

/** "Two centres cost $3,000." → ["2", "centers", "cost", "3000", "dollars"] */
export function canonical(text) {
  const plain = text.toLowerCase()
    .replace(/[’']/g, '')
    .replace(/(\d),(?=\d{3}\b)/g, '$1')
    .replace(/\$\s?(\d[\d.]*)(\s(?:thousand|million|billion))?/g, '$1$2 dollars')
    .replace(/%/g, ' percent ');
  const words = plain.match(/\d+(?:\.\d+)?|\p{L}+/gu) ?? [];
  return joinNumbers(words)
    .filter((w) => !SMALL.has(w))
    .map((w) => w.replace(/tre(s?)$/, 'ter$1').replace(/([lbvi])our/, '$1or').replace(/([iy])s(e[sd]?|ing|ation)$/, '$1z$2'));
}
