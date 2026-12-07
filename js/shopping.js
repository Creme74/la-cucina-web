// Liste de courses : choisir des plats (quantités recalculées « pour acheter »), décocher ce qu'on a déjà.

import { useMemo, useState } from './vendor/hooks.module.js';
import { html, Icon, Sheet, Stepper, Thumb } from './ui.js';
import { scaleLine } from './scaler.js';
import { formatServings, recipeMatches, sortByTitle, newID } from './model.js';

const keyOf = (recipe, index) => `${recipe.id}#${index}`;
const allKeys = (recipe) => recipe.ingredients.map((_, i) => keyOf(recipe, i));
const shoppingLines = (recipe, servings) => recipe.ingredients.map((l) => scaleLine(l, recipe.servings, servings, 'shopping'));

export function ShoppingBuilder({ recipes, categoryName, preselected, servings, onAdd, onCancel }) {
  const [chosen, setChosen] = useState(() => (preselected ? { [preselected.id]: servings || preselected.servings } : {}));
  const [toBuy, setToBuy] = useState(() => new Set(preselected ? allKeys(preselected) : []));
  const [search, setSearch] = useState('');
  const sorted = useMemo(() => sortByTitle(recipes), [recipes]);
  const visible = sorted.filter((r) => recipeMatches(r, search, categoryName(r.categoryKey)));
  const chosenRecipes = sorted.filter((r) => chosen[r.id] !== undefined);

  const toggleRecipe = (recipe, on) => {
    const next = { ...chosen };
    const keys = new Set(toBuy);
    if (on) {
      next[recipe.id] = recipe.servings;
      allKeys(recipe).forEach((k) => keys.add(k)); // tout est coché au départ
    } else {
      delete next[recipe.id];
      allKeys(recipe).forEach((k) => keys.delete(k));
    }
    setChosen(next);
    setToBuy(keys);
  };
  const toggleKey = (k, on) => {
    const keys = new Set(toBuy);
    if (on) keys.add(k); else keys.delete(k);
    setToBuy(keys);
  };

  const add = () => {
    const items = [];
    for (const recipe of chosenRecipes) {
      const target = chosen[recipe.id];
      const group = `${recipe.title} · ${target} pers.`;
      shoppingLines(recipe, target).forEach((line, i) => {
        if (toBuy.has(keyOf(recipe, i))) items.push({ text: line, group });
      });
    }
    onAdd(items);
  };

  return html`<${Sheet} size="wide" title="Préparer la liste de courses" onClose=${onCancel}
    subtitle="Choisissez les plats et le nombre de personnes, puis décochez ce que vous avez déjà."
    footer=${html`
      <span class="grow">${toBuy.size === 0 ? 'Aucun ingrédient coché' : toBuy.size === 1 ? '1 article à acheter' : `${toBuy.size} articles à acheter`}</span>
      <button class="btn" onClick=${onCancel}>Annuler</button>
      <button class="btn primary" disabled=${toBuy.size === 0} onClick=${add}>Ajouter à la liste de courses</button>`}>
    <div class="builder" style="margin:0 -24px -20px">
      <div>
        <div class="step-head"><span class="num">1</span> Les plats</div>
        <div class="search" style="margin-bottom:10px;background:var(--field);border:1px solid var(--line)">
          <${Icon} name="search" />
          <input type="search" placeholder="Rechercher un plat…" value=${search} onInput=${(e) => setSearch(e.currentTarget.value)} />
        </div>
        ${visible.map((recipe) => {
          const on = chosen[recipe.id] !== undefined;
          return html`<div class="pick ${on ? 'on' : ''}" key=${recipe.id}>
            <label class="check">
              <input type="checkbox" checked=${on} onChange=${(e) => toggleRecipe(recipe, e.currentTarget.checked)} />
              <span><b style="font-family:var(--serif)">${recipe.title}</b><br />
                <small style="color:var(--ink-soft)">${categoryName(recipe.categoryKey)}</small></span>
            </label>
            ${on && html`<div class="serv">
              <${Stepper} value=${chosen[recipe.id]} label="de personnes"
                onChange=${(v) => setChosen({ ...chosen, [recipe.id]: v })} />
              pour ${formatServings(chosen[recipe.id])}
            </div>`}
          </div>`;
        })}
        ${visible.length === 0 && html`<p class="small-note">Aucun plat ne correspond.</p>`}
      </div>
      <div>
        <div class="step-head"><span class="num">2</span> Cochez ce qu'il faut acheter</div>
        ${chosenRecipes.length === 0 && html`<p class="small-note" style="margin-top:30px;text-align:center">
          Cochez un ou plusieurs plats${window.innerWidth > 860 ? ' à gauche' : ' ci-dessus'}.</p>`}
        ${chosenRecipes.map((recipe) => {
          const target = chosen[recipe.id];
          const lines = shoppingLines(recipe, target);
          const keys = lines.map((_, i) => keyOf(recipe, i));
          const allChecked = keys.length > 0 && keys.every((k) => toBuy.has(k));
          return html`<div class="ing-card" key=${recipe.id}>
            <div class="h"><b>${recipe.title}</b><span style="color:var(--ink-soft)">· ${formatServings(target)}</span>
              <span style="flex:1"></span>
              ${keys.length > 0 && html`<button class="btn link" onClick=${() => {
                const s = new Set(toBuy);
                keys.forEach((k) => (allChecked ? s.delete(k) : s.add(k)));
                setToBuy(s);
              }}>${allChecked ? 'Tout décocher' : 'Tout cocher'}</button>`}
            </div>
            ${lines.length === 0 && html`<p class="small-note">Cette recette n'a pas encore d'ingrédients.</p>`}
            ${lines.map((line, i) => html`<label class="check" key=${i}>
              <input type="checkbox" checked=${toBuy.has(keyOf(recipe, i))} onChange=${(e) => toggleKey(keyOf(recipe, i), e.currentTarget.checked)} />
              <span>${line}</span>
            </label>`)}
          </div>`;
        })}
      </div>
    </div>
  <//>`;
}

/** Regroupe les articles par plat, dans l'ordre où ils ont été ajoutés. */
export function groupItems(items) {
  const groups = [];
  for (const item of [...items].sort((a, b) => a.order - b.order)) {
    let g = groups.find((x) => x.name === item.group);
    if (!g) { g = { name: item.group, items: [] }; groups.push(g); }
    g.items.push(item);
  }
  return groups.map((g) => ({ ...g, title: g.name || 'Autres articles' }));
}

export function shareText(items) {
  const remaining = items.filter((i) => !i.bought);
  const list = remaining.length ? remaining : items;
  let out = '🛒 Liste de courses\n';
  for (const g of groupItems(list)) {
    out += `\n${g.title}\n` + g.items.map((i) => `☐ ${i.text}`).join('\n') + '\n';
  }
  return out;
}

export function ShoppingList({ items, onToggle, onDelete, onAddItem, onOpenBuilder, onRemoveBought, onClearAll, onPrint, onShare, onBack }) {
  const [text, setText] = useState('');
  const groups = groupItems(items);
  const remaining = items.filter((i) => !i.bought).length;
  const submit = (e) => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    onAddItem(t);
    setText('');
  };
  return html`<div class="shopping">
    <button class="back-btn static" onClick=${onBack}><${Icon} name="chevron-left" /> Recettes</button>
    <h1>Liste de courses</h1>
    <div style="color:var(--ink-soft)">${items.length === 0 ? 'La liste est vide.'
      : remaining === 0 ? 'Tout est acheté !' : remaining === 1 ? '1 article à acheter' : `${remaining} articles à acheter`}</div>
    <div class="shop-actions">
      <button class="btn primary" onClick=${onOpenBuilder}><${Icon} name="plus" /> Choisir des plats…</button>
      ${items.length > 0 && html`
        <button class="btn" onClick=${onShare}><${Icon} name="smartphone" /> Envoyer la liste</button>
        <button class="btn" onClick=${onPrint}><${Icon} name="printer" /> Imprimer</button>
        <button class="btn" disabled=${!items.some((i) => i.bought)} onClick=${onRemoveBought}><${Icon} name="circle-check" /> Retirer les articles achetés</button>
        <button class="btn danger" onClick=${onClearAll}><${Icon} name="trash-2" /> Tout effacer…</button>`}
    </div>
    <form class="add-item" onSubmit=${submit}>
      <input type="text" value=${text} placeholder="Ajouter un article (ex. 1 litre de lait)" onInput=${(e) => setText(e.currentTarget.value)} />
      <button class="btn" type="submit" disabled=${!text.trim()}><${Icon} name="plus" /> Ajouter</button>
    </form>
    ${items.length === 0 && html`<p style="color:var(--ink-soft);line-height:1.5">Choisissez un ou plusieurs plats : leurs ingrédients
      seront recalculés pour le nombre de personnes voulu.</p>`}
    ${groups.map((g) => html`<div class="shop-group" key=${g.name}>
      <h3>${g.title}</h3>
      ${g.items.map((item) => html`<div class="shop-item ${item.bought ? 'bought' : ''}" key=${item.id}
          role="checkbox" aria-checked=${item.bought} tabindex="0"
          onClick=${() => onToggle(item)} onKeyDown=${(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); onToggle(item); } }}>
        <span class="box">${item.bought && html`<${Icon} name="check" />`}</span>
        <span class="text">${item.text}</span>
        <button class="del" aria-label="Supprimer l'article" onClick=${(e) => { e.stopPropagation(); onDelete(item); }}><${Icon} name="x" /></button>
      </div>`)}
    </div>`)}
  </div>`;
}

export function newShoppingItems(texts, startOrder) {
  return texts.map((t, i) => ({ id: newID(), text: t.text, group: t.group || '', bought: false, order: startOrder + i, createdAt: Date.now() }));
}

export { Thumb };
