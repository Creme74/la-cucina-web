// Photos : réduction à une taille raisonnable, vignette carrée cadrée (même calcul que sur Mac), base64.

export async function loadImage(blob) {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return img;
  } finally {
    // L'image décodée reste utilisable après la libération de l'adresse.
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

function canvasToBlob(canvas, quality = 0.85) {
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
}

/** Une photo choisie par l'utilisateur : réduite à 2000 px maximum, en JPEG. */
export async function preparePhoto(blob, maxPixel = 2000) {
  const img = await loadImage(blob);
  const scale = Math.min(1, maxPixel / Math.max(img.naturalWidth, img.naturalHeight));
  if (scale === 1 && blob.type === 'image/jpeg' && blob.size < 2_500_000) return blob;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.naturalWidth * scale);
  canvas.height = Math.round(img.naturalHeight * scale);
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvasToBlob(canvas, 0.85);
}

/**
 * Vignette carrée découpée selon le cadrage (zoom ≥ 1 ; x et y de -1 à 1, 0 = centré).
 * Même calcul que ImageTools.squareThumbnail sur Mac.
 */
export async function squareThumbnail(photoBlob, crop, side = 480) {
  const img = await loadImage(photoBlob);
  const width = img.naturalWidth, height = img.naturalHeight;
  const zoom = Math.max(crop?.zoom || 1, 1);
  const visible = Math.min(width, height) / zoom;
  const slackX = (width - visible) / 2, slackY = (height - visible) / 2;
  // Pousser la photo vers la droite montre davantage sa partie gauche.
  const centerX = width / 2 - (crop?.x || 0) * slackX;
  const centerY = height / 2 - (crop?.y || 0) * slackY;
  const canvas = document.createElement('canvas');
  canvas.width = side;
  canvas.height = side;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, centerX - visible / 2, centerY - visible / 2, visible, visible, 0, 0, side, side);
  return canvasToBlob(canvas, 0.82);
}

export async function blobToBase64(blob) {
  const buffer = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < buffer.length; i += chunk) {
    binary += String.fromCharCode.apply(null, buffer.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function sniffType(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return 'image/jpeg';
  if (bytes[0] === 0x89 && bytes[1] === 0x50) return 'image/png';
  if (bytes[0] === 0x47 && bytes[1] === 0x49) return 'image/gif';
  if (bytes[8] === 0x57 && bytes[9] === 0x45) return 'image/webp';
  const brand = String.fromCharCode(...bytes.slice(4, 12));
  if (brand.startsWith('ftyphei') || brand.startsWith('ftypmif') || brand.startsWith('ftyphev')) return 'image/heic';
  return 'application/octet-stream';
}

export function base64ToBlob(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: sniffType(bytes) });
}

/** Une photo que ce navigateur sait afficher ? (les photos HEIC d'iPhone ne s'ouvrent pas partout) */
export async function canDisplay(blob) {
  try { await loadImage(blob); return true; } catch { return false; }
}
