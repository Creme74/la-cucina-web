// Impression : une fiche A4 propre (avec ou sans la photo), et la liste de courses avec des cases à cocher.

import { render } from './vendor/preact.module.js';
import { html, blobURL } from './ui.js';
import { scaleLine } from './scaler.js';
import { formatMinutes, formatServings, NOTES_TITLE } from './model.js';
import { groupItems } from './shopping.js';

function root() {
  let el = document.getElementById('print-root');
  if (!el) {
    el = document.createElement('div');
    el.id = 'print-root';
    el.className = 'print-area';
    document.body.appendChild(el);
  }
  return el;
}

async function printNow(title) {
  const el = root();
  await Promise.all([...el.querySelectorAll('img')].map((img) => (img.complete ? null : img.decode().catch(() => {}))));
  const previous = document.title;
  document.title = title; // nom proposé quand on enregistre en PDF
  window.print();
  setTimeout(() => { document.title = previous; }, 1000);
}

export async function printRecipe(recipe, { servings, categoryName, withPhoto }) {
  const target = servings || recipe.servings;
  const ingredients = recipe.ingredients.map((l) => scaleLine(l, recipe.servings, target, 'cooking'));
  render(html`<div>
    <div class="p-cat">${categoryName}</div>
    <h1>${recipe.title}</h1>
    ${recipe.origin && html`<div class="p-origin">Recette de ${recipe.origin}</div>`}
    <div class="p-meta">
      <span>Pour ${formatServings(target)}</span>
      ${recipe.prepMinutes > 0 && html`<span>Préparation ${formatMinutes(recipe.prepMinutes)}</span>`}
      ${recipe.cookMinutes > 0 && html`<span>Cuisson ${formatMinutes(recipe.cookMinutes)}</span>`}
    </div>
    ${withPhoto && recipe.photo && html`<img class="p-photo" src=${blobURL(recipe.photo)} alt="" />`}
    ${ingredients.length > 0 && html`<h2>Ingrédients <small>pour ${formatServings(target)}</small></h2>
      <ul>${ingredients.map((l) => html`<li>${l}</li>`)}</ul>`}
    ${recipe.steps.length > 0 && html`<h2>Préparation</h2>
      <ol>${recipe.steps.map((s, i) => html`<li><span class="n">${i + 1}</span><span>${s}</span></li>`)}</ol>`}
    ${recipe.notes && html`<div class="p-notes"><b>${NOTES_TITLE}</b><p>${recipe.notes}</p></div>`}
    <div class="p-footer">La Cucina di Monica</div>
  </div>`, root());
  await printNow(recipe.title);
}

export async function printShopping(items) {
  const remaining = items.filter((i) => !i.bought);
  const list = remaining.length ? remaining : items;
  render(html`<div class="p-shop">
    <h1>Liste de courses</h1>
    ${groupItems(list).map((g) => html`<h3>${g.title}</h3>
      ${g.items.map((i) => html`<div><span></span>${i.text}</div>`)}`)}
    <div class="p-footer">La Cucina di Monica</div>
  </div>`, root());
  await printNow('Liste de courses');
}
