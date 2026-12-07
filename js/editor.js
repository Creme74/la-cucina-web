// Créer ou modifier une recette, et créer ou modifier une catégorie.

import { useEffect, useLayoutEffect, useRef, useState, useMemo } from './vendor/hooks.module.js';
import { html, Icon, CategoryIcon, Sheet, Stepper, Switch, blobURL } from './ui.js';
import { useReorder, moved } from './reorder.js';
import { newID, clampServings, NOTES_TITLE, categoryMatchKey } from './model.js';
import { preparePhoto, loadImage, canDisplay } from './images.js';
import { CATEGORY_SYMBOL_CHOICES } from './icons.js';

// ---------- Lignes d'ingrédients et d'étapes ----------

/**
 * Une ligne par ingrédient (ou par étape) :
 * Entrée crée la ligne suivante, coller plusieurs lignes les sépare, la poignée ≡ permet de réordonner.
 */
function LineListEditor({ lines, onChange, numbered, placeholder, addLabel }) {
  const [focusID, setFocusID] = useState(null);
  const refs = useRef({});
  const reorder = useReorder(lines.length, (from, to) => onChange(moved(lines, from, to)));

  // Avant l'affichage : la frappe suivante va bien dans la nouvelle ligne.
  useLayoutEffect(() => {
    if (focusID && refs.current[focusID]) {
      const el = refs.current[focusID];
      el.focus();
      const end = el.value.length;
      el.setSelectionRange?.(end, end);
      setFocusID(null);
    }
  }, [focusID, lines]);

  const update = (id, text) => {
    // Texte collé sur plusieurs lignes : une ligne par paragraphe.
    if (/\r|\n/.test(text)) {
      const parts = text.split(/\r\n|\r|\n/).map((s) => s.trim()).filter(Boolean);
      const index = lines.findIndex((l) => l.id === id);
      const created = parts.map((part, i) => (i === 0 ? { id, text: part } : { id: newID(), text: part }));
      const next = [...lines.slice(0, index), ...(created.length ? created : [{ id, text: '' }]), ...lines.slice(index + 1)];
      onChange(next);
      setFocusID(created.length ? created[created.length - 1].id : id);
      return;
    }
    onChange(lines.map((l) => (l.id === id ? { ...l, text } : l)));
  };

  const insertAfter = (id) => {
    const index = lines.findIndex((l) => l.id === id);
    const line = { id: newID(), text: '' };
    onChange([...lines.slice(0, index + 1), line, ...lines.slice(index + 1)]);
    setFocusID(line.id);
  };

  const removeLine = (id, focusPrevious = false) => {
    const index = lines.findIndex((l) => l.id === id);
    const next = lines.filter((l) => l.id !== id);
    onChange(next.length ? next : [{ id: newID(), text: '' }]);
    if (focusPrevious && index > 0) setFocusID(lines[index - 1].id);
  };

  const onKeyDown = (e, line) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      insertAfter(line.id);
    } else if (e.key === 'Backspace' && line.text === '' && lines.length > 1) {
      e.preventDefault();
      removeLine(line.id, true);
    }
  };

  const grow = (el) => {
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  };

  return html`<div class="lines">
    ${lines.map((line, index) => html`
      <div key=${line.id} ref=${reorder.rowRef(index)} style=${reorder.styleFor(index)}
        class="line ${reorder.draggingIndex === index ? 'dragging' : ''}">
        ${lines.length > 1 && html`<span class="grip" title=${numbered ? 'Glisser pour déplacer cette étape' : 'Glisser pour déplacer cet ingrédient'}
          ...${reorder.handleProps(index)}><${Icon} name="grip-vertical" /></span>`}
        ${numbered ? html`<span class="num marker">${index + 1}</span>` : html`<span class="dot"></span>`}
        <textarea rows="1" value=${line.text} placeholder=${placeholder} aria-label=${numbered ? `Étape ${index + 1}` : `Ingrédient ${index + 1}`}
          ref=${(el) => { refs.current[line.id] = el; grow(el); }}
          onInput=${(e) => { grow(e.currentTarget); update(line.id, e.currentTarget.value); }}
          onKeyDown=${(e) => onKeyDown(e, line)}></textarea>
        <button type="button" class="remove" aria-label="Supprimer la ligne" onClick=${() => removeLine(line.id)}>
          <${Icon} name="x" />
        </button>
      </div>`)}
    <button type="button" class="add-line" onClick=${() => insertAfter(lines[lines.length - 1].id)}>
      <${Icon} name="plus" /> ${addLabel}
    </button>
  </div>`;
}

// ---------- Photo et cadrage ----------

function PhotoCropBox({ photo, crop, onCrop, side = 220 }) {
  const [size, setSize] = useState(null);
  const pointers = useRef(new Map());
  const start = useRef(null);
  const url = photo ? blobURL(photo) : null;

  useEffect(() => {
    let alive = true;
    setSize(null);
    if (photo) loadImage(photo).then((img) => alive && setSize({ w: img.naturalWidth, h: img.naturalHeight })).catch(() => {});
    return () => { alive = false; };
  }, [photo]);

  if (!photo) return html`<div class="crop-box" style="cursor:default"><div class="logo"><img src="img/moma.png" alt="" /></div></div>`;
  if (!size) return html`<div class="crop-box"></div>`;

  const scale = (side / Math.min(size.w, size.h)) * crop.zoom;
  const shownW = size.w * scale, shownH = size.h * scale;
  const slackX = Math.max(0, (shownW - side) / 2), slackY = Math.max(0, (shownH - side) / 2);
  const clamp = (v) => Math.min(Math.max(v, -1), 1);

  const down = (e) => {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    start.current = { crop: { ...crop }, points: new Map(pointers.current) };
  };
  const move = (e) => {
    if (!pointers.current.has(e.pointerId) || !start.current) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const s = start.current;
    if (pointers.current.size >= 2 && s.points.size >= 2) {
      // Deux doigts : on zoome.
      const [a, b] = [...pointers.current.values()];
      const [a0, b0] = [...s.points.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y), d0 = Math.hypot(a0.x - b0.x, a0.y - b0.y) || 1;
      onCrop({ ...crop, zoom: Math.min(4, Math.max(1, s.crop.zoom * (d / d0))) });
      return;
    }
    const p0 = s.points.get(e.pointerId);
    if (!p0) return;
    onCrop({
      ...crop,
      x: slackX > 0 ? clamp(s.crop.x + (e.clientX - p0.x) / slackX) : 0,
      y: slackY > 0 ? clamp(s.crop.y + (e.clientY - p0.y) / slackY) : 0,
    });
  };
  const up = (e) => {
    pointers.current.delete(e.pointerId);
    start.current = pointers.current.size ? { crop: { ...crop }, points: new Map(pointers.current) } : null;
  };
  const wheel = (e) => {
    if (!e.ctrlKey && Math.abs(e.deltaY) < Math.abs(e.deltaX)) return;
    e.preventDefault();
    onCrop({ ...crop, zoom: Math.min(4, Math.max(1, crop.zoom * Math.exp(-e.deltaY / 300))) });
  };

  return html`<div class="crop-box" onPointerDown=${down} onPointerMove=${move} onPointerUp=${up} onPointerCancel=${up}
      onWheel=${wheel} title="Faites glisser la photo pour la cadrer">
    <img class="crop-img" src=${url} alt="" draggable="false"
      style=${`width:${shownW}px;height:${shownH}px;transform:translate(calc(-50% + ${crop.x * slackX}px), calc(-50% + ${crop.y * slackY}px))`} />
  </div>`;
}

// ---------- Éditeur de recette ----------

const toLines = (list) => (list.length ? list : ['']).map((text) => ({ id: newID(), text }));
const fromLines = (lines) => lines.map((l) => l.text.trim()).filter(Boolean);

export function RecipeEditor({ recipe, isNew, notice, categories, onSave, onCancel, onNewCategory, toast }) {
  const [draft, setDraft] = useState(() => ({
    ...recipe,
    ingredientLines: toLines(recipe.ingredients),
    stepLines: toLines(recipe.steps),
    crop: { ...(recipe.crop || { zoom: 1, x: 0, y: 0 }) },
  }));
  const [saving, setSaving] = useState(false);
  const fileInput = useRef(null);
  const set = (patch) => setDraft((d) => ({ ...d, ...patch }));

  const choosePhoto = async (file) => {
    if (!file) return;
    if (!(await canDisplay(file))) {
      toast("Cette photo ne peut pas être ouverte ici. Essayez une photo en JPEG ou PNG.");
      return;
    }
    try {
      const photo = await preparePhoto(file);
      set({ photo, crop: { zoom: 1, x: 0, y: 0 } });
    } catch {
      toast("Cette photo n'a pas pu être ouverte.");
    }
  };

  const canSave = draft.title.trim() !== '' && !saving;
  const save = async () => {
    if (!canSave) return;
    setSaving(true);
    const { ingredientLines, stepLines, ...rest } = draft;
    const result = {
      ...rest,
      title: draft.title.trim(),
      origin: draft.origin.trim(),
      notes: draft.notes.trim(),
      ingredients: fromLines(ingredientLines),
      steps: fromLines(stepLines),
      servings: clampServings(draft.servings),
      updatedAt: Date.now(),
    };
    try {
      await onSave(result, { photoChanged: draft.photo !== recipe.photo, cropChanged: JSON.stringify(draft.crop) !== JSON.stringify(recipe.crop) });
    } finally {
      setSaving(false);
    }
  };

  const minutesField = (key, label) => html`
    <div class="row"><span class="label">${label}</span><div class="field">
      <span>${draft[key] > 0 ? `${draft[key]} min` : '—'}</span>
      <${Stepper} value=${draft[key]} min=${0} max=${1440} step=${5} label=${label}
        onChange=${(v) => set({ [key]: v })} />
    </div></div>`;

  return html`<${Sheet} title=${isNew ? 'Nouvelle recette' : 'Modifier la recette'} subtitle=${notice} onClose=${onCancel}
    footer=${html`
      ${!canSave && !saving && html`<span class="grow">Donnez un nom à la recette pour pouvoir l'enregistrer.</span>`}
      <button class="btn" onClick=${onCancel}>Annuler</button>
      <button class="btn primary" disabled=${!canSave} onClick=${save}>${saving ? 'Enregistrement…' : 'Enregistrer'}</button>`}>

    <div class="form-section">Photo</div>
    <div class="group" style="padding:16px">
      <div class="photo-editor">
        <${PhotoCropBox} photo=${draft.photo} crop=${draft.crop} onCrop=${(crop) => set({ crop })} />
        <div class="photo-side">
          <input type="file" accept="image/*" hidden ref=${fileInput}
            onChange=${(e) => { choosePhoto(e.currentTarget.files[0]); e.currentTarget.value = ''; }} />
          <button type="button" class="btn" onClick=${() => fileInput.current.click()}>
            <${Icon} name="image" /> ${draft.photo ? 'Changer la photo…' : 'Choisir une photo…'}
          </button>
          ${draft.photo && html`
            <button type="button" class="btn danger" onClick=${() => set({ photo: null, crop: { zoom: 1, x: 0, y: 0 } })}>
              <${Icon} name="trash-2" /> Retirer la photo</button>
            <label class="small-note" style="margin:6px 0 0">Zoom de la vignette</label>
            <input type="range" min="1" max="4" step="0.01" value=${draft.crop.zoom} aria-label="Zoom de la vignette"
              onInput=${(e) => set({ crop: { ...draft.crop, zoom: Number(e.currentTarget.value) } })} />
            <button type="button" class="btn link" onClick=${() => set({ crop: { zoom: 1, x: 0, y: 0 } })}>Recentrer</button>
            <p class="small-note">Ce carré, c'est la vignette de la liste des recettes. Faites glisser la photo pour la cadrer
              et zoomez avec le curseur (ou en pinçant avec deux doigts).</p>`}
        </div>
      </div>
    </div>

    <div class="form-section">La recette</div>
    <div class="group">
      <div class="row"><label for="f-title">Nom</label><div class="field">
        <input id="f-title" type="text" value=${draft.title} placeholder="ex. Lasagnes de Nonna" autocomplete="off"
          onInput=${(e) => set({ title: e.currentTarget.value })} />
      </div></div>
      <div class="row"><label for="f-cat">Catégorie</label><div class="field">
        <select id="f-cat" value=${draft.categoryKey} onChange=${async (e) => {
          const value = e.currentTarget.value;
          if (value === '__new__') {
            e.currentTarget.value = draft.categoryKey;
            const key = await onNewCategory();
            if (key) set({ categoryKey: key });
          } else set({ categoryKey: value });
        }}>
          ${categories.map((c) => html`<option value=${c.key}>${c.name}</option>`)}
          ${!categories.some((c) => c.key === draft.categoryKey) && html`<option value=${draft.categoryKey}>Sans catégorie</option>`}
          <option value="__new__">＋ Nouvelle catégorie…</option>
        </select>
      </div></div>
      <div class="row"><label for="f-origin">Recette de</label><div class="field">
        <input id="f-origin" type="text" value=${draft.origin} placeholder="ex. Tante Lucia, un magazine… (facultatif)"
          onInput=${(e) => set({ origin: e.currentTarget.value })} />
      </div></div>
      <div class="row"><span class="label">Recette favorite</span><div class="field">
        <${Switch} checked=${draft.favorite} label="Recette favorite" onChange=${(favorite) => set({ favorite })} />
      </div></div>
    </div>

    <div class="form-section">Portions et temps</div>
    <div class="group">
      <div class="row"><span class="label">Pour</span><div class="field">
        <span>${draft.servings <= 1 ? '1 personne' : `${draft.servings} personnes`}</span>
        <${Stepper} value=${draft.servings} min=${1} max=${100} label="de personnes" onChange=${(servings) => set({ servings })} />
      </div></div>
      ${minutesField('prepMinutes', 'Préparation')}
      ${minutesField('cookMinutes', 'Cuisson')}
    </div>

    <div class="form-section">Ingrédients</div>
    <${LineListEditor} lines=${draft.ingredientLines} onChange=${(ingredientLines) => set({ ingredientLines })}
      placeholder="ex. 200 g de farine" addLabel="Ajouter un ingrédient" />
    <p class="small-note">Un ingrédient par ligne. Appuyez sur Entrée pour passer au suivant. Indiquez la quantité au début
      (« 200 g de farine ») pour qu'elle soit recalculée selon le nombre de personnes.</p>

    <div class="form-section">Préparation</div>
    <${LineListEditor} lines=${draft.stepLines} numbered=${true} onChange=${(stepLines) => set({ stepLines })}
      placeholder="Décrivez cette étape…" addLabel="Ajouter une étape" />
    <p class="small-note">Écrivez l'étape, même sur plusieurs lignes : elle continue jusqu'à ce que vous appuyiez sur Entrée,
      qui crée l'étape suivante.</p>

    <div class="form-section">${NOTES_TITLE}</div>
    <textarea value=${draft.notes} placeholder="Astuces, variantes, souvenirs… (facultatif)"
      onInput=${(e) => set({ notes: e.currentTarget.value })}></textarea>
  <//>`;
}

// ---------- Catégorie ----------

export function CategoryEditor({ category, categories, onSave, onCancel, onDelete }) {
  const [name, setName] = useState(category?.name || '');
  const [symbol, setSymbol] = useState(category?.symbol || 'fork.knife');
  const duplicate = useMemo(() => {
    const key = categoryMatchKey(name);
    return key && categories.find((c) => c.key !== category?.key && categoryMatchKey(c.name) === key);
  }, [name, categories]);
  const canSave = name.trim() !== '' && !duplicate;
  return html`<${Sheet} title=${category ? 'Modifier la catégorie' : 'Nouvelle catégorie'} size="small" onClose=${onCancel}
    footer=${html`
      ${category && onDelete && html`<button class="btn danger" style="margin-right:auto" onClick=${onDelete}><${Icon} name="trash-2" /> Supprimer</button>`}
      <button class="btn" onClick=${onCancel}>Annuler</button>
      <button class="btn primary" disabled=${!canSave} onClick=${() => onSave({ name: name.trim(), symbol })}>Enregistrer</button>`}>
    <div class="form-section">Nom</div>
    <input type="text" value=${name} placeholder="ex. Recettes de Noël" autocomplete="off"
      onInput=${(e) => setName(e.currentTarget.value)}
      onKeyDown=${(e) => { if (e.key === 'Enter' && canSave) onSave({ name: name.trim(), symbol }); }} />
    ${duplicate && html`<div class="error-text">La catégorie « ${duplicate.name} » existe déjà.</div>`}
    <div class="form-section">Logo</div>
    <div class="symbol-grid">
      ${CATEGORY_SYMBOL_CHOICES.map((s) => html`<button type="button" class=${s === symbol ? 'selected' : ''}
        aria-label=${s} onClick=${() => setSymbol(s)}><${CategoryIcon} symbol=${s} /></button>`)}
    </div>
  <//>`;
}
