---
description: Loi UI/UX obligatoire PUMA — Modales XL à backdrop flouté/assombri et architecture en Tiroirs Intelligents (SmartDrawer) pour toute modification future.
---

# LOI UI/UX PUMA — Modales XL & Tiroirs Intelligents (State-Driven Smart Accordions)

> **RÈGLE IMPÉRATIVE & PERMANENTE** : Toute création ou modification d'interface dans ce projet DOIT respecter strictement les lois ci-dessous sans exception.

## 1. Zéro panneau latéral (Drawer / Slide-Over) & Zéro interface mobile
- Ne **jamais** créer ni réintroduire de panneau latéral coulissant au niveau page (`Drawer`, `slide-in-from-right`, `slide-in-from-left`), ni d'interface mobile dédiée (barre inférieure mobile, menu burger, vue cartes mobile).
- Toutes les vues de détail, d'analyse, de configuration et les écrans denses utilisent une **XL Modal / Full-Screen Modal** centrée via `src/components/ui/Modal.tsx` (ou `OperationDetailsModal` / `NewTaskModal`).
- **Exception encadrée — Volet secondaire interne repliable (`CollapsibleSidePane`)** : à l'intérieur d'une XL Modal / Full-Screen Modal uniquement (`NewTaskModal`, `OperationDetailsModal`), un volet contextuel interne (`src/components/ui/CollapsibleSidePane.tsx`) peut être utilisé sous réserve qu'il démarre **replié par défaut** en rail vertical compact (`48px`), se comporte en split-pane interne sur grand écran (`>= xl`) ou en volet interne borné à la modale sur `< xl`, utilise le montage paresseux + attribut `inert` quand replié, et conserve l'architecture `SmartDrawer` à l'intérieur.
- **Backdrop obligatoire** : arrière-plan réellement flouté et assombri via `.liquid-scrim` (`rgba(11, 18, 32, 0.56)` + `backdrop-blur-md`) ou `.liquid-scrim-strong`. **Ne jamais utiliser `bg-slate-900/*`** (inversé en gris clair `#f1f5f9` dans `:root` de `src/index.css`).
- **Header fixe minimal** : titre, actions globales/export, dégagement haut `pt-14` sous le bouton `? Aide` (`z-[115]`), et bouton de fermeture `X` (`44×44px`). **Ne jamais dupliquer ces actions globales à l'intérieur des tiroirs.**

## 2. Règle d'or — Dernière information valide uniquement
- **Aucune section** ne doit afficher d'historique brut, de détails secondaires ou d'états vides volumineux dès l'ouverture d'une modale ou d'une vue dense.
- Chaque bloc de contenu est encapsulé dans un tiroir intelligent (`SmartDrawer` — `src/components/ui/SmartDrawer.tsx`) qui n'affiche sur sa ligne fermée que l'essentiel :
  1. **Titre** (`title`)
  2. **Dernière information / étape valide** (`lastStep`)
  3. **Horodatage court** (`updatedAt`)

## 3. Comportement piloté par l'état (`dormant` / `active` / `critical`)
Chaque `SmartDrawer` adapte automatiquement sa densité visuelle et son état d'ouverture :

| État | Déclencheur | Comportement & Style obligatoire |
|---|---|---|
| **Dormant** | `!hasChange && !hasAlert` (aucun changement depuis la dernière visite, valeur neutre `0` ou vide) | **Fermé**, hauteur compacte **`36px–40px`** (`min-h-[38px]`), icône neutre, police réduite (**`11px–12px` / `text-xs`**), couleur atténuée (`text-slate-400` / `opacity-70`), **aucun gras** (`font-normal`). |
| **Actif** | `hasChange && !hasAlert` (changement détecté depuis la dernière visite) | **Fermé par défaut**, dernière information valide bien lisible en police normale (**`14px` / `text-sm`**, encre contrastée `text-[var(--foreground)]`, `font-medium`), badge discret **`Nouveau`** et/ou **`Voir tout (N)`**. |
| **Critique** | `hasAlert` (alerte SLA, retard, blocage, anomalie, action requise) | **Ouvert automatiquement** ou remonté en priorité absolue avec un indicateur coloré discret (filet latéral coloré + pastille/badge concis). |

> **Attention token couleur PUMA** : dans `src/index.css`, l'échelle `--slate-*` est inversée en thème clair (`--slate-50: #0b1220` = encre foncée, `--slate-900: #f1f5f9` = fond clair). Pour l'encre foncée équivalente à `text-slate-900` standard, toujours utiliser **`text-[var(--foreground)]`** ou **`text-slate-50`**.

## 4. Hiérarchie typographique « bruit réduit »
- L'information **utile ou modifiée** reste parfaitement lisible et contrastée (`text-sm`, `text-[var(--foreground)]`, `font-medium`).
- L'information **secondaire, contextuelle ou inchangée** est volontairement plus petite (`text-xs` / `text-[11px]`), atténuée (`opacity-70`) et tronquée sur une seule ligne (`truncate`).

## 5. Navigation, Ergonomie & Suivi « Vu »
- **Un seul tiroir « lourd » (`heavy`) ouvert à la fois** : dans un `SmartDrawerGroup`, ouvrir un tiroir contenant des graphiques, matrices, Gantt ou tableaux complets replie automatiquement tout autre tiroir `heavy` ouvert afin d'éviter le scroll infini.
- **Actions globales discrètes en haut de la modale** : toujours intégrer `SmartDrawerToolbar` offrant **`Tout replier`** et **`Déplier actifs`**.
- **Rendu paresseux & marquage « vue »** : le contenu `children` n'est monté qu'à l'ouverture du tiroir. Cliquer pour ouvrir déplie l'historique/les détails complets et enregistre la version (`seenKey` + `changeFingerprint`) dans le store persisté (`seenDrawerVersions`), afin que le tiroir redevienne **dormant et compact** au prochain chargement tant qu'aucun nouveau changement n'intervient.

## 6. Contrat de props standard (`SmartDrawer`)
Utiliser systématiquement `src/components/ui/SmartDrawer.tsx` (`SmartDrawer`, `SmartDrawerGroup`, `SmartDrawerToolbar`) avec le contrat standard :
- `title` (requis)
- `hasChange` (booléen)
- `hasAlert` (booléen — état critique)
- `lastStep` (dernière étape / valeur valide concise)
- `updatedAt` (horodatage court ISO ou texte)
- `totalItems` (nombre total d'éléments → badge `Voir tout (N)`)
- `defaultOpen` (surcharge explicite optionnelle)
- `heavy` (exclut l'ouverture simultanée avec un autre tiroir lourd)
- `seenKey` & `changeFingerprint` (marquage « vue » persisté)
- `children` (détails / historique complet)
