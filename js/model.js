// Règles communes avec l'app Mac (LaCucinaDiMonica/Model/Recipe.swift et Support/Theme.swift).

export const NOTES_TITLE = 'Le petit mot du chef';
export const SERVINGS_MIN = 1;
export const SERVINGS_MAX = 100;

/** Catégories proposées au premier lancement (mêmes clés que sur Mac : c'est ce qui évite les doublons). */
export const DEFAULT_CATEGORIES = [
  { key: 'antipasti', name: 'Antipasti & entrées', symbol: 'leaf' },
  { key: 'soupes', name: 'Soupes', symbol: 'cup.and.saucer' },
  { key: 'pates', name: 'Pâtes & risottos', symbol: 'custom:momaPastaPot' },
  { key: 'plats', name: 'Plats', symbol: 'frying.pan' },
  { key: 'accompagnements', name: 'Accompagnements', symbol: 'carrot' },
  { key: 'desserts', name: 'Desserts', symbol: 'birthday.cake' },
  { key: 'boulangerie', name: 'Pains & pâtisseries', symbol: 'custom:momaCroissant' },
  { key: 'sauces', name: 'Sauces', symbol: 'drop' },
  { key: 'boissons', name: 'Boissons', symbol: 'wineglass' },
  { key: 'labo', name: 'Labo expérimental', symbol: 'flask' },
  { key: 'autres', name: 'Autres', symbol: 'book.closed' },
];

function fold(text) {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

/** « Pâtes & risottos » = « PATE ET RISOTTO », « Desserts » = « Dessert ». */
export function categoryMatchKey(name) {
  const skipped = new Set(['et', 'and', 'de', 'du', 'des', 'la', 'le', 'les', 'l', 'd']);
  let result = '';
  for (let word of fold(name).split(/[^\p{L}\p{N}]+/u)) {
    if (!word || skipped.has(word)) continue;
    if ([...word].length > 3 && (word.endsWith('s') || word.endsWith('x'))) word = word.slice(0, -1);
    result += word;
  }
  return result;
}

/** Pour comparer deux noms sans majuscules, accents ni ponctuation. */
export function comparisonKey(text) {
  return fold(text).replace(/[^\p{L}\p{N}]/gu, '');
}

/**
 * La catégorie du recueil qui correspond à celle d'une recette importée :
 * la même clé d'abord, sinon un nom équivalent (voir docs/FORMAT-CUCINA.md).
 */
export function categoryKeyForImport(categories, key, name) {
  if (key && categories.some((c) => c.key === key)) return key;
  if (name) {
    const wanted = categoryMatchKey(name);
    if (wanted) {
      const sorted = [...categories].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
      const found = sorted.find((c) => categoryMatchKey(c.name) === wanted);
      if (found) return found.key;
    }
  }
  return null;
}

/** Découpe un texte libre en lignes propres (enlève puces et numéros tapés à la main). */
export function cleanLines(text, stripNumbers) {
  return text.split(/\r\n|\r|\n|\u2028|\u2029/)
    .map((line) => {
      let s = line.trim();
      for (const bullet of ['- ', '• ', '* ', '– ', '· ']) if (s.startsWith(bullet)) s = s.slice(bullet.length);
      if (stripNumbers) s = s.replace(/^\d{1,2}\s*[.)\-:]\s*/, '');
      return s.trim();
    })
    .filter((s) => s !== '');
}

export function formatMinutes(value) {
  if (!(value > 0)) return '—';
  const h = Math.floor(value / 60), m = value % 60;
  if (h === 0) return `${m} min`;
  if (m === 0) return `${h} h`;
  return `${h} h ${String(m).padStart(2, '0')}`;
}

export function formatServings(value) {
  return value <= 1 ? '1 personne' : `${value} personnes`;
}

export function clampServings(value) {
  const n = Math.round(Number(value) || 0);
  return Math.min(SERVINGS_MAX, Math.max(SERVINGS_MIN, n));
}

export function newID() {
  return crypto.randomUUID ? crypto.randomUUID().toUpperCase()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16).toUpperCase();
    });
}

/** Une recette vide, prête à remplir. */
export function emptyRecipe(categoryKey = 'plats') {
  const now = Date.now();
  return {
    id: newID(), title: '', categoryKey, origin: '', servings: 4, prepMinutes: 0, cookMinutes: 0,
    ingredients: [], steps: [], notes: '', photo: null, thumbnail: null,
    crop: { zoom: 1, x: 0, y: 0 }, favorite: false, createdAt: now, updatedAt: now,
  };
}

/** Recherche : titre, ingrédients, origine, notes et nom de catégorie (sans accents ni majuscules). */
export function recipeMatches(recipe, search, categoryName) {
  const q = fold(search.trim());
  if (!q) return true;
  return [recipe.title, recipe.ingredients.join('\n'), recipe.origin, recipe.notes, categoryName]
    .some((field) => fold(field || '').includes(q));
}

export function sortByTitle(recipes) {
  return [...recipes].sort((a, b) => a.title.localeCompare(b.title, 'fr', { sensitivity: 'base', numeric: true }));
}
