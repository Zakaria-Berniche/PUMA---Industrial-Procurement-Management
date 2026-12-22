# PUMA — Architecture Visuelle, Wireframes & Spécifications UI/UX (6 Modules)

> **Système de design :** Apple Liquid Glass (`src/index.css` & `design-system/puma-liquid-glass/MASTER.md`)  
> **Objectif ergonomique :** Application desktop-first de confort prolongé, navigation en `<= 2 clics`, zéro scroll horizontal global, continuité de contexte par **XL Modals / Full-Screen Modals** à arrière-plan flouté et assombri (`.liquid-scrim`), tolérance à l'erreur (*Undo* 6,5 s) et conformité stricte CSP (`style-src 'self'`, zéro style inline).

---

## 0. Socle Transversal (Système & Shell)

- **Grille & Respiration :** Grille d'espacement stricte en base `8px` (`8 / 16 / 24 / 32px`), 25–35 % d'espace respirant, typographie locale `Geist` sans-serif, `tabular-nums` (`.tabular-nums`) sur tous les compteurs, durées, dates, écarts et tableaux.
- **Palette 60-30-10 & Contraste WCAG AA (`>= 4.5:1`) :**
  - Mode clair apaisé : fond `#f4f6f9`, cartes `#fafbfd` (aucun `#ffffff` pur agressif), encre `#111827`, secondaire `#5b6475`.
  - Mode sombre calibré : fond `#0b101b`, cartes `#131b2c` (aucun `#000000` pur), encre `#eef2f7`, secondaire `#9aa6ba`.
  - Accent unique d'action principale : bleu PUMA `#0b66c3` (clair) / `#4da3ff` (sombre) + statuts sémantiques couplés à des icônes (`emerald`, `amber`, `rose`, `violet`).
- **Navigation & Contexte :**
  - Menu latéral desktop persistant (`Sidebar`) repliable (`Ctrl+B` / `Cmd+B`) — aucune interface mobile séparée.
  - Barre supérieure fixe (`Header`) : **Fil d'Ariane persistant (`PUMA / <Module>`)**, recherche globale instantanée (`Ctrl+K` / `Cmd+K`, debounce `300 ms`), bouton Confidentialité (*Œil* masquant les valeurs sensibles), bascule Clair/Sombre, bouton d'aide interactive `?` (`HelpMenuButton`) et badge utilisateur.
- **Tolérance à l'erreur & Réactivité :**
  - **Toast global avec « Annuler » (Undo 6,5 s)** sur les transitions de statut rapides (Dashboard), glisser-déposer Kanban, replanification Calendrier et actions groupées Opérations.
  - Mises à jour optimistes instantanées, skeletons de chargement, transitions `150–250 ms` et support clavier intégral (`Tab`, `Entrée`, `Échap`, `Ctrl+K`).

---

## 1. Architecture Visuelle & Wireframes Textuels des 6 Modules

### Module 1 — Tableaux de bord (`src/pages/Dashboard.tsx`)
**Rôle :** Donner une lecture exécutive et actionnable de la situation en moins de 5 secondes.

```text
+-----------------------------------------------------------------------------------+
| HEADER FIXE : [ PUMA / Tableau de bord ]       [ Recherche Ctrl+K ] [Oeil][Th][?] |
+-----------------------------------------------------------------------------------+
| Pilotage Opérationnel         Filtres persistants : [ 7j | 30j | Trim. | Tout ]   |
| Sous-titre synthétique                              [ Site : Tous v ]             |
+-----------------------------------------------------------------------------------+
| [ KPI 1 : En cours  ] [ KPI 2 : Critiques  ] [ KPI 3 : Atteints ] [ KPI 4 : Risq.]|
| [ Valeur tabular    ] [ Valeur tabular     ] [ Valeur tabular   ] [ Valeur tab.  ]|
| [ ↗ +12% vs préc.   ] [ ↘ -4% vs préc.     ] [ ↗ +8% vs préc.   ] [ 0% stable    ]|
| [ _/‾‾\_ sparkline  ] [ ‾\_/\_ sparkline   ] [ _/‾‾‾ sparkline  ] [ ___/ spark.  ]|
| (Clic sur chaque carte => drill-down direct vers /tasks pré-filtré)               |
+-----------------------------------------------------------------------------------+
| GRAPHIQUE PRINCIPAL (8 cols)                  | SANTÉ OPÉRATIONNELLE (4 cols)     |
| Volume par Site (BarChart épuré)              | Donut Répartition des Statuts     |
| - Clic sur une barre => /tasks?site=<Site>    | - En cours / Atteint / Retard     |
+-----------------------------------------------+-----------------------------------+
| FLUX « À TRAITER MAINTENANT » (Bruit zéro : urgences & échéances proches)         |
| [ ! Crit. ] [Titre opération]  [Site]  [Échéance]        [ Valider (1 clic) ] [>] |
| [ ! Retard] [Titre opération]  [Site]  [Échéance]        [ Valider (1 clic) ] [>] |
| (Action « Valider » => mise à jour optimiste + Toast Undo 6,5 s)                  |
+-----------------------------------------------------------------------------------+
```

---

### Module 2 — Opérations (`src/pages/Tasks.tsx`)
**Rôle :** Consulter, filtrer, créer et éditer un fort volume d'opérations sans perte de contexte ni scroll horizontal global.

```text
+-----------------------------------------------------------------------------------+
| EN-TÊTE COCKPIT FIGÉ (Sticky)                                                     |
| Opérations (124)                                         [ + Nouvelle opération ] |
+-----------------------------------------------------------------------------------+
| BARRE D'OUTILS UNIFIÉE                                                            |
| [ 🔍 Rechercher (debounce 300ms)... ] [Site v][Statut v][Priorité v][ Colonnes ]  |
| Badges filtres actifs supprimables : [ Site: Oran x ] [ Priorité: Haute x ] [RAZ] |
+-----------------------------------------------------------------------------------+
| TABLEAU DENSE (Scroll horizontal interne uniquement sur les colonnes centrales)   |
| +-----+----------------------+---[ ZONE DÉFILEMENT INTERNE ]---+----------------+ |
| | [ ] | Opération (STICKY L) | Site | Resp. | Statut | Échéance| Actions (STK R)| |
| +-----+----------------------+------+-------+--------+---------+----------------+ |
| | [x] | Audit ligne #4       | Oran | A.Ben | En crs | 24/12   | [Ouvrir >]     | |
| | [ ] | Contrôle presse #2   | Alger| S.Kri | Retard | 19/12   | [Ouvrir >]     | |
| +-----+----------------------+------+-------+--------+---------+----------------+ |
+-----------------------------------------------------------------------------------+
| [BARRE FLOTTANTE ACTIONS GROUPÉES - visible si sélection > 0]                     |
|   [ 3 sélectionnées | Passer en cours | Marquer atteint (Undo) | Exporter CSV | x]|
+-----------------------------------------------------------------------------------+
                                        || Clic sur une ligne
                                        vv
                       +-----------------------------------+
                       | XL FULL-SCREEN MODAL (2 COLONNES) |
                       | - Backdrop flouté & assombri      |
                       | - Contexte liste & scroll intacts |
                       | - Focus trap + Échap empilé       |
                       +-----------------------------------+
```

---

### Module 3 — Flux Kanban (`src/pages/Kanban.tsx`)
**Rôle :** Piloter visuellement l'avancement des dossiers en mode cockpit `100vh` (zéro scroll global), glisser-déposer anti-retour et suivi SLA temps réel.

```text
+-----------------------------------------------------------------------------------+
| ZONE A — BARRE DE COMMANDE COMPACTE (~52px, 1 seule ligne)                        |
| [ 🔍 Rechercher / ] [ Tous | Local Biens | Services | COMEX | Fast-Track ]        |
|                     [ Tous | En retard | < 48h | Bloqué (tiers) ] [+ Nouveau]     |
+-----------------------------------------------------------------------------------+
| ZONE B — 5 COLONNES ÉQUILIBRÉES PLEINE HAUTEUR (flex-1 min-h-0, scroll interne)   |
| +---------------+ +---------------+ +-----------------+ +------------+ +--------+ |
| | En attente  4 | | En cours  !2 7| | Att. tiers /  3 | | Validation | |Clôturé | |
| +---------------+ +---------------+ +-----------------+ +------------+ +--------+ |
| | #REF [COMEX]  | | #REF [Urgent] | | #REF  [COMEX]   | |            | |        | |
| | Titre (2 lig) | | Titre (2 lig) | | Titre (2 lig)   | | Aucun      | | Aucun  | |
| | [===---] 3/7  | | [====--] 4/6  | | [===---] 3/4    | | dossier    | | dossier| |
| | [18h rest.] A | | [Retard 2j] B | | [Pause][Douane]C| |            | |        | |
| +---------------+ +---------------+ +-----------------+ +------------+ +--------+ |
+-----------------------------------------------------------------------------------+
  * Anti-retour strict => Colonnes antérieures grisées + curseur not-allowed + toast
  * Drag -> Clôturé    => ConfirmDialog explicite (action irréversible)
  * Drag En cours<->Bl => Toast Undo (uniquement sur transitions non irréversibles)
  * Clic carte         => XL Full-Screen Modal (`OperationDetailsModal`, z-[70] < Aide z-[115])
```

---

### Module 4 — Calendrier (`src/pages/Calendar.tsx`)
**Rôle :** Piloter en mode cockpit `100vh` (zéro scroll global) les échéances SLA, jalons COMEX et opérations planifiées en vues *Mois / Semaine / Agenda* avec replanification tracée et XL Modals.

```text
+-----------------------------------------------------------------------------------+
| ZONE A — BARRE DE COMMANDE COMPACTE (~52px, 1 seule ligne)                        |
| [<|Aujourd'hui|>] Décembre 2026 [Mois|Semaine|Agenda] [Tous|Local|Srv|COMEX|Fast] |
|                 [Tous|Critiques <48h|En retard|Attente tiers] [+ Nouvelle échéan.]|
+-----------------------------------------------------------------------------------+
| ZONE B — GRILLE PLEINE HAUTEUR (flex-1 min-h-0, 0 scroll global)                  |
|  - Mois    : grille 7 cols proportionnelle (auto-rows-fr), 2-3 pilules SLA + "+N" |
|  - Semaine : 7 colonnes pleine largeur à scroll interne indépendant               |
|  - Agenda  : liste chronologique groupée (70%) + Radar SLA <48h/Retard (30%)      |
|-----------------------------------------------------------------------------------|
| LÉGENDE SLA MINIMALISTE : ● Retard (N) ● <48h (N) ● Tiers (N) ● OK (N) [Op|Jalons]|
+-----------------------------------------------------------------------------------+
  * Raccourci clavier T   => Revenir instantanément à Aujourd'hui
  * Drag & Drop date      => Cohérence SLA + anti-retour strict + trace REPLANIFICATION
  * Clic événement        => XL Full-Screen Modal (`OperationDetailsModal`, z-[70])
  * Clic "+N autres"      => XL Full-Screen Modal (`CalendarDayModal`, 2 cols 65/35)
  * Clic "+ Nouvelle éch."=> XL Full-Screen Modal (`NewTaskModal`, pré-remplie)
```

---

### Module 5 — Analyses (`src/pages/Analysis.tsx`)
**Rôle :** Piloter la performance SLA, comparer les flux métier et diagnostiquer instantanément les goulots d'étranglement en mode cockpit `100vh` (zéro scroll global) avec drill-down en XL Modal et matrices multicritères.

```text
+-----------------------------------------------------------------------------------+
| ZONE A — BARRE DE PILOTAGE & FILTRES (~52px, 1 seule ligne)                       |
| [Analyses|Matrices] [7j|30j|Trim.|Année|Perso.] [Tous|Local|Srv|COMEX|Fast]       |
|                                                 [Domaine v] [Exporter v (CSV/XLS)]|
+-----------------------------------------------------------------------------------+
| ZONE B — BANDEAU KPI DE SYNTHÈSE (5 cartes compactes cliquables, tabular-nums)    |
| [ Dossiers ] [ Respect SLA % ] [ Cycle moy./SLA ] [ Attente tiers ] [ Retards % ] |
+-----------------------------------------------------------------------------------+
| ZONE C — GRILLE ANALYTIQUE 2×2 PLEINE HAUTEUR (flex-1 min-h-0, 0 scroll global)   |
| +--------------------------------------+ +--------------------------------------+ |
| | 1. Respect SLA & Volume dans le temps| | 2. Répartition par flux & délai moy. | |
| |    (Barres empilées SVG strict-CSP)  | |    (Local Biens/Srv/COMEX/Fast-Track)| |
| +--------------------------------------+ +--------------------------------------+ |
| +--------------------------------------+ +--------------------------------------+ |
| | 3. Blocages & attentes tiers         | | 4. Points critiques & micro-étapes   | |
| |    (Fournisseur/Banque/Douane/Valid.)| |    (Tableau sticky + scroll interne) | |
| +--------------------------------------+ +--------------------------------------+ |
+-----------------------------------------------------------------------------------+
  * Clic KPI / barre / flux / cause / ligne => Zone D XL Full-Screen Modal (z-[70])
  * XL Modal : .liquid-scrim backdrop-blur-md, Sticky Header & Footer, tableau
    complet des dossiers + navigation interne « Retour à la liste d'analyse » vers
    fiche & micro-étapes (SmartDrawers, verrouillage sens unique anti-retour).
  * Aide (? Aide z-[115] / HelpCenterModal z-[125]) toujours au-dessus de la modale.
```

---

### Module 6A — Réglages de l’Application (`src/pages/Settings.tsx` & sous-composants)
**Rôle :** Administrer le socle technique, l'infrastructure, la sécurité RBAC et l'identité de la plateforme en mode cockpit `100vh` (Admin uniquement, `modules.admin`).

```text
+-----------------------------------------------------------------------------------+
| BANDEAU COCKPIT COMPACT (1 ligne)                                                 |
| Réglages de l’Application [Administration Système]    [Fonctionnalités & WF ->]   |
+---------------------------+-------------------------------------------------------+
| RAIL GAUCHE (~240px)      | ZONE DROITE PLEINE LARGEUR (flex-1 overflow-y-auto)   |
| [ 🔍 Filtrer section ]    | Zéro scroll global page ; scrollbar interne autonome  |
|                           |                                                       |
| SOCLE & IDENTITÉ          | +---------------------------------------------------+ |
| > Général & Règles SLA    | | En-tête sticky + 1 seul bouton [Enregistrer]        | |
| > Apparence & Rapports PDF| | Cartes / tableaux pleine largeur (grille 2 cols)    | |
| COMPTES, SITES & ALERTES  | | +-------------------------------------------------+ | |
| > Utilisateurs & Rôles    | | | Édition détaillée -> XL Full-Screen Modal       | | |
| > Sites & Infrastructures | | | (w-[95vw] max-w-7xl h-[92vh], .liquid-scrim,    | | |
| > Notifications           | | |  backdrop-blur-md, sticky header/footer,        | | |
| CONNECTEURS TECHNIQUES    | | |  garde modifications non enregistrées, z-[70])  | | |
| > Annuaire AD / LDAP      | | +-------------------------------------------------+ | |
| > Relais SMTP central     | | Détails secondaires / logs -> SmartDrawer           | |
| SÉCURITÉ & AUDIT          | | Changements critiques -> ConfirmDialog + AuditLog   | |
| > Sécurité RBAC & Audit   | +---------------------------------------------------+ |
+---------------------------+-------------------------------------------------------+
```

---

### Module 6B — Réglages des Fonctionnalités & Workflows (`src/pages/WorkflowSettingsPage.tsx`)
**Rôle :** Isoler la configuration métier et opérationnelle en un module autonome de premier niveau (`/workflow-settings`), piloté par ses propres permissions RBAC granulaires (`modules.workflow_settings` + `workflow_settings.view / create / edit / delete`) indépendantes de `modules.admin`.

```text
+-----------------------------------------------------------------------------------+
| BANDEAU COCKPIT COMPACT (1 ligne)                                                 |
| Réglages des Fonctionnalités & Workflows [Configuration Métier] [L·C·M·S]         |
+---------------------------+-------------------------------------------------------+
| RAIL GAUCHE (~240px)      | ZONE DROITE PLEINE LARGEUR (flex-1 overflow-y-auto)   |
| [ 🔍 Filtrer section ]    | Mode cockpit 100vh — zéro scroll page global          |
|                           |                                                       |
| > Unités opérationnelles  | - Table haute densité filtrable (catégorie/type)      |
| > Modèles de workflows    | - Cartes modèles + compteur dossiers actifs + clonage |
| > Critères d’analyses     | - Paramètres globaux + grille pondérée des critères   |
|                           | - Ajout / Édition -> XL Full-Screen Modal 2 colonnes  |
|                           | - Édition modèle en cours d'usage -> ConfirmDialog    |
+---------------------------+-------------------------------------------------------+
  * Aide (? Aide z-[115] / HelpCenterModal z-[125]) toujours au-dessus de toute XL Modal (z-[70])
  * Mode clair exclusif Apple Liquid Glass (aucun toggle dark mode)
```

---

## 2. Spécification des Composants Clés & Matrice des États Interactifs

| Composant | Normal | Survol (`hover`) | Actif / Focus (`focus-visible`) | Chargement (`Skeleton`) | Vide guidé (`Empty`) | Erreur / Action |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **KPI Card (Dashboard)** | Surface `.liquid-glass`, valeur `tabular-nums`, badge tendance + sparkline | Élévation douce (`-translate-y-0.5`), bordure accentuée `150ms` | Anneau focus `ring-2 ring-primary`, clic drill-down vers `/tasks` pré-filtré | Blocs `.animate-pulse` reproduisant valeur + sparkline (zéro saut de mise en page) | Valeur `0`, tendance neutre `0%`, sparkline plate | Repli silencieux sur les données chargées + alerte non bloquante |
| **Cockpit Table (Opérations)** | En-tête `sticky top-0`, 1re colonne `.sticky-col-left`, dernière `.sticky-col-right` | Fond de ligne subtil `bg-accent/40`, mise en avant de l'action `Ouvrir` | Ligne sélectionnée `bg-primary/5`, checkbox active, touche `Entrée` ouvre le tiroir | 6 lignes skeleton alignées sur les colonnes visibles | Icône contextuelle + message explicatif + CTA `Réinitialiser filtres` ou `Créer` | Message d'erreur clair inline avec action `Réessayer` |
| **Bulk Action Bar (Opérations)** | Masquée lorsque `selectedIds.length === 0` | Boutons d'action groupée surlignés, export CSV mis en évidence | Barre flottante fixée en bas d'écran (`animate-in slide-in-from-bottom-4`) | État `disabled` discret pendant la mutation batch | N/A | Toast d'erreur détaillé + conservation de la sélection pour réessai |
| **XL / Full-Screen Modal (`Modal`)** | Fenêtre centrée Liquid Glass sur backdrop flouté et assombri (`.liquid-scrim`), fond figé sans perte de scroll | Boutons d'onglets et fermeture réactifs (`44x44px`) | Focus piégé proprement, pile `Échap` consciente des modales imbriquées | Skeleton de fiche dans la modale | Champs vides avec placeholders constructifs | Validation `onBlur` + messages d'erreur sous chaque champ concerné |
| **Colonne & Carte Kanban** | En-tête sticky (nom + compteur + jauge charge WIP + `+`), carte `<= 5` infos | Bordure carte accentuée, curseur `grab` | Zone de dépôt surlignée (`ring-2 ring-primary/50 bg-primary/5`), mise à jour optimiste | Colonnes skeleton à 3 cartes factices | Encart pointillé « Aucune opération » + bouton `+ Ajouter` | Rollback optimiste automatique si échec API + Toast explicite |
| **Calendrier & XL Modals** | Pilules SLA + `border-l-[3px]` + repère `COMEX`, grille 100vh sans scroll global | Surbrillance créneau vide (`+`), élévation subtile des cartes Semaine/Agenda | Clic pilule -> `OperationDetailsModal` (z-[70]) ; `+N autres` -> `CalendarDayModal` (2 cols) ; drag-drop tracé | Grille calendrier skeleton | Message guidé + CTA `Réinitialiser` / `+ Nouvelle échéance` | Garde SLA & anti-retour avec Toast explicite et retour à la date d'origine |
| **Graphiques Analytiques** | Palette cohérente multi-graphiques, zéro grille lourde, zéro 3D | Tooltip riche `tabular-nums`, curseur discret | Clic sur une série de légende pour la masquer/afficher dynamiquement | Cadre graphique `.animate-pulse` | État vide analytique invitant à élargir la période N / filtres | Fallback tableau de synthèse toujours consultable et exportable |
| **Barre de Sauvegarde & Danger Zone (Réglages)** | Barre masquée si formulaire propre ; Zone de danger isolée en bas en teinte rose douce | Boutons `Annuler` / `Enregistrer` et bouton destructif réactifs | Barre flottante visible dès modification (`isDirty`) ; Danger Zone ouvre `ConfirmDialog` | Spinner intégré au bouton `Enregistrer` (`disabled`) | Résultat vide de recherche interne avec bouton `Effacer la recherche` | Message de validation par champ + Toast erreur non intrusif |
| **Toast Undo Global** | Pilule flottante bas-droite `.liquid-glass-elevated`, durée `6,5 s` avec action `Annuler` | Pause visuelle subtile, surbrillance bouton `Annuler` | Clic `Annuler` restaure immédiatement l'état antérieur et confirme par toast | N/A | N/A | Variante `error` persistante/lisible avec icône d'alerte |

---

## 3. Accessibilité Clavier & Ergonomie Tactile

- **Raccourcis clavier globaux :**
  - `Ctrl+K` / `Cmd+K` : focus instantané sur la recherche globale.
  - `Échap` : ferme la fenêtre modale active (`Modal`, `OperationDetailsModal`, `NewTaskModal`, `ConfirmDialog`, `HelpCenterModal`) ou quitte la visite guidée.
  - `Tab` / `Shift+Tab` / `Entrée` : navigation complète sur la barre latérale, les filtres, les lignes de tableau, les onglets d'analyse et les interrupteurs de réglages.
- **Tailles de cibles :** boutons d'action principaux, contrôles de calendrier, cases à cocher et boutons de fermeture modale dimensionnés à `>= 40x40px` / `44x44px`.
- **Confidentialité à la volée :** le bouton « Œil » (`privacyMode`) de l'en-tête masque instantanément les indicateurs sensibles de manière synchronisée sur l'ensemble des vues.

---

## 4. Normalisation & Gouvernance des Saisies (Front-end + Back-end)

- **Moteur unique partagé (`server/textNormalization.ts` ↔ `src/lib/textNormalization.ts`) :** applique les mêmes lois côté navigateur (au `onBlur` et à la soumission, sans jamais perturber la saisie pendant la frappe) et côté serveur Express (`POST/PUT /api/tasks`, workflows, unités, sites, matrices).
- **Titre de l'opération :** Sentence Case strict (ou Title Case configurable), trim & collapse des espaces, suppression automatique du point final (`.`), filtrage des caractères parasites (`*`, `#`, `@`, emojis, sauts de ligne) via liste blanche métier configurable (`-_/():.,'’°–—`), bornes `5–120` caractères avec compteur discret `tabular-nums`.
- **Description détaillée & textes libres :** Sentence Case intelligent (majuscule en début de texte, après `.`, `!`, `?` et retour à la ligne en respectant `ex.`, `etc.`, `réf.`), préservation des acronymes/codes (`API`, `SLA`, `VPN`, `PDF`, `N°`, codes machines), espace insécable française (`\u00A0`) avant `:`, `;`, `!`, `?` (URL, emails et horaires protégés), bornes `10–3 000` caractères configurables.
- **Anti-Scream Case (> 80 % majuscules hors sigles courts) :** bascule automatique en Sentence Case avec notification discrète « Casse ajustée automatiquement ».
- **Indexation invisible sans accents (`searchTitle` / `searchText`, Migration SQLite v6) :** stockage en minuscules sans accents ni ligatures (`Opération réseau` → `operation reseau`) et recherche insensible aux accents dans tous les modules + `GET /api/tasks?q=`.
- **Détection de doublons non bloquante :** alerte temps réel dans `NewTaskModal` et endpoint RBAC `GET /api/tasks/duplicates`.
- **Administration (`Réglages de l’Application → Normalisation des saisies`) :** tous les seuils, options et la liste blanche sont paramétrables par l'administrateur avec simulateur en direct, audit sécurité (`INPUT_GOVERNANCE_UPDATED`) et synchronisation temps réel SSE.
