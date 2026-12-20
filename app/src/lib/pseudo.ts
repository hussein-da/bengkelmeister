// pseudo-lokalisierung: akzente und rund 40 prozent mehr text, zum testen der textlänge
const MAP: Record<string, string> = {
  a: 'à', e: 'é', i: 'î', o: 'ö', u: 'ü', c: 'ç', n: 'ñ', y: 'ý',
  A: 'Å', E: 'É', I: 'Î', O: 'Ö', U: 'Ü', C: 'Ç', N: 'Ñ', Y: 'Ý',
};

export function pseudoLocalize(text: string): string {
  const mapped = [...text].map((c) => MAP[c] ?? c).join('');
  const extra = Math.ceil(text.length * 0.4);
  // füllwörter statt einem langen block, damit der umbruch wie echter text wirkt
  let filler = '';
  while (filler.length < extra) filler += ' ' + 'ˑ'.repeat(Math.min(5, extra - filler.length));
  return `[${mapped}${filler}]`;
}
