# La Cucina di Monica — version web

**Ouvrir l'app : https://creme74.github.io/la-cucina-web/**

> Ce dépôt est publié automatiquement depuis le dossier `web/` du projet principal (privé).
> Il ne contient que le code : aucune recette n'y est enregistrée.

La même app que sur Mac, dans un navigateur : pour l'iPad, l'iPhone, les PC Windows et Android.
Chacun garde **son propre recueil** sur son appareil ; on s'échange les recettes avec des fichiers
`.cucina`, compatibles avec l'app Mac dans les deux sens (photo et cadrage compris).

## Ce qu'elle fait
- Recettes, catégories (mêmes clés et mêmes logos que sur Mac), favoris, recherche.
- Fiche recette : recalcul des quantités selon le nombre de personnes (mêmes règles que sur Mac,
  vérifiées sur 462 cas), ingrédients à cocher, taille du texte.
- Éditeur : photo avec cadrage de la vignette, lignes d'ingrédients et d'étapes qu'on fait glisser
  avec la poignée ≡, Entrée pour passer à la ligne suivante, collage de plusieurs lignes.
- Liste de courses : choix des plats et du nombre de personnes, quantités « pour acheter »
  (2 carottes pour 8 → 3 pour 10), envoi par message, impression.
- Impression d'une fiche A4, avec ou sans la photo.
- Import / partage de fichiers `.cucina` (une recette, plusieurs, ou tout le recueil en sauvegarde).
- Hors ligne et « sur l'écran d'accueil » (application web installable).

- « Coller une recette » : le texte copié d'une page web, d'un e-mail ou d'une photo (texte en direct sur iPad) est rangé
  tout seul en recette (`js/textparser.js`, copie fidèle de `RecipeTextParser.swift`, mêmes résultats sur 17 textes de test).

Pas encore : l'import direct depuis l'adresse d'un site internet (il faudrait un petit relais en ligne) et depuis un PDF.

## Où sont les recettes ?
Dans le navigateur de l'appareil (IndexedDB), rien n'est envoyé ailleurs. L'app demande au navigateur
de ne pas effacer ces données ; une **sauvegarde** (Sauvegarde et réglages ▸ Sauvegarder tout le recueil)
reste conseillée. Sur iPad/iPhone, l'app de l'écran d'accueil et Safari ont chacun leur recueil.

## Technique
- Aucun outil de compilation : des fichiers HTML/CSS/JS à servir tels quels (n'importe quel hébergement statique).
- Interface en [Preact](https://preactjs.com) + [htm](https://github.com/developit/htm), copiés dans `js/vendor/`.
- Icônes : [Lucide](https://lucide.dev) (dans `js/icons.js`) et les dessins « moma » de l'app Mac.
- `sw.js` garde l'app pour le hors-ligne. **À chaque mise à jour, changer `VERSION` dans `sw.js`**
  (et ajouter à `FILES` tout nouveau fichier).
- Fichiers : `js/scaler.js` (recalcul, copie de `QuantityScaler.swift`), `js/model.js` (catégories, règles
  communes), `js/exchange.js` (format `.cucina`), `js/db.js` (stockage), `js/app.js` (écrans), `js/editor.js`,
  `js/shopping.js`, `js/print.js`, `js/textparser.js`.

## Essayer sur son ordinateur
```
python3 -m http.server 8000
```
puis ouvrir http://localhost:8000
