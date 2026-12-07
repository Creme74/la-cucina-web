// Petits éléments d'interface partagés.

import { h } from './vendor/preact.module.js';
import { useEffect, useState, useRef } from './vendor/hooks.module.js';
import htm from './vendor/htm.module.js';
import { CATEGORY_ICONS, UI_ICONS } from './icons.js';

export const html = htm.bind(h);

function svg(def, className, label) {
  const stroke = def.stroke;
  return html`<svg class=${className} viewBox=${def.viewBox} fill="none" stroke="currentColor"
    stroke-width=${stroke} stroke-linecap="round" stroke-linejoin="round"
    aria-hidden=${label ? undefined : 'true'} aria-label=${label} role=${label ? 'img' : undefined}
    dangerouslySetInnerHTML=${{ __html: def.body }} />`;
}

/** Une icône de l'interface (nom Lucide). */
export function Icon({ name, class: className = 'icon', label }) {
  const def = UI_ICONS[name];
  return def ? svg(def, className, label) : null;
}

/** Le logo d'une catégorie (nom de symbole du Mac, ou « custom:… »). */
export function CategoryIcon({ symbol, class: className = 'icon' }) {
  const def = CATEGORY_ICONS[symbol] || CATEGORY_ICONS['fork.knife'];
  return svg(def, className);
}

/** Adresse temporaire pour afficher une photo enregistrée (Blob). */
const urlCache = new WeakMap();
export function blobURL(blob) {
  if (!blob) return null;
  let url = urlCache.get(blob);
  if (!url) {
    url = URL.createObjectURL(blob);
    urlCache.set(blob, url);
  }
  return url;
}

export function Thumb({ recipe, class: className = 'thumb' }) {
  const blob = recipe.thumbnail || recipe.photo;
  if (blob) return html`<img class=${className} src=${blobURL(blob)} alt="" loading="lazy" />`;
  return html`<div class="${className} default"><img src="img/moma.png" alt="" /></div>`;
}

export function Stepper({ value, min = 1, max = 100, step = 1, onChange, label }) {
  return html`<span class="stepper">
    <button type="button" aria-label=${`Moins ${label || ''}`} disabled=${value <= min}
      onClick=${() => onChange(Math.max(min, value - step))}><${Icon} name="minus" /></button>
    <span class="value" aria-live="polite">${value}</span>
    <button type="button" aria-label=${`Plus ${label || ''}`} disabled=${value >= max}
      onClick=${() => onChange(Math.min(max, value + step))}><${Icon} name="plus" /></button>
  </span>`;
}

export function Switch({ checked, onChange, label }) {
  return html`<label class="switch" aria-label=${label}>
    <input type="checkbox" checked=${checked} onChange=${(e) => onChange(e.currentTarget.checked)} />
    <span></span>
  </label>`;
}

const openSheets = [];

/** Une fenêtre par-dessus l'app (se ferme avec Échap ou en touchant à côté, si `onClose` est donné). */
export function Sheet({ title, subtitle, children, footer, onClose, size = '', closeOnBackdrop = false }) {
  const ref = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    // Échap ne ferme que la fenêtre du dessus.
    const token = {};
    openSheets.push(token);
    const onKey = (e) => {
      if (e.key === 'Escape' && openSheets[openSheets.length - 1] === token && closeRef.current) {
        e.preventDefault();
        closeRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    const previous = document.activeElement;
    ref.current?.focus({ preventScroll: true });
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      openSheets.splice(openSheets.indexOf(token), 1);
      if (!openSheets.length) document.body.style.overflow = '';
      if (previous && previous.focus && document.contains(previous)) previous.focus({ preventScroll: true });
    };
  }, []);
  return html`<div class="overlay" onClick=${(e) => { if (closeOnBackdrop && e.target === e.currentTarget && onClose) onClose(); }}>
    <div class="sheet ${size}" role="dialog" aria-modal="true" aria-label=${title} tabindex="-1" ref=${ref}>
      <div class="sheet-head">
        <h2>${title}</h2>
        ${subtitle && html`<p>${subtitle}</p>`}
      </div>
      <div class="sheet-body">${children}</div>
      ${footer && html`<div class="sheet-foot">${footer}</div>`}
    </div>
  </div>`;
}

/** Question « êtes-vous sûr ? » lisible, avec un gros bouton pour confirmer. */
export function Confirm({ title, message, confirmLabel, danger = true, onConfirm, onCancel }) {
  return html`<${Sheet} title=${title} size="small" onClose=${onCancel} closeOnBackdrop=${true}
    footer=${html`
      <button class="btn" onClick=${onCancel}>Annuler</button>
      <button class="btn primary" style=${danger ? 'background:#d64545;border-color:#d64545' : ''} onClick=${onConfirm}>${confirmLabel}</button>`}>
    <p style="line-height:1.5;margin:4px 0 8px">${message}</p>
  <//>`;
}

export function useToast() {
  const [toast, setToast] = useState(null);
  const timer = useRef(null);
  const show = (text, duration = 3500) => {
    clearTimeout(timer.current);
    setToast(text);
    timer.current = setTimeout(() => setToast(null), duration);
  };
  const view = toast ? html`<div class="toast" role="status">${toast}</div>` : null;
  return [view, show];
}

/** Sur iPad et téléphone : on passe par la feuille de partage. Sur ordinateur : on télécharge le fichier. */
export async function shareOrDownload(blob, name, title) {
  const touch = window.matchMedia('(hover: none) and (pointer: coarse)').matches;
  if (touch && navigator.canShare) {
    const file = new File([blob], name, { type: blob.type || 'application/octet-stream' });
    if (navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title });
        return 'shared';
      } catch (error) {
        if (error && error.name === 'AbortError') return 'cancelled';
      }
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return 'downloaded';
}

export const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;

export const isAppleTouch = () =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
