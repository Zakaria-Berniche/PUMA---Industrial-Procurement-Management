# PUMA — Architecture Visuelle, Wireframes & Spécifications UI/UX (6 Modules)

> **Système de design :** Apple Liquid Glass (`src/index.css` & `design-system/puma-liquid-glass/MASTER.md`)  
> **Objectif ergonomique :** Confort d'utilisation prolongé, navigation en `<= 2 clics`, zéro scroll horizontal global, continuité de contexte par panneaux tiroirs (*Drawer*), tolérance à l'erreur (*Undo* 6,5 s) et conformité stricte CSP (`style-src 'self'`, zéro style inline).

---

## 0. Socle Transversal (Système & Shell)

- **Grille & Respiration :** Grille d'espacement stricte en base `8px` (`8 / 16 / 24 / 32px`), 25–35 % d'espace respirant, typographie locale `Geist` sans-serif, `tabular-nums` (`.tabular-nums`) sur tous les compteurs, durées, dates, écarts et tableaux.
- **Palette 60-30-10 & Contraste WCAG AA (`>= 4.5:1`) :**
  - Mode clair apaisé : fond `#f4f6f9`, cartes `#fafbfd` (aucun `#ffffff` pur agressif), encre `#111827`, secondaire `#5b6475`.
  - Mode sombre calibré : fond `#0b101b`, cartes `#131b2c` (aucun `#000000` pur), encre `#eef2f7`, secondaire `#9aa6ba`.
  - Accent unique d'action principale : bleu PUMA `#0b66c3` (clair) / `#4da3ff` (sombre) + statuts sémantiques couplés à des icônes (`emerald`, `amber`, `rose`, `violet`).
- **Navigation & Contexte :**
  - Menu latéral persistant (`Sidebar`) repliable + navigation mobile bas d'écran (`>= 44x44px`).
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
                       | TIROIR LATÉRAL (DRAWER DROIT)     |
                       | - Contexte liste & scroll intacts |
                       | - Formulaire 1 champ/ligne        |
                       | - Validation onBlur + Échap       |
                       +-----------------------------------+
```

---

### Module 3 — Flux Kanban (`src/pages/Kanban.tsx`)
**Rôle :** Piloter visuellement l'avancement des statuts avec glisser-déposer fluide et contrôle de charge.

```text
+-----------------------------------------------------------------------------------+
| EN-TÊTE & FILTRES RAPIDES                                                         |
| Flux Kanban           [Site v][Resp. v][Priorité v][Tag v] [Masquer vides] [+ Op] |
+-----------------------------------------------------------------------------------+
| COLONNES HAUTEUR ÉGALE (Défilement vertical indépendant par colonne)              |
| +--------------------+  +--------------------+  +--------------------+            |
| | EN ATTENTE (4) [+] |  | EN COURS   (7) [+] |  | ATTEINT   (12) [+] |  ...       |
| | [====------] WIP   |  | [========--] WIP   |  | [==========] WIP   |  (Sticky)  |
| +--------------------+  +--------------------+  +--------------------+            |
| | +----------------+ |  | +----------------+ |  | +----------------+ |            |
| | | #ID  [Priorité]| |  | | #ID  [Priorité]| |  | | #ID  [Priorité]| |            |
| | | Titre concis   | |  | | Titre concis   | |  | | Titre concis   | |            |
| | | [Éch.]  (Avat.)| |  | | [Éch.]  (Avat.)| |  | | [Éch.]  (Avat.)| |            |
| | +----------------+ |  | +----------------+ |  | +----------------+ |            |
| |                    |  | [Zone dépôt bleue] |  |                    |            |
| | [ + Ajouter ici ]  |  | [ + Ajouter ici ]  |  | [ + Ajouter ici ]  |            |
| +--------------------+  +--------------------+  +--------------------+            |
+-----------------------------------------------------------------------------------+
  * Drag & Drop => Mise à jour optimiste + Toast « Déplacé vers En cours — Annuler »
  * Clic carte  => Tiroir latéral de détail sans quitter le tableau
```

---

### Module 4 — Calendrier (`src/pages/Calendar.tsx`)
**Rôle :** Planifier les échéances sur 4 échelles temporelles avec manipulation directe et zéro surcharge visuelle.

```text
+-----------------------------------------------------------------------------------+
| BARRE DE COMMANDE CALENDRIER                                                      |
| [ < ][ Aujourd'hui ][ > ]  Décembre 2026     [Jour|Semaine|Mois|Planning] [ + Op] |
+--------------------+--------------------------------------------------------------+
| PANNEAU RÉTRACTABLE| VUE PRINCIPALE MULTI-ÉCHELLES                                |
| [◀ Masquer]        | (Jour / Semaine : grille horaire + ligne rouge heure live)   |
|                    | (Mois : grille 7 cols, événements pastel + bordure gauche)   |
|  MINI-CALENDRIER   | (Planning : chronologie groupée par date)                    |
|  L M M J V S D     |                                                              |
|  ... [21] ...      |  +------------------+  +------------------+                  |
|                    |  | 10:00  [|] Audit |  | Clic case vide   |                  |
|  LÉGENDE STATUTS   |  | -------●-- 14:15 |  | => Créer à cette |                  |
|  | En cours        |  |   (Heure live)   |  |    date          |                  |
|  | Critique        |  +------------------+  +------------------+                  |
|  | Atteint         |         | Clic événement                                     |
|                    |         v                                                    |
|  ASTUCE DRAG-DROP  |  +-------------------------------+                           |
|  Glisser pour      |  | POPOVER APERÇU RAPIDE         |                           |
|  replanifier       |  | Titre, statut, site, échéance |                           |
|  (+ Undo 6,5 s)    |  | [ -1j ] [ +1j ] [ Ouvrir -> ] | => Ouvre le Drawer        |
|                    |  +-------------------------------+                           |
+--------------------+--------------------------------------------------------------+
```

---

### Module 5 — Analyses (`src/pages/Analysis.tsx`)
**Rôle :** Transformer les données opérationnelles en décisions comparatives (N vs N-1) et matrices multicritères exportables.

```text
+-----------------------------------------------------------------------------------+
| EN-TÊTE ANALYSES                                                                  |
| [ Onglet: Exploration KPI ] [ Onglet: Matrices de comparaison ]                   |
|                                               [ Exporter CSV ] [ Imprimer / PDF ] |
+-----------------------------------------------------------------------------------+
| BARRE ANALYTIQUE PERSISTANTE                                                      |
| Période N vs N-1 : [ 7j | 30j | 90j ]   [ Site: Tous v ]   [ Priorité: Toutes v ] |
+-----------------------------------------------------------------------------------+
| CARTES D'ÉCARTS COMPARATIFS (Absolu + Relatif en tabular-nums)                    |
| [ Volume N vs N-1 ] [ Taux complétion ] [ Charge critique ] [ Taux respect éch. ] |
| [ 42 (+6 / +16%)  ] [ 78% (+4,2 pts)  ] [ 5 (-2 / -28%)   ] [ 91% (+3,1 pts)    ] |
+-----------------------------------------------------------------------------------+
| GRAPHIQUES ÉPURÉS + LÉGENDES INTERACTIVES (Clic pour masquer/afficher une série)  |
| [ Évolution N vs N-1 (Bar/Area sans grille lourde) ] [ Répartition par Site ]     |
| Légende interactive : [● Période N] [● Période N-1] [● Atteints]                  |
+-----------------------------------------------------------------------------------+
| TABLEAU DE SYNTHÈSE DÉTAILLÉ PAR SITE (tabular-nums)                              |
| Site | Total N | Total N-1 | Écart % | En cours | Atteints | En retard | Taux %   |
+-----------------------------------------------------------------------------------+
```

---

### Module 6 — Réglages (`src/pages/Settings.tsx` & sous-composants)
**Rôle :** Administrer la plateforme (identité, RBAC, AD/LDAP, SMTP, workflows, sauvegardes) sans s'égarer.

```text
+---------------------------+-------------------------------------------------------+
| RAIL DE NAVIGATION INTERNE| ZONE DE CONTENU CENTRÉE (max-w-[780px] pour formul.)  |
| [ 🔍 Rechercher réglage ] | (Pleine largeur auto pour matrices RBAC/Audit/Workflow) |
|                           |                                                       |
| GÉNÉRAL                   | +---------------------------------------------------+ |
| > Entreprise & Identité   | | Carte Paramètre Épurée                            | |
| > Apparence & Tutoriels   | | Titre du réglage                          [Toggle]  | |
|                           | | Description courte (1 ligne) d'impact.            | |
| UTILISATEURS & SÉCURITÉ   | +---------------------------------------------------+ |
| > Utilisateurs & Rôles    |                                                       |
| > Annuaire AD / LDAP      | +---------------------------------------------------+ |
| > Journal d'audit         | | ZONE DE DANGER (Encart rose isolé tout en bas)    | |
|                           | | Réinitialiser préférences locales  [Réinitialiser]  | |
| NOTIFICATIONS & DONNÉES   | | (Exige confirmation explicite via ConfirmDialog)  | |
| > Relais SMTP & Alertes   | +---------------------------------------------------+ |
| > Sites, Statuts & Flux   |                                                       |
| > Sauvegardes & Base      | [BARRE DE SAUVEGARDE FLOTTANTE - si modifications]      |
|                           |  Modifications non enregistrées  [Annuler][Enregistr.]|
+---------------------------+-------------------------------------------------------+
```

---

## 2. Spécification des Composants Clés & Matrice des États Interactifs

| Composant | Normal | Survol (`hover`) | Actif / Focus (`focus-visible`) | Chargement (`Skeleton`) | Vide guidé (`Empty`) | Erreur / Action |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **KPI Card (Dashboard)** | Surface `.liquid-glass`, valeur `tabular-nums`, badge tendance + sparkline | Élévation douce (`-translate-y-0.5`), bordure accentuée `150ms` | Anneau focus `ring-2 ring-primary`, clic drill-down vers `/tasks` pré-filtré | Blocs `.animate-pulse` reproduisant valeur + sparkline (zéro saut de mise en page) | Valeur `0`, tendance neutre `0%`, sparkline plate | Repli silencieux sur les données chargées + alerte non bloquante |
| **Cockpit Table (Opérations)** | En-tête `sticky top-0`, 1re colonne `.sticky-col-left`, dernière `.sticky-col-right` | Fond de ligne subtil `bg-accent/40`, mise en avant de l'action `Ouvrir` | Ligne sélectionnée `bg-primary/5`, checkbox active, touche `Entrée` ouvre le tiroir | 6 lignes skeleton alignées sur les colonnes visibles | Icône contextuelle + message explicatif + CTA `Réinitialiser filtres` ou `Créer` | Message d'erreur clair inline avec action `Réessayer` |
| **Bulk Action Bar (Opérations)** | Masquée lorsque `selectedIds.length === 0` | Boutons d'action groupée surlignés, export CSV mis en évidence | Barre flottante fixée en bas d'écran (`animate-in slide-in-from-bottom-4`) | État `disabled` discret pendant la mutation batch | N/A | Toast d'erreur détaillé + conservation de la sélection pour réessai |
| **Tiroir Latéral (`Drawer`)** | Panneau coulissant à droite, backdrop flouté léger, fond figé sans perte de scroll | Boutons d'onglets et fermeture réactifs (`>= 40x40px`) | Focus piégé proprement, fermeture instantanée à `Échap` | Skeleton de fiche dans le panneau | Champs vides avec placeholders constructifs | Validation `onBlur` + messages d'erreur sous chaque champ concerné |
| **Colonne & Carte Kanban** | En-tête sticky (nom + compteur + jauge charge WIP + `+`), carte `<= 5` infos | Bordure carte accentuée, curseur `grab` | Zone de dépôt surlignée (`ring-2 ring-primary/50 bg-primary/5`), mise à jour optimiste | Colonnes skeleton à 3 cartes factices | Encart pointillé « Aucune opération » + bouton `+ Ajouter` | Rollback optimiste automatique si échec API + Toast explicite |
| **Calendrier & Popover** | Pastel sémantique + `border-l-[3px]`, heure courante matérialisée en Jour/Semaine | Surbrillance créneau vide (« + Créer »), élévation subtile de la pilule | Popover ancré avec `-1j` / `+1j` + `Ouvrir la fiche` (Drawer), drag-drop actif | Grille calendrier skeleton | Message guidé dans la vue Planning + CTA `+ Nouvelle opération` | Toast d'erreur + retour à la date d'origine sur échec API |
| **Graphiques Analytiques** | Palette cohérente multi-graphiques, zéro grille lourde, zéro 3D | Tooltip riche `tabular-nums`, curseur discret | Clic sur une série de légende pour la masquer/afficher dynamiquement | Cadre graphique `.animate-pulse` | État vide analytique invitant à élargir la période N / filtres | Fallback tableau de synthèse toujours consultable et exportable |
| **Barre de Sauvegarde & Danger Zone (Réglages)** | Barre masquée si formulaire propre ; Zone de danger isolée en bas en teinte rose douce | Boutons `Annuler` / `Enregistrer` et bouton destructif réactifs | Barre flottante visible dès modification (`isDirty`) ; Danger Zone ouvre `ConfirmDialog` | Spinner intégré au bouton `Enregistrer` (`disabled`) | Résultat vide de recherche interne avec bouton `Effacer la recherche` | Message de validation par champ + Toast erreur non intrusif |
| **Toast Undo Global** | Pilule flottante bas-droite `.liquid-glass-elevated`, durée `6,5 s` avec action `Annuler` | Pause visuelle subtile, surbrillance bouton `Annuler` | Clic `Annuler` restaure immédiatement l'état antérieur et confirme par toast | N/A | N/A | Variante `error` persistante/lisible avec icône d'alerte |

---

## 3. Accessibilité Clavier & Ergonomie Tactile

- **Raccourcis clavier globaux :**
  - `Ctrl+K` / `Cmd+K` : focus instantané sur la recherche globale.
  - `Échap` : ferme le tiroir latéral (`Drawer`), la modale (`NewTaskModal` / `ConfirmDialog`), le popover Calendrier ou le menu d'aide.
  - `Tab` / `Shift+Tab` / `Entrée` : navigation complète sur la barre latérale, les filtres, les lignes de tableau, les onglets d'analyse et les interrupteurs de réglages.
- **Tailles de cibles :** boutons d'action principaux, contrôles de calendrier, cases à cocher et actions terrain dimensionnés à `>= 40x40px` sur desktop et `>= 44x44px` en vue mobile/terrain (`TerrainView`).
- **Confidentialité à la volée :** le bouton « Œil » (`privacyMode`) de l'en-tête masque instantanément les indicateurs sensibles de manière synchronisée sur l'ensemble des vues.
