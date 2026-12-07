// Range un texte collé (page web, e-mail, document, texte d'une photo) en recette, avec des règles simples.
// Copie fidèle de LaCucinaDiMonica/Import/RecipeTextParser.swift (l'app Mac) : mêmes règles, mêmes résultats.
//
// - les titres de rubriques (« Ingrédients », « Préparation », « Astuce »…) découpent le texte ;
// - « Pour 4 personnes », « Préparation : 20 min », « Cuisson : 1 h 10 » sont reconnus où qu'ils soient ;
// - sans rubriques : les lignes courtes qui commencent par une quantité sont des ingrédients,
//   les phrases plus longues sont des étapes ;
// - les lignes coupées par la mise en page sont recollées.

const len = (s) => [...s].length;
const firstChar = (s) => (s ? [...s][0] : undefined);
const lastChar = (s) => { const a = [...s]; return a[a.length - 1]; };
const isLetter = (c) => c !== undefined && /\p{L}/u.test(c);
const isUpper = (c) => c !== undefined && /\p{Lu}/u.test(c);
const isLower = (c) => c !== undefined && /\p{Ll}/u.test(c);
const isNumber = (c) => c !== undefined && /\p{N}/u.test(c);
const letters = (s) => [...s].filter(isLetter);
const words = (s) => s.split(' ').filter(Boolean);

function trimChars(s, chars) {
  const a = [...s];
  let i = 0, j = a.length;
  while (i < j && chars.includes(a[i])) i++;
  while (j > i && chars.includes(a[j - 1])) j--;
  return a.slice(i, j).join('');
}
const trimSpaces = (s) => s.replace(/^[ \t  -   　]+|[ \t  -   　]+$/g, '');

const regexCache = new Map();
/** Comme NSRegularExpression : insensible à la casse par défaut. */
function firstMatch(pattern, text, caseSensitive = false) {
  const key = (caseSensitive ? 'Aa:' : '') + pattern;
  let re = regexCache.get(key);
  if (!re) {
    re = new RegExp(pattern, caseSensitive ? 'u' : 'iu');
    regexCache.set(key, re);
  }
  const m = re.exec(text);
  if (!m) return null;
  return { index: m.index, end: m.index + m[0].length, groups: m.slice(1).map((g) => g ?? '') };
}

export function fold(s) {
  return s.normalize('NFD').replace(/\p{M}/gu, '').normalize('NFC').toLowerCase().replace(/’/g, "'");
}

export function clean(line) {
  let s = line.replace(/ /g, ' ').replace(/​/g, '').replace(/\t/g, ' ');
  while (s.includes('  ')) s = s.replace(/ {2}/g, ' ');
  return trimSpaces(s);
}

const capitalizeFirst = (s) => (s ? firstChar(s).toUpperCase() + [...s].slice(1).join('') : s);

function niceTitle(s) {
  const l = letters(s);
  if (!l.length || !l.every(isUpper)) return s;
  return capitalizeFirst(s.toLowerCase());
}

const FRACTION_CHARS = '½¼¾⅓⅔⅛';
const BULLET_CHARS = '•·-–—*▪◦●○■□☐✓✔►▶➤><|';

function stripBullet(s) {
  let a = [...s];
  while (a.length && (BULLET_CHARS.includes(a[0]) || a[0] === ' ')) a.shift();
  return trimSpaces(a.join(''));
}

function stripStepNumber(s) {
  let t = stripBullet(s);
  let m;
  if ((m = firstMatch(String.raw`^(?:[ÉéEe]tape|Step)\s*\d{1,2}\s*[.):\-–]?\s*`, t, true))) t = t.slice(m.end);
  else if ((m = firstMatch(String.raw`^\d{1,2}\s*[.):\-–]\s*`, t, true))) t = t.slice(m.end);
  else if ((m = firstMatch(String.raw`^\d{1,2}\s+(?=\p{Lu})`, t, true))) t = t.slice(m.end);
  return trimSpaces(t);
}

function startsWithQuantity(line) {
  const first = firstChar(line);
  if (first === undefined) return false;
  if (FRACTION_CHARS.includes(first)) return true;
  if (!isNumber(first)) return false;
  return firstMatch(String.raw`^\d{1,2}\s*[.)]\s+\D`, line) === null; // « 1. Mélanger » est une étape
}

function startsWithBullet(line) {
  const first = firstChar(line);
  return first !== undefined && BULLET_CHARS.includes(first) && len(line) > 2;
}

function startsWithStepNumber(folded) {
  return firstMatch(String.raw`^(?:etape|step)\s*\d{1,2}`, folded) !== null
    || firstMatch(String.raw`^\d{1,2}\s*[.):\-–]\s+\S`, folded) !== null;
}

const looksLikeIngredient = (line) => (startsWithQuantity(line) || startsWithBullet(line)) && len(line) < 90;

function looksLikeSentence(line) {
  if (startsWithQuantity(line) || startsWithBullet(line)) return false;
  if (len(line) > 80) return true;
  return len(line) > 45 && (line.endsWith('.') || line.endsWith('!'));
}

const STEP_VERBS = new Set([
  'pelez', 'epluchez', 'coupez', 'ciselez', 'emincez', 'hachez', 'lavez', 'rincez', 'egouttez', 'ajoutez',
  'faites', 'mettez', 'versez', 'melangez', 'fouettez', 'battez', 'incorporez', 'prechauffez', 'laissez',
  'couvrez', 'deposez', 'disposez', 'etalez', 'enfournez', 'servez', 'salez', 'poivrez', 'remuez', 'portez',
  'chauffez', 'rechauffez', 'reservez', 'retirez', 'otez', 'deglacez', 'assaisonnez', 'nappez', 'garnissez',
  'parsemez', 'beurrez', 'huilez', 'farinez', 'decoupez', 'detaillez', 'plongez', 'pochez', 'saisissez',
  'rissolez', 'dorez', 'glissez', 'repartissez', 'roulez', 'pliez', 'petrissez', 'abaissez', 'sortez',
  'demoulez', 'reduisez', 'mixez', 'filtrez', 'passez', 'arrosez', 'badigeonnez', 'taillez', 'rapez',
  'zestez', 'pressez', 'decortiquez',
  'peler', 'eplucher', 'couper', 'ciseler', 'emincer', 'hacher', 'laver', 'ajouter', 'faire', 'mettre',
  'verser', 'melanger', 'fouetter', 'battre', 'incorporer', 'prechauffer', 'laisser', 'couvrir', 'deposer',
  'disposer', 'etaler', 'enfourner', 'servir', 'saler', 'poivrer', 'remuer', 'porter', 'chauffer',
  'reserver', 'retirer', 'oter', 'deglacer', 'assaisonner', 'parsemer', 'beurrer', 'decouper', 'plonger',
  'cuire', 'faites-la', 'faites-le', 'faites-les',
]);

function looksLikeStep(line) {
  if (len(line) <= 25 || startsWithQuantity(line)) return false;
  const firstWord = trimChars(fold(words(line)[0] || ''), ',.:;');
  if (STEP_VERBS.has(firstWord)) return true;
  // « Pelez l'oignon. Coupez la carotte… » : deux phrases sur la même ligne.
  return len(line) > 40 && firstMatch(String.raw`[a-z\)]\.\s+\p{Lu}`, line, true) !== null;
}

const startsWithBareStepNumber = (line) => firstMatch(String.raw`^\d{1,2}\s+\p{Lu}`, line, true) !== null;

function letterSpacedWord(line) {
  const parts = words(line);
  if (parts.length < 3 || !parts.every((p) => len(p) <= 2 && [...p].every(isLetter))) return null;
  const word = parts.join('');
  return [...word].every(isUpper) ? word : null;
}

function isShortCapitalsLine(line) {
  const l = letters(line);
  return len(line) <= 30 && l.length >= 3 && l.every(isUpper) && words(line).length <= 4;
}

function sourceLine(line, folded) {
  if (len(line) >= 80) return null;
  const m = firstMatch(String.raw`^(?:recette de|recette :|source\s*:|d'apres)\s*(.+)$`, folded);
  if (!m) return null;
  const source = trimSpaces([...line].slice(-len(m.groups[0])).join(''));
  return source || null;
}

/** Retire ce qui n'est pas la recette (pieds de page, adresses, liens, en-têtes d'e-mail, dates…). */
function removingNoise(text) {
  let isEmail = false;
  const kept = text.split(/\r\n|[\n\r\u2028\u2029\u0085\v\f]/).filter((raw) => {
    const line = clean(raw);
    const folded = fold(line);
    if (firstMatch(String.raw`^la cucina di (?:monica|moma)\s*[·•\-–—]`, folded)) return false;
    if (firstMatch(String.raw`[\w.+-]+@[\w-]+\.[\w.]+`, line)) { isEmail = true; return false; }
    if (firstMatch(String.raw`https?://|www\.`, folded)) return false;
    if (firstMatch(String.raw`^(?:m\s+)?gmail\b`, folded)) { isEmail = true; return false; }
    if (firstMatch(String.raw`^\d+\s*(?:of|sur|de|/)\s*\d+\b`, folded)) return false;
    if (firstMatch(String.raw`^\d+\s+messages?$`, folded)) { isEmail = true; return false; }
    if (firstMatch(String.raw`^(?:to|from|cc|cci|bcc|a|de|objet|subject|date|envoye|sent|re|tr|fwd?)\s*:`, folded)) {
      isEmail = true; return false;
    }
    if (firstMatch(String.raw`^(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?,?\s+[a-z]+\.?\s+\d{1,2},?\s+\d{4}`, folded)) return false;
    if (firstMatch(String.raw`^(?:lun|mar|mer|jeu|ven|sam|dim)[a-z]*\.?\s+\d{1,2}\s+[a-z]+\.?\s+\d{4}`, folded)) return false;
    if (firstMatch(String.raw`^\d{1,2}/\d{1,2}/\d{2,4},?\s+\d{1,2}[:h]\d{2}`, folded)) return false;
    return true;
  });
  return { text: kept.join('\n'), isEmail };
}

const startsStepWithoutHeading = (line) => len(line) > 30 && startsWithBareStepNumber(line) && words(line).length >= 5;

function withoutRecipePrefix(title) {
  const m = firstMatch(String.raw`^(?:la |ma |notre )?recette\s+(?:de la |de l'|du |des |de |d')`, title);
  if (!m || m.end >= title.length) return title;
  const rest = trimSpaces(title.slice(m.end));
  if (len(rest) < 3) return title;
  return capitalizeFirst(rest);
}

function isPlausibleTitle(line) {
  const n = len(line);
  if (n < 3 || n > 70 || line.endsWith('.') || line.includes('. ') || isLower(firstChar(line))) return false;
  return letters(line).length / n > 0.55 && !startsWithQuantity(line);
}

const JUNK_EXACT = new Set([
  'imprimer', 'partager', 'enregistrer', 'sauvegarder', 'ajouter a mes favoris', 'favoris',
  'commenter', "j'aime", 'publicite', 'facile', 'tres facile', 'moyen', 'difficile', 'bon marche',
  'cout moyen', 'assez cher', 'niveau', 'budget', 'difficulte', 'cout', 'imprimer la recette',
  'partager la recette', 'voir la video', 'video', 'noter cette recette',
]);

function isJunk(line, folded) {
  const f = trimChars(folded, ' :.!');
  if (JUNK_EXACT.has(f)) return true;
  if (f.includes('http') || f.includes('www.') || f.startsWith('©')) return true;
  if (firstMatch(String.raw`^(?:page\s*)?\d+\s*/\s*\d+$`, f)) return true;
  if (firstMatch(String.raw`\d([.,]\d)?\s*/\s*5\b`, f) && len(line) < 40) return true;
  if (firstMatch(String.raw`^\(?\d+\s*(avis|commentaires?|votes?|notes?)\)?$`, f)) return true;
  if (len(line) === 1 && !isNumber(firstChar(line))) return true;
  return false;
}

const FOOTER_MARKERS = [
  'commentaires', 'vous aimerez aussi', 'recettes similaires', 'a decouvrir aussi', 'dans la meme categorie',
  'nos autres recettes', 'voir aussi', 'les avis', 'avis des internautes',
];
function isFooter(folded) {
  const f = trimChars(folded, ' :.!');
  return FOOTER_MARKERS.some((m) => f === m || f.startsWith(m + ' ('));
}

function splitInlineBullets(text) {
  return text.split(/\r\n|[\n\r\u2028\u2029\u0085\v\f]/).flatMap((line) => {
    const parts = line.split(' • ').flatMap((p) => p.split(' · ')).flatMap((p) => p.split(' ▪ '));
    return parts.length > 1 ? parts.map((p) => '• ' + trimSpaces(p)) : [line];
  });
}

// ----- Personnes et temps -----

const SERVINGS_PATTERNS = [
  String.raw`pour\s+(\d{1,2})\s*(?:personnes?|pers\.?|parts?|portions?|convives?|gourmands?|enfants?|adultes?)?\b`,
  String.raw`(\d{1,2})\s*(?:personnes?|pers\.?|parts?|portions?|convives?)\b`,
  String.raw`(?:portions?|parts?|personnes?|nombre de personnes|nb de personnes|rendement)\s*:?\s*(\d{1,2})`,
];
const DURATION_PART = String.raw`((?:\d+\s*(?:h|heures?)\s*(?:\d{1,2}\s*(?:min|mn|minutes?)?)?)|(?:\d+\s*(?:min|mn|minutes?)))`;
const PREP_PATTERN = String.raw`(?:temps de )?(?:preparation|prep\.?)\s*:?\s*` + DURATION_PART;
const COOK_PATTERN = String.raw`(?:temps de )?cuisson\s*:?\s*` + DURATION_PART;
const OTHER_TIME_PATTERN = String.raw`(?:temps total|total|repos|attente|refrigeration|marinade)\s*:?\s*` + DURATION_PART;

export function duration(text) {
  let m = firstMatch(String.raw`(\d+)\s*(?:h|heures?)\s*(\d{1,2})?`, text);
  if (m) return (parseInt(m.groups[0], 10) || 0) * 60 + (parseInt(m.groups[1], 10) || 0);
  m = firstMatch(String.raw`(\d+)\s*(?:min|mn|minutes?)`, text);
  if (m) return parseInt(m.groups[0], 10);
  return null;
}

const removeRange = (s, m) => s.slice(0, m.index) + s.slice(m.end);

function extractMetadata(line, folded, result) {
  if (!/\d/.test(folded) || len(line) >= 70) return false;
  let remaining = folded;
  if (len(line) < 60 || result.servings === null) {
    for (const pattern of SERVINGS_PATTERNS) {
      const m = firstMatch(pattern, remaining);
      const n = m ? parseInt(m.groups[0], 10) : NaN;
      if (m && /^\d+$/.test(m.groups[0]) && n >= 1 && n <= 60) {
        if (result.servings === null) result.servings = n;
        remaining = removeRange(remaining, m);
        break;
      }
    }
  }
  for (const [pattern, isPrep] of [[PREP_PATTERN, true], [COOK_PATTERN, false]]) {
    const m = firstMatch(pattern, remaining);
    const minutes = m ? duration(m.groups[0]) : null;
    if (m && minutes !== null) {
      if (isPrep) result.prepMinutes = result.prepMinutes ?? minutes;
      else result.cookMinutes = result.cookMinutes ?? minutes;
      remaining = removeRange(remaining, m);
    }
  }
  const other = firstMatch(OTHER_TIME_PATTERN, remaining);
  if (other) remaining = removeRange(remaining, other);
  if (len(remaining) === len(folded)) return false;
  return letters(remaining).length < 8;
}

// ----- Rubriques -----

const INGREDIENT_HEADINGS = [
  'ingredients', 'ingredient', 'les ingredients', 'liste des ingredients', 'il vous faut',
  'vous aurez besoin', 'vous aurez besoin de', "ce qu'il vous faut", 'pour la recette',
];
const STEP_HEADINGS = [
  'preparation', 'la preparation', 'etapes', 'les etapes', 'etapes de preparation', 'instructions',
  'realisation', 'la realisation', 'methode', 'deroulement', 'progression', 'marche a suivre',
  'mode operatoire', 'procede', 'recette', 'deroulement de la recette', 'preparation de la recette',
];
const NOTE_HEADINGS = [
  'astuce', 'astuces', 'conseil', 'conseils', 'note', 'notes', 'le petit plus', 'bon a savoir',
  'variante', 'variantes', 'suggestion', 'suggestions', 'remarque', 'remarques', 'le conseil du chef',
  "l'astuce du chef", 'a noter',
];

function heading(line, folded) {
  if (len(line) > 60) return null;
  const trimmed = trimChars(folded, ' :.-–—•*#');
  const head = trimSpaces(trimmed.split(/[:(]/)[0]);
  const colon = line.indexOf(':');
  const rest = colon >= 0 ? trimSpaces(line.slice(colon + 1)) : '';
  if (INGREDIENT_HEADINGS.includes(head)) return ['ingredients', rest];
  const pour = head.split(' pour ');
  if (pour.length > 1 && INGREDIENT_HEADINGS.includes(trimSpaces(pour[0]))) return ['ingredients', ''];
  if (NOTE_HEADINGS.includes(head)) return ['notes', rest];
  if (STEP_HEADINGS.includes(head)) {
    if (firstMatch(DURATION_PART, trimmed)) return null; // « Préparation : 20 min » est un temps
    return ['steps', rest];
  }
  return null;
}

// ----- Ajout des lignes -----

function join(a, b) {
  const chars = [...a];
  if (a.endsWith('-') && chars.length >= 2 && isLetter(chars[chars.length - 2]) && isLower(firstChar(b))) {
    return a.slice(0, -1) + b;
  }
  return a + ' ' + b;
}

const CONTINUATION_WORDS = ['de', "d'", 'du', 'des', 'ou', 'et', 'a', 'au', 'aux', 'en', 'la', 'le', 'les', 'pour', 'avec', 'sans'];

function isIngredientContinuation(line, previous) {
  const first = firstChar(line);
  if (first === undefined) return false;
  if (startsWithQuantity(line) || startsWithBullet(line)) return false;
  if (first === '(') return true;
  const prevWords = words(previous);
  const lastWord = fold(prevWords[prevWords.length - 1] || '');
  if (CONTINUATION_WORDS.includes(lastWord) || previous.endsWith(',')) return true;
  if (isLower(first) && firstMatch(String.raw`\d\s*(?:g|kg|mg|ml|cl|dl|l)?$`, previous) && len(previous) > 8) return true;
  if (!isLower(first) || previous.endsWith(')')) return false;
  if (len(previous) >= 28) return true;
  const w = words(line);
  return len(previous) >= 15 && w.length === 1
    && firstMatch('(?:é|ée|és|ées|i|ie|is|ies|u|ue|us|ues)$', w[0]) !== null;
}

function startsNewSentenceStep(line, previous, paragraphBreak, numberedRecipe) {
  if (numberedRecipe) return false;
  if (paragraphBreak) return true;
  const last = lastChar(trimSpaces(previous));
  const ends = last !== undefined && '.!?'.includes(last);
  return ends && isUpper(firstChar(line));
}

function add(line, section, result, paragraphBreak, state) {
  if (section === 'ingredients') {
    const last = result.ingredients[result.ingredients.length - 1];
    if (last !== undefined && isIngredientContinuation(line, last)) result.ingredients[result.ingredients.length - 1] = last + ' ' + line;
    else result.ingredients.push(line);
  } else if (section === 'steps') {
    const numbered = startsWithStepNumber(fold(line)) || startsWithBullet(line) || startsWithBareStepNumber(line);
    if (numbered) state.stepNumbersSeen = true;
    const last = result.steps[result.steps.length - 1];
    if (last !== undefined && !numbered && !startsNewSentenceStep(line, last, paragraphBreak, state.stepNumbersSeen)) {
      result.steps[result.steps.length - 1] = join(last, line);
    } else result.steps.push(line);
  } else if (section === 'notes') {
    const last = result.notes[result.notes.length - 1];
    if (last !== undefined && !paragraphBreak) result.notes[result.notes.length - 1] = join(last, line);
    else result.notes.push(line);
  }
}

// ----- Analyse -----

export function parseRecipeText(rawText, fallbackTitle = '') {
  const result = { title: '', servings: null, prepMinutes: null, cookMinutes: null, ingredients: [], steps: [], notes: [], categoryName: null, origin: '' };
  let section = 'header';
  let paragraphBreak = true;
  const state = { stepNumbersSeen: false };
  let pendingStepNumber = null;

  const { text, isEmail } = removingNoise(rawText.normalize('NFC'));
  for (const rawLine of splitInlineBullets(text)) {
    let line = clean(rawLine);
    if (!line) { paragraphBreak = true; continue; }
    if (section === 'steps' || section === 'ingredients') {
      if (firstMatch(String.raw`^\d{1,2}$`, line)) {
        pendingStepNumber = line;
        state.stepNumbersSeen = true;
        continue;
      }
      if (pendingStepNumber !== null) {
        if (section === 'ingredients' && !looksLikeStep(line)) {
          line = pendingStepNumber + ' ' + line;
        } else {
          line = `${pendingStepNumber}. ` + line;
          if (section === 'ingredients') { section = 'steps'; paragraphBreak = true; }
        }
        pendingStepNumber = null;
      }
    }
    const folded = fold(line);
    if (isFooter(folded)) break;
    if (isJunk(line, folded)) continue;

    const consumed = extractMetadata(line, folded, result);

    const h = heading(line, folded);
    if (h) {
      section = h[0];
      paragraphBreak = true;
      if (!h[1] || consumed) continue;
      add(h[1], section, result, true, state);
      paragraphBreak = false;
      continue;
    }
    if (consumed) continue;

    if (section === 'header') {
      const category = letterSpacedWord(line);
      const source = category ? null : sourceLine(line, folded);
      if (category) {
        if (result.categoryName === null) result.categoryName = category;
      } else if (source) {
        if (!result.origin) result.origin = source;
      } else if (isPlausibleTitle(line) && len(line) > len(result.title)) {
        if (result.categoryName === null && isShortCapitalsLine(line)) result.categoryName = line;
        result.title = line;
      } else if (startsWithStepNumber(folded) || startsStepWithoutHeading(line)
        || (result.ingredients.length > 0 && looksLikeStep(line))) {
        section = 'steps';
        add(line, 'steps', result, true, state);
      } else if (looksLikeIngredient(line)) {
        section = 'ingredients';
        add(line, 'ingredients', result, true, state);
      } else if (isEmail && words(line).length >= 4) {
        add(line, 'notes', result, paragraphBreak, state);
      }
    } else if (section === 'ingredients') {
      if (startsWithStepNumber(folded) || looksLikeSentence(line) || startsStepWithoutHeading(line) || looksLikeStep(line)) {
        section = 'steps';
        add(line, 'steps', result, true, state);
      } else {
        add(line, 'ingredients', result, paragraphBreak, state);
      }
    } else {
      add(line, section, result, paragraphBreak, state);
    }
    paragraphBreak = false;
  }

  result.ingredients = result.ingredients.map(stripBullet).filter((s) => len(s) > 1);
  result.steps = result.steps.map(stripStepNumber).filter((s) => len(s) > 2).map(capitalizeFirst);
  result.notes = result.notes.map(capitalizeFirst);
  result.title = result.title ? niceTitle(withoutRecipePrefix(result.title)) : fallbackTitle;
  return result;
}

/** Catégorie devinée d'après des mots très clairs du titre (comme sur Mac). */
export function guessCategoryKey(title) {
  const f = fold(title);
  const clear = [
    ['pates', ['spaghetti', 'tagliatelle', 'lasagne', 'risotto', 'penne', 'gnocchi', 'ravioli']],
    ['soupes', ['soupe', 'potage', 'veloute', 'minestrone']],
    ['desserts', ['tiramisu', 'mousse au chocolat', 'crumble', 'panna cotta', 'clafoutis', 'fondant au',
      'brownie', 'crepe', 'gaufre', 'creme brulee', 'madeleine', 'financier', 'macaron',
      'charlotte', 'sorbet', 'cheesecake', 'pannacotta', 'riz au lait', 'ile flottante',
      'far breton', 'gateau', 'cookies', 'meringue']],
  ];
  const hit = clear.find(([, ws]) => ws.some((w) => f.includes(w)));
  return hit ? hit[0] : null;
}

/** Comme RecipeImporter.fromText sur Mac : si rien n'est reconnu, tout le texte devient des étapes à trier. */
export function recipeFromText(text) {
  const recipe = parseRecipeText(text);
  recipe.categoryKey = guessCategoryKey(recipe.title);
  if (recipe.ingredients.length === 0 && recipe.steps.length === 0) {
    recipe.steps = text.split(/\r\n|[\n\r\u2028\u2029\u0085\v\f]/).map(clean).filter((s) => len(s) > 2);
  }
  return recipe;
}
