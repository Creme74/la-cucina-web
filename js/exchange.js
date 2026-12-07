// Fichiers « .cucina » : le format d'échange avec l'app Mac (voir docs/FORMAT-CUCINA.md).

import { blobToBase64, base64ToBlob } from './images.js';

const FORMAT_NAME = 'La Cucina di Monica';

/** Trie les clés par ordre alphabétique, comme l'app Mac (ce n'est pas obligatoire à la lecture). */
function sortedKeys(value) {
  if (Array.isArray(value)) return value.map(sortedKeys);
  if (value && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value).sort()) if (value[key] !== undefined) out[key] = sortedKeys(value[key]);
    return out;
  }
  return value;
}

/** Une recette du recueil → le contenu d'une recette du fichier. */
export async function payloadFor(recipe, category) {
  const payload = {
    title: recipe.title,
    categoryKey: recipe.categoryKey,
    categoryName: category ? category.name : 'Sans catégorie',
    categorySymbol: category ? category.symbol : undefined,
    origin: recipe.origin || '',
    servings: recipe.servings,
    prepMinutes: recipe.prepMinutes || 0,
    cookMinutes: recipe.cookMinutes || 0,
    ingredients: recipe.ingredients,
    steps: recipe.steps,
    notes: recipe.notes || '',
  };
  if (recipe.photo) {
    payload.photo = await blobToBase64(recipe.photo);
    payload.photoCropZoom = recipe.crop?.zoom ?? 1;
    payload.photoCropX = recipe.crop?.x ?? 0;
    payload.photoCropY = recipe.crop?.y ?? 0;
  }
  return payload;
}

/** Le texte d'un fichier « .cucina » : une recette, ou plusieurs. */
export async function fileText(recipes, categoryOf) {
  const payloads = [];
  for (const recipe of recipes) payloads.push(await payloadFor(recipe, categoryOf(recipe.categoryKey)));
  const file = { format: FORMAT_NAME, version: 1 };
  if (payloads.length === 1) file.recette = payloads[0];
  else file.recettes = payloads;
  return JSON.stringify(sortedKeys(file));
}

function isString(v) { return typeof v === 'string'; }
function isInt(v) { return typeof v === 'number' && Number.isFinite(v); }
function isStringArray(v) { return Array.isArray(v) && v.every(isString); }

/** Vérifie une recette comme le fait l'app Mac : les champs obligatoires doivent être là. */
function validPayload(p) {
  return p && typeof p === 'object' && isString(p.title) && isString(p.categoryKey) && isString(p.categoryName)
    && isString(p.origin) && isInt(p.servings) && isInt(p.prepMinutes) && isInt(p.cookMinutes)
    && isStringArray(p.ingredients) && isStringArray(p.steps) && isString(p.notes);
}

export class UnreadableFileError extends Error {
  constructor() { super("Ce fichier n'est pas une recette de La Cucina di Monica, ou il est abîmé."); }
}

/** Lit un fichier « .cucina » : renvoie la liste des recettes qu'il contient (photo en Blob). */
export function readFileText(text) {
  let file;
  try { file = JSON.parse(text); } catch { throw new UnreadableFileError(); }
  if (!file || file.format !== FORMAT_NAME) throw new UnreadableFileError();
  const payloads = Array.isArray(file.recettes) ? file.recettes : file.recette ? [file.recette] : [];
  if (payloads.length === 0 || !payloads.every(validPayload)) throw new UnreadableFileError();
  return payloads.map((p) => {
    let photo = null;
    if (isString(p.photo) && p.photo) {
      try { photo = base64ToBlob(p.photo); } catch { photo = null; }
    }
    return {
      title: p.title,
      categoryKey: p.categoryKey,
      categoryName: p.categoryName,
      categorySymbol: isString(p.categorySymbol) ? p.categorySymbol : null,
      origin: p.origin,
      servings: Math.max(1, Math.round(p.servings)),
      prepMinutes: Math.max(0, Math.round(p.prepMinutes)),
      cookMinutes: Math.max(0, Math.round(p.cookMinutes)),
      ingredients: p.ingredients.filter((s) => s.trim() !== ''),
      steps: p.steps.filter((s) => s.trim() !== ''),
      notes: p.notes,
      photo,
      crop: photo ? {
        zoom: typeof p.photoCropZoom === 'number' ? p.photoCropZoom : 1,
        x: typeof p.photoCropX === 'number' ? p.photoCropX : 0,
        y: typeof p.photoCropY === 'number' ? p.photoCropY : 0,
      } : { zoom: 1, x: 0, y: 0 },
    };
  });
}

/** Un nom de fichier sans caractères interdits (« Tiramisù.cucina »). */
export function fileName(title, extension) {
  const clean = (title || 'Recette').replace(/[\/\\:*?"<>|]/g, '-').replace(/\s+/g, ' ').trim().slice(0, 80);
  return `${clean || 'Recette'}.${extension}`;
}
