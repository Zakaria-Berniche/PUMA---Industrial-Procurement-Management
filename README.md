<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://github.com/user-attachments/assets/0aa67016-6eaf-458a-adb2-6e31a0763ed6" />
</div>

# Puma Industrial Task Management (Full-Stack)

Puma est une plateforme professionnelle de gestion de tâches et de supervision géographique conçue pour le secteur industriel.

Cette version inclut une architecture Full-Stack complète avec :
- **Frontend** : React 19, Vite, Zustand.
- **Backend** : Node.js, Express.
- **Database** : SQLite (Persistence réelle).

## Lancement Local

**Prérequis :** Node.js installé.

1.  **Configuration :**
    Copiez `.env.example` vers `.env.local` et définissez un `JWT_SECRET` aléatoire d'au moins 32 caractères.
2.  **Installation :**
    `npm install`
3.  **Initialisation du compte Admin local :**
    `npx tsx server/seed.ts`
4.  **Lancement :**
    `npm run dev`

L'interface sera accessible sur `http://localhost:3000` et l'API sur `http://localhost:3001`.

## Authentification

- Aucun mot de passe par défaut n'est stocké dans le dépôt.
- Le compte administrateur local initial (`ADMIN_EMAIL`, par défaut `admin@grupopuma-dz.com`) est créé via `npx tsx server/seed.ts` (ou au premier démarrage) avec le mot de passe défini dans `ADMIN_INITIAL_PASSWORD` ou un secret généré aléatoirement.

## Documentation

Pour plus de détails, consultez le dossier [documentation/](./documentation/01_introduction.md).


