// La Cucina di Monica — version web (iPad, PC, téléphone).
// Chacun garde son propre recueil sur son appareil ; on s'échange les recettes avec des fichiers « .cucina »,
// compatibles avec l'app Mac.

import { render } from './vendor/preact.module.js';
import { useEffect, useMemo, useState, useRef, useCallback } from './vendor/hooks.module.js';
import {
  html, Icon, CategoryIcon, Thumb, Sheet, Confirm, Stepper, useToast, blobURL, shareOrDownload, isStandalone, isAppleTouch,
} from './ui.js';
import * as db from './db.js';
import {
  DEFAULT_CATEGORIES, NOTES_TITLE, emptyRecipe, formatMinutes, formatServings, recipeMatches, sortByTitle,
  categoryKeyForImport, comparisonKey, newID, clampServings,
} from './model.js';
import { scaleLine } from './scaler.js';
import { fileText, readFileText, fileName, UnreadableFileError } from './exchange.js';
import { squareThumbnail, canDisplay } from './images.js';
import { useReorder, moved } from './reorder.js';
import { recipeFromText } from './textparser.js';
import { RecipeEditor, CategoryEditor } from './editor.js';
import { ShoppingBuilder, ShoppingList, newShoppingItems, shareText } from './shopping.js';
import { printRecipe, printShopping } from './print.js';

const VERSION = '1.1.1';

// ---------- Barre latérale ----------

function Sidebar({ section, onSection, categories, counts, favoritesCount, shoppingCount, onEditCategory, onNewCategory,
  onReorderCategories, onImport, onPasteText, onShareSeveral, onSettings }) {
  const reorder = useReorder(categories.length, (from, to) => onReorderCategories(moved(categories, from, to)));
  const row = (id, label, icon, count, extra = '') => html`
    <button class="side-row ${section === id ? 'selected' : ''} ${extra}" onClick=${() => onSection(id)}>
      ${icon}<span class="name">${label}</span>${count > 0 && html`<span class="count">${count}</span>`}
    </button>`;
  return html`<nav class="sidebar on-navy" aria-label="Rubriques">
    <div class="app-header"><div class="l1">La Cucina</div><div class="l2">di Monica</div></div>
    <div class="side-section">
      ${row('all', 'Toutes les recettes', html`<${Icon} name="book-open" />`, counts.all)}
      ${row('favorites', 'Favoris', html`<${Icon} name="heart" />`, favoritesCount)}
      ${row('shopping', 'Liste de courses', html`<${Icon} name="shopping-cart" />`, shoppingCount)}
    </div>
    <div class="side-title">Catégories</div>
    <div class="side-section" style="display:grid;gap:2px">
      ${categories.map((c, index) => html`
        <div key=${c.key} ref=${reorder.rowRef(index)} style=${reorder.styleFor(index)}
          class="side-row ${section === 'cat:' + c.key ? 'selected' : ''} ${reorder.draggingIndex === index ? 'dragging' : ''}"
          role="button" tabindex="0" onClick=${() => onSection('cat:' + c.key)}
          onKeyDown=${(e) => { if (e.key === 'Enter') onSection('cat:' + c.key); }}>
          <${CategoryIcon} symbol=${c.symbol} />
          <span class="name">${c.name}</span>
          ${counts[c.key] > 0 && html`<span class="count">${counts[c.key]}</span>`}
          <span class="grip" title="Glisser pour changer l'ordre" ...${reorder.handleProps(index)}
            onClick=${(e) => e.stopPropagation()}><${Icon} name="grip-vertical" /></span>
          <button class="edit" aria-label=${`Modifier la catégorie ${c.name}`}
            onClick=${(e) => { e.stopPropagation(); onEditCategory(c); }}><${Icon} name="pencil" /></button>
        </div>`)}
      <button class="side-row muted" onClick=${onNewCategory}><${Icon} name="plus" /><span class="name">Nouvelle catégorie…</span></button>
    </div>
    <div class="side-title">Échanger</div>
    <div class="side-footer">
      <button class="side-row" onClick=${onPasteText}><${Icon} name="clipboard-paste" /><span class="name">Coller une recette…</span></button>
      <button class="side-row" onClick=${onImport}><${Icon} name="download" /><span class="name">Importer des recettes…</span></button>
      <button class="side-row" onClick=${onShareSeveral}><${Icon} name="share" /><span class="name">Partager des recettes…</span></button>
      <button class="side-row" onClick=${onSettings}><${Icon} name="settings" /><span class="name">Sauvegarde et réglages</span></button>
    </div>
  </nav>`;
}

// ---------- Liste des recettes ----------

function RecipeList({ title, recipes, selectedID, onSelect, search, onSearch, onNew, onMenu, categoryName }) {
  return html`<section class="list-pane on-navy" aria-label="Recettes">
    <div class="list-head">
      <h2>
        <button class="icon-btn menu-btn" aria-label="Rubriques" onClick=${onMenu}><${Icon} name="menu" /></button>
        <span style="flex:1">${title}</span>
      </h2>
      <div class="search">
        <${Icon} name="search" />
        <input type="search" placeholder="Recette, ingrédient…" value=${search} aria-label="Rechercher"
          onInput=${(e) => onSearch(e.currentTarget.value)} />
      </div>
      <button class="new-button" onClick=${onNew}><${Icon} name="plus" /> Nouvelle recette</button>
    </div>
    <div class="recipe-rows">
      ${recipes.map((r) => html`<button key=${r.id} class="recipe-row ${r.id === selectedID ? 'selected' : ''}" onClick=${() => onSelect(r.id)}>
        <${Thumb} recipe=${r} />
        <span style="min-width:0">
          <div class="t">${r.title}</div>
          <div class="s">${categoryName(r.categoryKey)}${r.prepMinutes + r.cookMinutes > 0 && html` · <${Icon} name="clock" /> ${formatMinutes(r.prepMinutes + r.cookMinutes)}`}
            ${r.favorite && html` · <${Icon} name="heart" />`}</div>
        </span>
      </button>`)}
      ${recipes.length === 0 && html`<div class="empty-list">${search ? 'Aucune recette ne correspond.' : 'Les recettes de cette rubrique apparaîtront ici.'}</div>`}
    </div>
  </section>`;
}

// ---------- Fiche recette ----------

function RecipeDetail({ recipe, category, servings, onServings, scale, onScale, onEdit, onDelete, onFavorite, onShopping,
  onShare, onCopy, onPrint, onBack }) {
  const [checked, setChecked] = useState(() => new Set());
  useEffect(() => setChecked(new Set()), [recipe.id]);
  const target = servings ?? recipe.servings;
  const lines = recipe.ingredients.map((l) => scaleLine(l, recipe.servings, target, 'cooking'));
  const toggle = (i) => {
    const s = new Set(checked);
    if (s.has(i)) s.delete(i); else s.add(i);
    setChecked(s);
  };
  const [shareOpen, setShareOpen] = useState(false);

  return html`<article class="detail" style=${`--scale:${scale}`}>
    <div class="hero">
      <button class="back-btn" onClick=${onBack}><${Icon} name="chevron-left" /> Recettes</button>
      ${recipe.photo ? html`<img class="photo" src=${blobURL(recipe.photo)} alt="" />`
        : html`<div class="logo"><img src="img/moma.png" alt="" /></div>`}
    </div>
    <div class="detail-body">
      <div class="detail-top">
        <span class="chip"><${CategoryIcon} symbol=${category?.symbol || 'tray'} /> ${category?.name || 'Sans catégorie'}</span>
        <div class="actions">
          <button class="icon-btn ${recipe.favorite ? 'on' : ''}" title=${recipe.favorite ? 'Retirer des favoris' : 'Ajouter aux favoris'}
            aria-pressed=${recipe.favorite} onClick=${onFavorite}><${Icon} name="heart" /></button>
          <button class="icon-btn" title="Modifier la recette" onClick=${onEdit}><${Icon} name="pencil" /></button>
          <button class="icon-btn" title="Ajouter les ingrédients à la liste de courses" onClick=${() => onShopping(target)}><${Icon} name="shopping-cart" /></button>
          <button class="icon-btn" title="Partager la recette" onClick=${() => setShareOpen(true)}><${Icon} name="share" /></button>
          <button class="icon-btn" title="Imprimer la recette" onClick=${() => onPrint(target)}><${Icon} name="printer" /></button>
          <button class="icon-btn" title="Taille du texte" onClick=${() => onScale(scale >= 1.4 ? 1 : Math.round((scale + 0.2) * 10) / 10)}><${Icon} name="type" /></button>
          <button class="icon-btn" title="Effacer la recette" onClick=${onDelete}><${Icon} name="trash-2" /></button>
        </div>
      </div>
      <h1>${recipe.title}</h1>
      ${recipe.origin && html`<div class="origin">Recette de ${recipe.origin}</div>`}
      <div class="meta">
        <span><${Icon} name="users" /> Pour ${formatServings(recipe.servings)}</span>
        <span><${Icon} name="clock" /> Préparation ${formatMinutes(recipe.prepMinutes)}</span>
        <span><${Icon} name="cooking-pot" /> Cuisson ${formatMinutes(recipe.cookMinutes)}</span>
      </div>
      ${recipe.ingredients.length === 0 && recipe.steps.length === 0 ? html`
        <div class="card" style="text-align:center;padding:30px">
          <p style="margin:0 0 14px">Cette recette est encore vide.</p>
          <button class="btn primary" onClick=${onEdit}><${Icon} name="pencil" /> Écrire la recette</button>
        </div>` : html`
        <div class="columns">
          <section class="card">
            <h2 class="section-title">Ingrédients</h2>
            <div class="serv-row">
              <span class="who">${formatServings(target)}</span>
              <${Stepper} value=${target} min=${1} max=${100} label="de personnes" onChange=${(v) => onServings(v === recipe.servings ? null : v)} />
            </div>
            ${target !== recipe.servings && html`<div class="scaled-note">
              Quantités recalculées (recette prévue pour ${formatServings(recipe.servings)})
              <button class="btn link" onClick=${() => onServings(null)}>Revenir à ${recipe.servings}</button></div>`}
            <ul class="ingredients">
              ${lines.map((line, i) => html`<li key=${i} class=${checked.has(i) ? 'done' : ''} onClick=${() => toggle(i)}>
                <span class="box">${checked.has(i) && html`<${Icon} name="check" />`}</span><span>${line}</span></li>`)}
            </ul>
            ${lines.length > 0 && html`<div class="hint">Touchez un ingrédient pour le cocher pendant que vous cuisinez.</div>`}
          </section>
          <section>
            <h2 class="section-title">Préparation</h2>
            <ol class="steps">
              ${recipe.steps.map((s, i) => html`<li key=${i}><span class="num">${i + 1}</span><span>${s}</span></li>`)}
            </ol>
          </section>
        </div>`}
      ${recipe.notes && html`<section class="card notes"><h2 class="section-title" style="font-size:1.2em">${NOTES_TITLE}</h2><p>${recipe.notes}</p></section>`}
    </div>
    ${shareOpen && html`<${Sheet} title="Partager la recette" size="small" onClose=${() => setShareOpen(false)} closeOnBackdrop=${true}
      footer=${html`<button class="btn" onClick=${() => setShareOpen(false)}>Fermer</button>`}>
      <div style="display:grid;gap:10px">
        <button class="btn" style="justify-content:flex-start" onClick=${() => { setShareOpen(false); onShare(); }}>
          <${Icon} name="share" /> Envoyer la recette (fichier « .cucina »)</button>
        <p class="small-note" style="margin-top:-4px">La personne qui le reçoit l'ouvre avec La Cucina di Monica (Mac, iPad ou PC) : la recette arrive avec sa photo.</p>
        <button class="btn" style="justify-content:flex-start" onClick=${() => { setShareOpen(false); onCopy(target); }}>
          <${Icon} name="list-checks" /> Copier le texte de la recette</button>
        <p class="small-note" style="margin-top:-4px">Pour la coller dans un message ou un e-mail.</p>
      </div>
    <//>`}
  </article>`;
}

function Welcome({ onNew, onImport, onPasteText, hasRecipes, onBack }) {
  return html`<div class="placeholder">
    <div>
      <button class="back-btn static" onClick=${onBack}><${Icon} name="chevron-left" /> Recettes</button>
      <${Icon} name="book-open" class="icon huge" />
      <div class="big">${hasRecipes ? 'Choisissez une recette' : 'Bienvenue dans La Cucina di Monica'}</div>
      ${hasRecipes ? html`<p>Sélectionnez une recette dans la liste pour l'afficher.</p>` : html`
        <p>Le recueil est encore vide. Écrivez votre première recette, collez le texte d'une recette trouvée sur internet,
          ou importez celles qu'on vous a envoyées (fichiers « .cucina » de l'app Mac ou d'un autre appareil).</p>
        <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:18px">
          <button class="btn primary" onClick=${onNew}><${Icon} name="plus" /> Nouvelle recette</button>
          <button class="btn" onClick=${onPasteText}><${Icon} name="clipboard-paste" /> Coller une recette…</button>
          <button class="btn" onClick=${onImport}><${Icon} name="download" /> Importer des recettes…</button>
        </div>`}
    </div>
  </div>`;
}

// ---------- Import ----------

function ImportSheet({ incoming, recipes, categories, onAdd, onCancel }) {
  const existing = useMemo(() => new Set(recipes.map((r) => comparisonKey(r.title))), [recipes]);
  const [chosen, setChosen] = useState(() => new Set(incoming.map((r, i) => (existing.has(comparisonKey(r.title)) ? null : i)).filter((i) => i !== null)));
  const toggle = (i, on) => { const s = new Set(chosen); if (on) s.add(i); else s.delete(i); setChosen(s); };
  const allOn = chosen.size === incoming.length;
  return html`<${Sheet} title=${incoming.length === 1 ? 'Recette reçue' : 'Recettes reçues'} onClose=${onCancel}
    subtitle=${incoming.length === 1 ? 'Vérifiez puis ajoutez-la à votre recueil.'
      : `${incoming.length} recettes de La Cucina di Monica. Décochez celles que vous ne voulez pas, puis ajoutez-les à votre recueil.`}
    footer=${html`
      ${incoming.length > 1 && html`<button class="btn link" style="margin-right:auto"
        onClick=${() => setChosen(allOn ? new Set() : new Set(incoming.map((_, i) => i)))}>${allOn ? 'Tout décocher' : 'Tout cocher'}</button>`}
      <button class="btn" onClick=${onCancel}>Annuler</button>
      <button class="btn primary" disabled=${chosen.size === 0}
        onClick=${() => onAdd(incoming.filter((_, i) => chosen.has(i)))}>${chosen.size <= 1 ? 'Ajouter au recueil' : `Ajouter ${chosen.size} recettes`}</button>`}>
    <div class="choice-list">
      ${incoming.map((r, i) => {
        const known = categoryKeyForImport(categories, r.categoryKey, r.categoryName);
        return html`<label class="choice" key=${i}>
          <input type="checkbox" checked=${chosen.has(i)} onChange=${(e) => toggle(i, e.currentTarget.checked)} />
          <${Thumb} recipe=${r} />
          <span style="min-width:0">
            <div class="t">${r.title}${existing.has(comparisonKey(r.title)) && html`<span class="tag">déjà dans votre recueil</span>`}</div>
            <div class="s">${known ? categories.find((c) => c.key === known).name : r.categoryName}
              ${!known && html`<span class="tag teal">nouvelle catégorie</span>`} · ${formatServings(r.servings)}</div>
          </span>
        </label>`;
      })}
    </div>
  <//>`;
}

function ShareSeveralSheet({ recipes, categories, categoryName, onShare, onCancel }) {
  const [chosen, setChosen] = useState(() => new Set());
  const sorted = sortByTitle(recipes);
  const toggle = (id, on) => { const s = new Set(chosen); if (on) s.add(id); else s.delete(id); setChosen(s); };
  const allOn = chosen.size === recipes.length && recipes.length > 0;
  return html`<${Sheet} title="Partager plusieurs recettes" onClose=${onCancel}
    subtitle="Cochez les recettes à envoyer : elles seront réunies dans un seul fichier « .cucina ». La personne qui le reçoit n'a qu'à l'importer pour les ajouter à son recueil."
    footer=${html`
      <button class="btn link" style="margin-right:auto" onClick=${() => setChosen(allOn ? new Set() : new Set(recipes.map((r) => r.id)))}>${allOn ? 'Tout décocher' : 'Tout cocher'}</button>
      <button class="btn" onClick=${onCancel}>Annuler</button>
      <button class="btn primary" disabled=${chosen.size === 0} onClick=${() => onShare(sorted.filter((r) => chosen.has(r.id)))}>
        ${chosen.size <= 1 ? 'Partager' : `Partager ${chosen.size} recettes`}</button>`}>
    ${categories.map((c) => {
      const inCat = sorted.filter((r) => r.categoryKey === c.key);
      if (!inCat.length) return null;
      const catOn = inCat.every((r) => chosen.has(r.id));
      return html`<div key=${c.key} style="margin-bottom:14px">
        <div style="display:flex;align-items:center;gap:8px;margin:6px 2px">
          <${CategoryIcon} symbol=${c.symbol} /><b style="flex:1">${c.name}</b>
          <button class="btn link" onClick=${() => { const s = new Set(chosen); inCat.forEach((r) => (catOn ? s.delete(r.id) : s.add(r.id))); setChosen(s); }}>
            ${catOn ? 'Tout décocher' : 'Tout cocher'}</button>
        </div>
        <div class="choice-list">${inCat.map((r) => html`<label class="choice" key=${r.id}>
          <input type="checkbox" checked=${chosen.has(r.id)} onChange=${(e) => toggle(r.id, e.currentTarget.checked)} />
          <${Thumb} recipe=${r} /><span class="t">${r.title}</span></label>`)}</div>
      </div>`;
    })}
    ${sorted.filter((r) => !categories.some((c) => c.key === r.categoryKey)).map((r) => html`<label class="choice" key=${r.id}>
      <input type="checkbox" checked=${chosen.has(r.id)} onChange=${(e) => toggle(r.id, e.currentTarget.checked)} />
      <${Thumb} recipe=${r} /><span class="t">${r.title}</span></label>`)}
    ${recipes.length === 0 && html`<p>Le recueil est encore vide.</p>`}
  <//>`;
}

// ---------- Coller le texte d'une recette ----------

function PasteTextSheet({ onRead, onCancel }) {
  const [text, setText] = useState('');
  const apple = isAppleTouch();
  return html`<${Sheet} title="Coller le texte d'une recette" onClose=${onCancel}
    subtitle="Copiez toute la recette (titre, ingrédients, préparation) depuis une page web, un e-mail ou un document, et collez-la ci-dessous. L'app range le texte toute seule ; vous pourrez tout corriger ensuite."
    footer=${html`<button class="btn" onClick=${onCancel}>Annuler</button>
      <button class="btn primary" disabled=${text.trim().length < 10} onClick=${() => onRead(text)}>Ranger la recette</button>`}>
    <textarea style="min-height:260px" value=${text} placeholder="Collez ici le texte de la recette…" aria-label="Texte de la recette"
      onInput=${(e) => setText(e.currentTarget.value)}></textarea>
    <p class="small-note">${apple
      ? html`<b>Astuce :</b> pour une recette sur papier ou dans un livre, prenez-la en photo, ouvrez la photo et touchez
          longuement le texte : choisissez « Tout sélectionner » puis « Copier », et collez-le ici. La photo de la recette
          s'ajoute ensuite dans la fiche.`
      : html`<b>Astuce :</b> sur une page web, sélectionnez la recette à la souris (du titre jusqu'à la fin de la préparation),
          copiez-la (Ctrl+C) puis collez-la ici (Ctrl+V). La photo de la recette s'ajoute ensuite dans la fiche.`}</p>
  <//>`;
}

// ---------- Réglages, sauvegarde, installation ----------

function SettingsSheet({ recipeCount, lastBackup, persisted, onBackup, onImport, onClose }) {
  const standalone = isStandalone();
  const apple = isAppleTouch();
  const ua = navigator.userAgent;
  const browser = /Firefox\//.test(ua) ? 'firefox'
    : /Safari\//.test(ua) && !/Chrome\/|Chromium\/|Edg\//.test(ua) ? 'safari' : 'chromium';
  return html`<${Sheet} title="Sauvegarde et réglages" onClose=${onClose} closeOnBackdrop=${true}
    footer=${html`<button class="btn primary" onClick=${onClose}>Fermer</button>`}>
    <div class="form-section">Sauvegarder le recueil</div>
    <div class="group" style="padding:14px 16px">
      <p style="margin:0 0 10px;line-height:1.5">${recipeCount === 0 ? 'Les recettes sont rangées' : recipeCount === 1 ? 'Votre recette est rangée' : `Vos ${recipeCount} recettes sont rangées`} sur cet appareil seulement.
        Faites de temps en temps une sauvegarde : un fichier « .cucina » avec tout le recueil, photos comprises,
        à garder dans vos fichiers (iCloud Drive, clé USB…). Pour la remettre, utilisez « Importer des recettes… ».</p>
      <div style="display:flex;gap:10px;flex-wrap:wrap">
        <button class="btn primary" disabled=${recipeCount === 0} onClick=${onBackup}><${Icon} name="save" /> Sauvegarder tout le recueil</button>
        <button class="btn" onClick=${onImport}><${Icon} name="folder-open" /> Remettre une sauvegarde…</button>
      </div>
      <p class="small-note">${lastBackup ? `Dernière sauvegarde : ${new Date(lastBackup).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}.` : 'Aucune sauvegarde pour l\'instant.'}
        ${persisted ? '' : ' Le navigateur pourrait effacer le recueil s\'il manque de place : la sauvegarde est importante.'}</p>
    </div>

    <div class="form-section">Utiliser comme une app</div>
    <div class="group" style="padding:14px 16px">
      ${standalone ? html`<p style="margin:0">✓ La Cucina di Monica est installée sur cet appareil.</p>`
        : apple ? html`<p style="margin:0 0 6px;line-height:1.5"><b>Sur iPad ou iPhone</b>, ajoutez-la à l'écran d'accueil :
            elle s'ouvrira en plein écran avec son icône, même sans internet, et vos recettes y seront mieux protégées.</p>
            <ol class="help-list"><li>Ouvrez cette page dans <b>Safari</b>.</li>
              <li>Touchez le bouton <b>Partager</b> (le carré avec une flèche vers le haut).</li>
              <li>Choisissez <b>« Sur l'écran d'accueil »</b>, puis <b>Ajouter</b>.</li></ol>
            <p class="small-note">Attention : l'app de l'écran d'accueil et Safari ont chacun leur propre recueil. Ajoutez vos recettes dans l'app.</p>`
        : browser === 'firefox' ? html`<p style="margin:0 0 6px;line-height:1.5"><b>Firefox</b> ne sait pas (encore) installer
            une app web sur ordinateur : elle reste dans un onglet. Ajoutez-la à vos favoris pour la retrouver.
            Pour l'avoir dans sa propre fenêtre, ouvrez-la plutôt dans <b>Chrome</b> ou <b>Edge</b>, ou <b>Safari</b> sur Mac.</p>
            <p class="small-note">Chaque navigateur garde son propre recueil : choisissez-en un pour vos recettes.</p>`
        : browser === 'safari' ? html`<p style="margin:0 0 6px;line-height:1.5"><b>Sur Mac avec Safari</b> : menu <b>Fichier ▸ Ajouter au Dock…</b>
            Elle s'ouvrira dans sa propre fenêtre, avec son icône dans le Dock, même sans internet.</p>
            <p class="small-note">L'app du Dock et Safari ont chacun leur propre recueil. Ajoutez vos recettes dans l'app.</p>`
        : html`<p style="margin:0 0 6px;line-height:1.5"><b>Sur ordinateur avec Chrome ou Edge</b> : cliquez sur l'icône d'installation
            à droite de la barre d'adresse (un petit écran avec une flèche), ou menu ⋮ ▸ <b>Installer La Cucina di Monica</b>.
            Elle s'ouvrira dans sa propre fenêtre, même sans internet.</p>`}
    </div>

    <div class="form-section">À propos</div>
    <div class="group" style="padding:14px 16px;line-height:1.5">
      La Cucina di Monica, version web ${VERSION}. For mom with love.<br />
      <span class="small-note" style="margin:0">Les recettes s'échangent avec l'app Mac grâce aux fichiers « .cucina ».</span>
    </div>
  <//>`;
}

function PrintSheet({ recipe, withPhoto, onChange, onPrint, onCancel }) {
  return html`<${Sheet} title="Imprimer la recette" size="small" onClose=${onCancel} closeOnBackdrop=${true}
    footer=${html`<button class="btn" onClick=${onCancel}>Annuler</button>
      <button class="btn primary" onClick=${onPrint}><${Icon} name="printer" /> Imprimer…</button>`}>
    <label class="check" style="padding:10px 0;font-size:17px">
      <input type="checkbox" checked=${withPhoto} onChange=${(e) => onChange(e.currentTarget.checked)} />
      <span>Imprimer la photo de la recette</span>
    </label>
    <p class="small-note">Le choix est retenu pour les prochaines fois. Dans la fenêtre suivante, on peut aussi choisir
      « Enregistrer au format PDF ».</p>
  <//>`;
}

// ---------- L'app ----------

function App() {
  const [loaded, setLoaded] = useState(false);
  const [recipes, setRecipes] = useState([]);
  const [categories, setCategories] = useState([]);
  const [shopping, setShopping] = useState([]);
  const [section, setSection] = useState('all');
  const [selectedID, setSelectedID] = useState(null);
  const [search, setSearch] = useState('');
  const [servings, setServings] = useState(null);
  const [scale, setScale] = useState(1);
  const [printPhoto, setPrintPhoto] = useState(true);
  const [lastBackup, setLastBackup] = useState(null);
  const [persisted, setPersisted] = useState(false);
  const [showMain, setShowMain] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [modal, setModal] = useState(null);
  const [dragOver, setDragOver] = useState(false);
  const [toastView, toast] = useToast();
  const fileInput = useRef(null);
  const categoryResolver = useRef(null);

  // Chargement du recueil
  useEffect(() => {
    (async () => {
      let cats = await db.getAll('categories');
      if (cats.length === 0 && !(await db.getSetting('seeded', false))) {
        cats = DEFAULT_CATEGORIES.map((c, i) => ({ ...c, order: i }));
        await db.putMany('categories', cats);
        await db.setSetting('seeded', true);
      }
      setCategories(cats.sort((a, b) => a.order - b.order));
      setRecipes(await db.getAll('recipes'));
      setShopping(await db.getAll('shopping'));
      setScale(await db.getSetting('readingScale', 1));
      setPrintPhoto(await db.getSetting('printPhoto', true));
      setLastBackup(await db.getSetting('lastBackup', null));
      setPersisted(await db.askPersistentStorage());
      setLoaded(true);
    })().catch((e) => {
      console.error(e);
      toast("Le recueil n'a pas pu être ouvert. Ce navigateur bloque peut-être l'enregistrement (navigation privée ?).", 10000);
      setLoaded(true);
    });
  }, []);

  const categoryOf = useCallback((key) => categories.find((c) => c.key === key), [categories]);
  const categoryName = useCallback((key) => categoryOf(key)?.name || 'Sans catégorie', [categoryOf]);

  const counts = useMemo(() => {
    const c = { all: recipes.length };
    for (const r of recipes) c[r.categoryKey] = (c[r.categoryKey] || 0) + 1;
    return c;
  }, [recipes]);

  const visible = useMemo(() => {
    let list = recipes;
    if (section === 'favorites') list = list.filter((r) => r.favorite);
    else if (section.startsWith('cat:')) list = list.filter((r) => r.categoryKey === section.slice(4));
    return sortByTitle(list.filter((r) => recipeMatches(r, search, categoryName(r.categoryKey))));
  }, [recipes, section, search, categoryName]);

  const selected = recipes.find((r) => r.id === selectedID) || null;
  const listTitle = section === 'all' ? 'Toutes les recettes' : section === 'favorites' ? 'Favoris'
    : section.startsWith('cat:') ? categoryName(section.slice(4)) : 'Recettes';

  // ----- Recettes -----

  const saveRecipe = async (recipe, { photoChanged, cropChanged }) => {
    let thumbnail = recipe.thumbnail || null;
    if (!recipe.photo) thumbnail = null;
    else if (photoChanged || cropChanged || !thumbnail) {
      try { thumbnail = await squareThumbnail(recipe.photo, recipe.crop); } catch { thumbnail = null; }
    }
    const saved = { ...recipe, thumbnail };
    await db.put('recipes', saved);
    setRecipes((list) => [...list.filter((r) => r.id !== saved.id), saved]);
    setSelectedID(saved.id);
    setServings(null);
    setShowMain(true);
    setModal(null);
  };

  const updateRecipe = async (recipe, patch) => {
    const saved = { ...recipe, ...patch };
    await db.put('recipes', saved);
    setRecipes((list) => list.map((r) => (r.id === saved.id ? saved : r)));
  };

  const deleteRecipe = async (recipe) => {
    await db.remove('recipes', recipe.id);
    setRecipes((list) => list.filter((r) => r.id !== recipe.id));
    if (selectedID === recipe.id) { setSelectedID(null); setShowMain(false); }
    setModal(null);
  };

  const newRecipe = () => {
    const key = section.startsWith('cat:') ? section.slice(4) : (categories.find((c) => c.key === 'plats') || categories[0])?.key || 'plats';
    setModal({ type: 'editor', recipe: { ...emptyRecipe(key), favorite: section === 'favorites' }, isNew: true });
    setMenuOpen(false);
  };

  // ----- Catégories -----

  const saveCategory = async (existing, { name, symbol }) => {
    if (existing) {
      const updated = { ...existing, name, symbol };
      await db.put('categories', updated);
      setCategories((list) => list.map((c) => (c.key === updated.key ? updated : c)));
      return updated.key;
    }
    const created = { key: newID(), name, symbol, order: categories.length };
    await db.put('categories', created);
    setCategories((list) => [...list, created]);
    return created.key;
  };

  const reorderCategories = async (list) => {
    const ordered = list.map((c, i) => ({ ...c, order: i }));
    setCategories(ordered);
    await db.putMany('categories', ordered);
  };

  const deleteCategory = async (category) => {
    const fallback = categories.find((c) => c.key === 'autres' && c.key !== category.key) || categories.find((c) => c.key !== category.key);
    if (!fallback) return;
    const movedRecipes = recipes.filter((r) => r.categoryKey === category.key).map((r) => ({ ...r, categoryKey: fallback.key }));
    await db.putMany('recipes', movedRecipes);
    await db.remove('categories', category.key);
    const rest = categories.filter((c) => c.key !== category.key).map((c, i) => ({ ...c, order: i }));
    await db.putMany('categories', rest);
    setCategories(rest);
    setRecipes((list) => list.map((r) => movedRecipes.find((m) => m.id === r.id) || r));
    if (section === 'cat:' + category.key) setSection('all');
    setModal(null);
  };

  /** Ouvre l'éditeur de catégorie par-dessus l'éditeur de recette et renvoie la clé créée. */
  const askNewCategory = () => new Promise((resolve) => {
    categoryResolver.current = resolve;
    setModal((m) => ({ ...m, sub: 'newCategory' }));
  });

  // ----- Import / partage -----

  const openFiles = async (files) => {
    const incoming = [];
    let failed = 0;
    for (const file of files) {
      try {
        incoming.push(...readFileText(await file.text()));
      } catch (e) {
        failed++;
        if (!(e instanceof UnreadableFileError)) console.error(e);
      }
    }
    // Photos qu'on ne sait pas afficher ici (HEIC sur PC…) : la recette arrive sans.
    for (const r of incoming) if (r.photo && !(await canDisplay(r.photo))) { r.photo = null; r.crop = { zoom: 1, x: 0, y: 0 }; }
    if (incoming.length === 0) {
      toast(failed ? "Ce fichier n'est pas une recette de La Cucina di Monica, ou il est abîmé." : 'Aucune recette trouvée.', 6000);
      return;
    }
    if (failed) toast(`${failed} fichier(s) n'ont pas pu être lus.`, 6000);
    setModal({ type: 'import', incoming });
    setMenuOpen(false);
  };

  const addImported = async (list) => {
    let cats = [...categories];
    const added = [];
    for (const r of list) {
      let key = categoryKeyForImport(cats, r.categoryKey, r.categoryName);
      if (!key) {
        // Copie exacte de la catégorie de l'expéditeur : même clé, même nom, même logo.
        const created = { key: r.categoryKey || newID(), name: r.categoryName || 'Autres', symbol: r.categorySymbol || 'fork.knife', order: cats.length };
        cats.push(created);
        await db.put('categories', created);
        key = created.key;
      }
      const now = Date.now();
      const recipe = {
        ...emptyRecipe(key), title: r.title, origin: r.origin, servings: clampServings(r.servings),
        prepMinutes: r.prepMinutes, cookMinutes: r.cookMinutes, ingredients: r.ingredients, steps: r.steps,
        notes: r.notes, photo: r.photo, crop: r.crop, createdAt: now, updatedAt: now,
      };
      if (recipe.photo) {
        try { recipe.thumbnail = await squareThumbnail(recipe.photo, recipe.crop); } catch { /* pas de vignette */ }
      }
      added.push(recipe);
    }
    await db.putMany('recipes', added);
    setCategories(cats);
    setRecipes((rs) => [...rs, ...added]);
    setModal(null);
    if (added.length === 1) { setSelectedID(added[0].id); setServings(null); setShowMain(true); }
    toast(added.length === 1 ? `« ${added[0].title} » a été ajoutée au recueil.` : `${added.length} recettes ont été ajoutées au recueil.`);
  };

  const shareRecipes = async (list, name, title) => {
    const text = await fileText(list, categoryOf);
    const blob = new Blob([text], { type: 'application/octet-stream' });
    const result = await shareOrDownload(blob, name, title);
    if (result === 'downloaded') toast(`Le fichier « ${name} » a été enregistré dans vos téléchargements.`, 6000);
    return result;
  };

  const backup = async () => {
    const date = new Date().toISOString().slice(0, 10);
    const result = await shareRecipes(sortByTitle(recipes), `Recueil La Cucina di Monica ${date}.cucina`, 'Sauvegarde du recueil');
    if (result !== 'cancelled') {
      const now = Date.now();
      setLastBackup(now);
      await db.setSetting('lastBackup', now);
    }
  };

  const copyText = async (recipe, target) => {
    const ings = recipe.ingredients.map((l) => scaleLine(l, recipe.servings, target, 'cooking'));
    let text = `${recipe.title}\n`;
    if (recipe.origin) text += `Recette de ${recipe.origin}\n`;
    text += `Pour ${formatServings(target)}`;
    if (recipe.prepMinutes) text += ` · Préparation ${formatMinutes(recipe.prepMinutes)}`;
    if (recipe.cookMinutes) text += ` · Cuisson ${formatMinutes(recipe.cookMinutes)}`;
    if (ings.length) text += `\n\nIngrédients\n${ings.map((l) => `• ${l}`).join('\n')}`;
    if (recipe.steps.length) text += `\n\nPréparation\n${recipe.steps.map((s, i) => `${i + 1}. ${s}`).join('\n')}`;
    if (recipe.notes) text += `\n\n${NOTES_TITLE}\n${recipe.notes}`;
    try {
      await navigator.clipboard.writeText(text + '\n');
      toast('Le texte de la recette est copié : collez-le dans un message.');
    } catch {
      toast("Le texte n'a pas pu être copié.");
    }
  };

  const readPastedText = (text) => {
    const parsed = recipeFromText(text);
    const fallback = section.startsWith('cat:') ? section.slice(4) : (categories.find((c) => c.key === 'plats') || categories[0])?.key || 'plats';
    const key = categoryKeyForImport(categories, parsed.categoryKey, parsed.categoryName) || fallback;
    const recipe = {
      ...emptyRecipe(key), title: parsed.title, origin: parsed.origin, servings: clampServings(parsed.servings ?? 4),
      prepMinutes: parsed.prepMinutes ?? 0, cookMinutes: parsed.cookMinutes ?? 0,
      ingredients: parsed.ingredients, steps: parsed.steps, notes: parsed.notes.join('\n'),
    };
    setModal({ type: 'editor', recipe, isNew: true,
      notice: 'Recette lue dans le texte collé. Relisez bien le titre, les ingrédients et les étapes : la mise en page a pu mélanger quelques lignes.' });
  };

  // ----- Liste de courses -----

  const addShopping = async (items) => {
    const start = shopping.reduce((m, i) => Math.max(m, i.order), 0) + 1;
    const created = newShoppingItems(items, start);
    await db.putMany('shopping', created);
    setShopping((list) => [...list, ...created]);
    setModal(null);
    setSection('shopping');
    setShowMain(true);
    toast(created.length === 1 ? '1 article ajouté à la liste de courses.' : `${created.length} articles ajoutés à la liste de courses.`);
  };
  const toggleBought = async (item) => {
    const updated = { ...item, bought: !item.bought };
    setShopping((list) => list.map((i) => (i.id === item.id ? updated : i)));
    await db.put('shopping', updated);
  };
  const deleteShopping = async (item) => {
    setShopping((list) => list.filter((i) => i.id !== item.id));
    await db.remove('shopping', item.id);
  };
  const removeBought = async () => {
    const bought = shopping.filter((i) => i.bought);
    setShopping((list) => list.filter((i) => !i.bought));
    for (const i of bought) await db.remove('shopping', i.id);
  };
  const clearShopping = async () => {
    setShopping([]);
    await db.clear('shopping');
    setModal(null);
  };
  const sendShopping = async () => {
    const text = shareText(shopping);
    if (navigator.share) {
      try { await navigator.share({ title: 'Liste de courses', text }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    try { await navigator.clipboard.writeText(text); toast('La liste est copiée : collez-la dans un message.'); }
    catch { toast("La liste n'a pas pu être copiée."); }
  };

  // ----- Glisser des fichiers sur la fenêtre (ordinateur) -----

  useEffect(() => {
    let depth = 0;
    const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
    const enter = (e) => { if (hasFiles(e)) { depth++; setDragOver(true); e.preventDefault(); } };
    const over = (e) => { if (hasFiles(e)) e.preventDefault(); };
    const leave = (e) => { if (hasFiles(e) && --depth <= 0) { depth = 0; setDragOver(false); } };
    const drop = (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      setDragOver(false);
      const files = [...e.dataTransfer.files].filter((f) => /\.cucina$/i.test(f.name) || f.type === 'application/json' || f.type === '');
      if (files.length) openFiles(files);
      else toast('Glissez ici des fichiers « .cucina ».');
    };
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragover', over);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragover', over);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('drop', drop);
    };
  }, [categories, recipes]);

  // ----- Rendu -----

  if (!loaded) return html`<div class="placeholder" style="background:var(--navy);color:var(--on-navy)">Ouverture du recueil…</div>`;

  const chooseSection = (s) => {
    setSection(s);
    setMenuOpen(false);
    setShowMain(s === 'shopping');
    if (s !== 'shopping') setSearch('');
  };

  const pickImport = () => { setMenuOpen(false); fileInput.current.click(); };

  let main;
  if (section === 'shopping') {
    main = html`<${ShoppingList} items=${shopping} onToggle=${toggleBought} onDelete=${deleteShopping}
      onAddItem=${(text) => addShopping([{ text, group: '' }])}
      onOpenBuilder=${() => setModal({ type: 'builder' })} onRemoveBought=${removeBought}
      onClearAll=${() => setModal({ type: 'confirmClear' })} onPrint=${() => printShopping(shopping)} onShare=${sendShopping}
      onBack=${() => { setSection('all'); setShowMain(false); }} />`;
  } else if (selected) {
    main = html`<${RecipeDetail} key=${selected.id} recipe=${selected} category=${categoryOf(selected.categoryKey)}
      servings=${servings} onServings=${setServings} scale=${scale}
      onScale=${(s) => { setScale(s); db.setSetting('readingScale', s); }}
      onEdit=${() => setModal({ type: 'editor', recipe: selected, isNew: false })}
      onDelete=${() => setModal({ type: 'confirmDelete', recipe: selected })}
      onFavorite=${() => updateRecipe(selected, { favorite: !selected.favorite })}
      onShopping=${(target) => setModal({ type: 'builder', preselected: selected, servings: target })}
      onShare=${() => shareRecipes([selected], fileName(selected.title, 'cucina'), selected.title)}
      onCopy=${(target) => copyText(selected, target)}
      onPrint=${(target) => setModal({ type: 'print', recipe: selected, servings: target })}
      onBack=${() => setShowMain(false)} />`;
  } else {
    main = html`<${Welcome} hasRecipes=${recipes.length > 0} onNew=${newRecipe} onImport=${pickImport}
      onPasteText=${() => setModal({ type: 'pasteText' })} onBack=${() => setShowMain(false)} />`;
  }

  let sheet = null;
  if (modal?.type === 'editor') {
    sheet = html`<${RecipeEditor} recipe=${modal.recipe} isNew=${modal.isNew} notice=${modal.notice} categories=${categories} toast=${toast}
      onSave=${saveRecipe} onCancel=${() => setModal(null)} onNewCategory=${askNewCategory} />
      ${modal.sub === 'newCategory' && html`<${CategoryEditor} categories=${categories}
        onCancel=${() => { categoryResolver.current?.(null); setModal((m) => ({ ...m, sub: null })); }}
        onSave=${async (values) => { const key = await saveCategory(null, values); categoryResolver.current?.(key); setModal((m) => ({ ...m, sub: null })); }} />`}`;
  } else if (modal?.type === 'category') {
    sheet = html`<${CategoryEditor} category=${modal.category} categories=${categories} onCancel=${() => setModal(null)}
      onDelete=${modal.category && categories.length > 1 ? () => setModal({ type: 'confirmCategory', category: modal.category }) : null}
      onSave=${async (values) => { const key = await saveCategory(modal.category, values); setModal(null); if (!modal.category) chooseSection('cat:' + key); }} />`;
  } else if (modal?.type === 'confirmCategory') {
    const c = modal.category;
    const n = counts[c.key] || 0;
    const fallback = categories.find((x) => x.key === 'autres' && x.key !== c.key) || categories.find((x) => x.key !== c.key);
    sheet = html`<${Confirm} title=${`Supprimer la catégorie « ${c.name} » ?`} confirmLabel="Supprimer la catégorie"
      message=${n === 0 ? 'Cette catégorie est vide.' : `${n === 1 ? "La recette qu'elle contient sera déplacée" : `Les ${n} recettes qu'elle contient seront déplacées`} dans « ${fallback?.name} ».`}
      onConfirm=${() => deleteCategory(c)} onCancel=${() => setModal(null)} />`;
  } else if (modal?.type === 'confirmDelete') {
    sheet = html`<${Confirm} title=${`Êtes-vous sûr de vouloir effacer la recette « ${modal.recipe.title} » ?`}
      message="La recette et sa photo seront effacées définitivement." confirmLabel="Effacer la recette"
      onConfirm=${() => deleteRecipe(modal.recipe)} onCancel=${() => setModal(null)} />`;
  } else if (modal?.type === 'confirmClear') {
    sheet = html`<${Confirm} title="Effacer toute la liste de courses ?" message="Tous les articles seront retirés de la liste."
      confirmLabel="Tout effacer" onConfirm=${clearShopping} onCancel=${() => setModal(null)} />`;
  } else if (modal?.type === 'builder') {
    sheet = html`<${ShoppingBuilder} recipes=${recipes} categoryName=${categoryName} preselected=${modal.preselected}
      servings=${modal.servings} onAdd=${addShopping} onCancel=${() => setModal(null)} />`;
  } else if (modal?.type === 'import') {
    sheet = html`<${ImportSheet} incoming=${modal.incoming} recipes=${recipes} categories=${categories}
      onAdd=${addImported} onCancel=${() => setModal(null)} />`;
  } else if (modal?.type === 'shareSeveral') {
    sheet = html`<${ShareSeveralSheet} recipes=${recipes} categories=${categories} categoryName=${categoryName}
      onCancel=${() => setModal(null)}
      onShare=${async (list) => {
        const name = list.length === 1 ? fileName(list[0].title, 'cucina') : `${list.length} recettes de La Cucina.cucina`;
        if ((await shareRecipes(list, name, 'Recettes de La Cucina di Monica')) !== 'cancelled') setModal(null);
      }} />`;
  } else if (modal?.type === 'pasteText') {
    sheet = html`<${PasteTextSheet} onRead=${readPastedText} onCancel=${() => setModal(null)} />`;
  } else if (modal?.type === 'settings') {
    sheet = html`<${SettingsSheet} recipeCount=${recipes.length} lastBackup=${lastBackup} persisted=${persisted}
      onBackup=${backup} onImport=${() => { setModal(null); pickImport(); }} onClose=${() => setModal(null)} />`;
  } else if (modal?.type === 'print') {
    sheet = html`<${PrintSheet} recipe=${modal.recipe} withPhoto=${printPhoto}
      onChange=${(v) => { setPrintPhoto(v); db.setSetting('printPhoto', v); }}
      onCancel=${() => setModal(null)}
      onPrint=${() => {
        const { recipe, servings: target } = modal;
        setModal(null);
        setTimeout(() => printRecipe(recipe, { servings: target, categoryName: categoryName(recipe.categoryKey), withPhoto: printPhoto && !!recipe.photo }), 50);
      }} />`;
  }

  return html`<div class="app ${showMain ? 'show-main' : ''} ${menuOpen ? 'menu-open' : ''}">
    <${Sidebar} section=${section} onSection=${chooseSection} categories=${categories} counts=${counts}
      favoritesCount=${recipes.filter((r) => r.favorite).length} shoppingCount=${shopping.filter((i) => !i.bought).length}
      onEditCategory=${(category) => { setMenuOpen(false); setModal({ type: 'category', category }); }}
      onNewCategory=${() => { setMenuOpen(false); setModal({ type: 'category', category: null }); }}
      onReorderCategories=${reorderCategories} onImport=${pickImport}
      onPasteText=${() => { setMenuOpen(false); setModal({ type: 'pasteText' }); }}
      onShareSeveral=${() => { setMenuOpen(false); setModal({ type: 'shareSeveral' }); }}
      onSettings=${() => { setMenuOpen(false); setModal({ type: 'settings' }); }} />
    ${menuOpen && html`<div class="scrim" onClick=${() => setMenuOpen(false)}></div>`}
    <${RecipeList} title=${listTitle} recipes=${visible} selectedID=${selectedID} search=${search} onSearch=${setSearch}
      categoryName=${categoryName} onNew=${newRecipe} onMenu=${() => setMenuOpen(true)}
      onSelect=${(id) => { setSelectedID(id); setServings(null); setShowMain(true); }} />
    <main class="main-pane">${main}</main>
    <input type="file" multiple hidden ref=${fileInput}
      onChange=${(e) => { const files = [...e.currentTarget.files]; e.currentTarget.value = ''; if (files.length) openFiles(files); }} />
    ${sheet}
    ${dragOver && html`<div class="drop-zone">Déposez ici les fichiers « .cucina » pour importer les recettes</div>`}
    ${toastView}
  </div>`;
}

render(html`<${App} />`, document.getElementById('app'));

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
