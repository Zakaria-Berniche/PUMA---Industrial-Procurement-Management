# PUMA — Apple Liquid Glass Design System (MASTER)

Source de vérité visuelle et ergonomique pour l'ensemble des modules de PUMA (Plateforme de Pilotage Industriel).

## 1. Hiérarchie des 5 couches optiques (Light & Dark synchronisés)

| Couche | Classe / Token | Rôle | Comportement Light / Dark |
|---|---|---|---|
| **0 — Canvas** | `.liquid-canvas` (`--surface-canvas`) | Fond ambiant de l'application | Halos subtils émeraude/bleu très bas contraste (`#F2F5F9` / `#080C14`) |
| **1 — Chrome** | `.liquid-chrome` (`--sidebar`, `--surface-glass`) | `Sidebar`, `Header`, barres collantes | `blur(24px) saturate(180%)` + filet spéculaire supérieur |
| **2 — Surface** | `.liquid-glass`, `.liquid-surface` | Cartes KPI, tableaux, colonnes Kanban, panneaux Réglages | Verre givré équilibré garantissant WCAG AA ≥ 4.5:1 sur les données |
| **3 — Surélevé** | `.liquid-glass-strong`, `.liquid-modal` | Modales centrées & XL / Full-Screen (`Modal`, `OperationDetailsModal`, `NewTaskModal`), `NotificationsDropdown`, `GlobalSearch`, `SelectContent`, `InfoTooltip` | Verre dense `blur(28px-32px)` + ombre profonde `--shadow-modal` |
| **4 — Focus** | `.liquid-scrim` (`rgba(11,18,32,0.56)` + `blur(14px)`), `.liquid-scrim-strong` | Arrière-plan flouté et assombri de toutes les modales XL, `ConfirmDialog`, `ForcePasswordChangeModal`, `HelpCenterModal` et Visite Guidée Spotlight | Isolation nette du point focal unique sur thème clair |

## 2. Typographie, Contraste & Sécurité CSP

- **Police 100 % locale** : `@fontsource-variable/geist` + pile système Apple (`-apple-system, BlinkMacSystemFont, sans-serif`). **Aucun import externe Google Fonts** (conformité CSP strict `C12`).
- **Chiffres tabulaires** : `.tabular-nums` sur tous les KPI, compteurs, montants, dates et durées SLA.
- **Zéro `<style>` inline dynamique** : toutes les couleurs/positions dynamiques passent par classes utilitaires CSS ou variables sûres.
- **Accessibilité** :
  - Contraste texte ≥ 4.5:1 en modes Clair et Sombre.
  - Cibles tactiles interactives ≥ 40–44px (`min-h-[40px]` / `min-h-[44px]`).
  - Focus clavier visible (`:focus-visible`) sur tous les contrôles.
  - Repli automatique `@media (prefers-reduced-transparency: reduce)` et `@media (prefers-reduced-motion: reduce)`.
  - Zéro emoji en tant qu'icône fonctionnelle (100 % SVG `lucide-react`).

## 3. Système d'Aide & Didactique Intégré (3 Niveaux)

- Point d'entrée unique et constant dans le `Header` (`? Aide`, raccourci `Shift + ?`) conformément à WCAG 2.2 (*Consistent Help*).
- **Niveau 1 — Visite guidée Spotlight** : proposée discrètement à la 1re visite d'une page (mémorisée dans `localStorage`, toujours ignorable via *Passer* / `Échap`), relançable à tout moment depuis `? Aide`.
- **Niveau 2 — Mode Découverte (« Cliquez pour comprendre »)** : synchronisé avec `isLearningMode`, met en évidence les pastilles `InfoTooltip` bleues sur l'écran actif.
- **Niveau 3 — Centre de guides rapides (`HelpCenterModal`)** : XL Modal Liquid Glass 2 colonnes contextuelle par page (`z-[125]`) avec recherche instantanée, fiches pratiques et raccourcis clavier.

## 4. Loi Permanente — Modales XL & Tiroirs Intelligents (`SmartDrawer`)

Référence normative complète dans [AGENTS.md](../../AGENTS.md). Toute modale XL ou vue dense doit respecter :

1. **Dernière information valide uniquement** : aucun historique brut, détail secondaire ni état vide affiché dès l'ouverture ; chaque bloc passe par `<SmartDrawer>` affichant uniquement `title`, `lastStep` et `updatedAt` sur sa ligne fermée.
2. **3 états pilotés par la donnée** :
   - **Dormant** (`!hasChange && !hasAlert`) : fermé, compact (`36px–40px`), `text-xs`, `text-slate-400`, `opacity-70`, aucun gras.
   - **Actif** (`hasChange`) : fermé par défaut, `lastStep` contrasté (`text-sm`, `text-[var(--foreground)]`, `font-medium`), badge discret `Nouveau` / `Voir tout (N)`.
   - **Critique** (`hasAlert`) : ouvert automatiquement ou remonté en tête avec filet coloré discret.
3. **Un seul tiroir lourd (`heavy`) ouvert à la fois** via `<SmartDrawerGroup>`, accompagné de `<SmartDrawerToolbar>` (`Tout replier` / `Déplier actifs`).
4. **Rendu paresseux + marquage « vu »** : ouvrir un tiroir charge `children` et persiste `seenKey → changeFingerprint` dans `seenDrawerVersions` afin qu'il redevienne compact au chargement suivant si rien n'a changé.
5. **Header fixe minimal** : titre, actions globales/export, aide et `X` — zéro duplication dans les tiroirs.
