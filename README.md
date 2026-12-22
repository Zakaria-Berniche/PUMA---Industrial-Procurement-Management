<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://github.com/user-attachments/assets/0aa67016-6eaf-458a-adb2-6e31a0763ed6" />
</div>

# PUMA — Industrial Procurement Management

PUMA est une plateforme full-stack sécurisée de pilotage industriel, de gestion des achats locaux, des dossiers COMEX et de supervision multi-sites conçue pour **Grupopuma** (usines, carrières, showrooms et dépôts).

## Architecture & Fonctionnalités

- **Frontend** : React 19, TypeScript, Vite, Tailwind CSS v4, Zustand, architecture **Modales XL & `SmartDrawer`** (Liquid Glass).
- **Backend** : Node.js 20+, Express, Helmet, Rate Limiting, JWT, Bcrypt, SSE temps réel, RBAC granulaire et journal d'audit sécurité.
- **Base de données** : SQLite (`better-sqlite3` en mode WAL, migrations versionnées et sauvegardes automatiques).
- **Modules métiers** : Pilotage & KPIs SLA/COMEX, Kanban, Opérations & formulaires dynamiques (9 catégories), Calendrier, Analyses & drilldowns, Workflows Achats/COMEX, Gouvernance de saisie, KYC Fournisseurs, Budgets/Contrats, Délégations DOA/Intérim, Intégrations LDAP / SMTP / ERP.

## Lancement Local

**Prérequis :** Node.js 20+ installé.

1. **Configuration :**
   Copiez `.env.example` vers `.env.local` et définissez un `JWT_SECRET` aléatoire d'au moins 32 caractères.
2. **Installation :**
   ```bash
   npm install
   ```
3. **Initialisation du compte Admin local :**
   ```bash
   npx tsx server/seed.ts
   ```
4. **Lancement (frontend + backend) :**
   ```bash
   npm run dev
   ```

L'interface est accessible sur `http://localhost:3000` et l'API sur `http://localhost:3001`.

## Authentification & Sécurité

- Aucun mot de passe par défaut n'est stocké dans le dépôt.
- Le compte administrateur local initial (`ADMIN_EMAIL`, par défaut `admin@grupopuma-dz.com`) est créé via `npx tsx server/seed.ts` (ou au premier démarrage) avec `ADMIN_INITIAL_PASSWORD` ou un secret généré aléatoirement.
- Les secrets configurés via l'interface (LDAP, SMTP, ERP) sont chiffrés au repos (`AES-256-GCM`).

## Qualité, Tests & CI/CD

```bash
npm run lint                         # ESLint + vérification TypeScript (tsc --noEmit)
npm run test                         # Suite Vitest (15 fichiers, 86 tests Backend + Frontend)
npm run build && npm run build:server # Builds de production Frontend (Vite) et Backend (TS)
```

Le workflow GitHub Actions (`.github/workflows/ci.yml`) exécute automatiquement sur `main` :
- `npm ci`, `npm run lint`, `npm run test`, `npm run build && npm run build:server` et `npm audit --omit=dev --audit-level=high` ;
- scan de secrets **Gitleaks** sur l'historique complet ;
- build de l'image **Docker** durcie (multi-stage, non-root `node`) et scan **Trivy**.

## Déploiement Docker & Documentation

- Déploiement production sécurisé (Docker + Nginx TLS) : [documentation/06_docker.md](./documentation/06_docker.md)
- Documentation complète : [documentation/01_introduction.md](./documentation/01_introduction.md)
- Règles UI/UX du projet : [AGENTS.md](./AGENTS.md)



