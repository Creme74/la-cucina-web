// Recalcule les quantités d'une ligne d'ingrédient pour un autre nombre de personnes.
// Copie fidèle de LaCucinaDiMonica/Model/QuantityScaler.swift (l'app Mac) : mêmes règles, mêmes résultats.
//
// - Grammes et millilitres : au gramme près (180 g pour 4 → 225 g pour 5).
// - Kilos, litres, centilitres… : avec leurs décimales (25 cl pour 4 → 37,5 cl pour 6).
// - Cuillères, pincées, verres… : au quart près.
// - Ce qui se compte (œufs, carottes…) :
//   - "cooking" (la recette à l'écran) : la vraie quantité, au quart près (2 carottes pour 8 → 2,5 pour 10) ;
//   - "shopping" (la liste de courses) : arrondi au-dessus (2 carottes pour 8 → 3 pour 10).

const FRACTIONS = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 0.125 };
const NUMBER = String.raw`(?:\d+\s+\d+/\d+|\d+/\d+|\d+\s?[½¼¾⅓⅔⅛]|\d+(?:[.,]\d+)?|[½¼¾⅓⅔⅛])`;
const REGEX = new RegExp(String.raw`^\s*(` + NUMBER + String.raw`)(?:(\s*(?:-|–|à)\s*)(` + NUMBER + `))?`, 'd');

const FINE_UNITS = new Set(['g', 'gr', 'grs', 'grm', 'grms', 'gramme', 'grammes', 'mg', 'ml']);
const COARSE_UNITS = new Set(['kg', 'kilo', 'kilos', 'cl', 'dl', 'l', 'litre', 'litres', 'oz', 'lb', '%']);
const SPOON_UNITS = new Set([
  'c', 'cuillère', 'cuillères', 'cuillere', 'cuilleres', 'cuillerre', 'cuillerres',
  'cuil', 'cs', 'cc', 'càs', 'càc', 'cas', 'cac', 'cs.', 'cc.',
  'tasse', 'tasses', 'verre', 'verres', 'bol', 'bols', 'pincée', 'pincées', 'pincee', 'pincees',
  'louche', 'louches', 'dose', 'doses', 'noix', 'filet', 'trait',
]);

function trimChars(text, chars) {
  let start = 0, end = text.length;
  while (start < end && chars.includes(text[start])) start++;
  while (end > start && chars.includes(text[end - 1])) end--;
  return text.slice(start, end);
}

function kindOf(rest) {
  const trimmed = rest.replace(/^[ \t]+|[ \t]+$/g, '').toLowerCase();
  const token = trimmed.match(/^\S*/)[0];
  const word = trimChars(token, ".,;:'’");
  if (FINE_UNITS.has(word)) return 'fine';
  if (COARSE_UNITS.has(word)) return 'coarse';
  if (SPOON_UNITS.has(word)) return 'spoon';
  return 'countable';
}

export function quantityValue(raw) {
  const t = raw.trim();
  const last = t[t.length - 1];
  if (last in FRACTIONS) {
    const whole = t.slice(0, -1).trim();
    return (whole === '' ? 0 : (Number(whole) || 0)) + FRACTIONS[last];
  }
  if (t.includes('/')) {
    let total = 0;
    for (const part of t.split(' ').filter(Boolean)) {
      if (part.includes('/')) {
        const ab = part.split('/');
        const a = Number(ab[0]), b = Number(ab[1]);
        if (ab.length !== 2 || ab[0] === '' || ab[1] === '' || isNaN(a) || isNaN(b) || b === 0) return null;
        total += a / b;
      } else {
        const whole = Number(part);
        if (isNaN(whole)) return null;
        total += whole;
      }
    }
    return total;
  }
  const n = Number(t.replace(',', '.'));
  return t === '' || isNaN(n) ? null : n;
}

/** Comme le NumberFormatter fr_FR du Mac : virgule, sans zéros inutiles, arrondi « au plus proche ». */
function decimalFR(x, decimals) {
  const factor = 10 ** decimals;
  const rounded = Math.round(x * factor + 1e-9) / factor;
  let text = rounded.toFixed(decimals);
  if (decimals > 0) text = text.replace(/0+$/, '').replace(/\.$/, '');
  return text.replace('.', ',');
}

function quarters(x) {
  const q = Math.max(0.25, Math.round(x * 4) / 4);
  if (q === 0.25) return '¼';
  if (q === 0.5) return '½';
  if (q === 0.75) return '¾';
  return decimalFR(q, 2);
}

function format(x, kind, purpose) {
  if (kind === 'countable' && purpose === 'shopping') {
    // 5,05 → 5 ; 5,3 → 6 : on n'achète pas 5,3 œufs, ni une demi-carotte.
    return String(Math.max(1, Math.ceil(x - 0.05)));
  }
  if (kind === 'countable' || kind === 'spoon') return quarters(x);
  if (kind === 'fine') return x >= 10 ? String(Math.round(x)) : decimalFR(x, 2);
  return decimalFR(x, 3);
}

export function scaleByFactor(line, factor, purpose = 'cooking') {
  const match = REGEX.exec(line);
  if (!match) return line;
  const end = match.indices[0][1];
  const kind = kindOf(line.slice(end));
  const replacements = [];
  for (const group of [1, 3]) {
    if (match[group] === undefined) continue;
    const value = quantityValue(match[group]);
    if (value === null) continue;
    replacements.push([match.indices[group], format(value * factor, kind, purpose)]);
  }
  let result = line;
  for (const [[start, stop], text] of replacements.sort((a, b) => b[0][0] - a[0][0])) {
    result = result.slice(0, start) + text + result.slice(stop);
  }
  return result;
}

export function scaleLine(line, base, target, purpose = 'cooking') {
  if (!(base > 0) || !(target > 0) || base === target) return line;
  return scaleByFactor(line, target / base, purpose);
}
