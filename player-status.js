// What an injury status means for the pickup planners. Yahoo's codes differ by
// sport and carry suffixes (IR-R, PUP-P, IR-LT); FantasyPros spells some out.
// Waiver flags (W, FA) and anything unknown are ''.
const OUT = /^(O|OUT|INJ|OFS|SUSP|NA|LTIR|(IR|IL|PUP|NFI)([-+].*)?)$/;
const QUESTIONABLE = ['Q', 'D', 'DTD', 'GTD', 'QUESTIONABLE', 'DOUBTFUL', 'DAY-TO-DAY'];

export function playerAvailability(status) {
  const code = String(status || '').trim().toUpperCase();
  return OUT.test(code) ? 'out' : QUESTIONABLE.includes(code) ? 'questionable' : '';
}
