# Guide de Déploiement Docker Sécurisé (DSI)

Ce guide décrit le déploiement de **PUMA Industrial Task Management** en production avec conteneur Node non-privilégié, terminaison TLS 1.2+ via Nginx et base SQLite persistante.

---

## Architecture Durcie (`C21`)

1. **Image `puma-server` (multi-stage `node:22-alpine`)** :
   - Stage `build` : `npm ci`, compilation du frontend Vite (`dist/`) et du backend TypeScript (`dist-server/`), puis `npm prune --omit=dev`.
   - Stage `runtime` : exécution en utilisateur non-root **`USER node`**, système de fichiers en lecture seule (`read_only: true`, `cap_drop: [ALL]`, `no-new-privileges:true`), `HEALTHCHECK` intégré sur `/api/health`, et lancement direct `node dist-server/index.js` (sans `tsx`).
   - Le port `3001` n'est **pas** publié sur l'hôte : seul le réseau interne `puma-internal` y accède.
2. **Reverse-proxy `nginx` (`nginx:1.27-alpine`)** :
   - Redirection forcée HTTP (`80`) → HTTPS (`443`).
   - TLS 1.2 / 1.3 uniquement, HSTS, CSP stricte sans `unsafe-inline` ni `unsafe-eval`, et `proxy_buffering off` sur `/api/stream` (SSE).

---

## Prérequis avant lancement

1. **Créer un fichier `.env` sur le serveur** (hors dépôt Git) avec un `JWT_SECRET` aléatoire d'au moins 32 caractères :

```bash
openssl rand -hex 32
```

Exemple de `.env` :

```env
JWT_SECRET=<votre_cle_64_caracteres_hex>
CONFIG_ENCRYPTION_KEY=<cle_chiffrement_optionnelle_32_caracteres>
ADMIN_EMAIL=admin@grupopuma-dz.com
BIND_ADDR=127.0.0.1
```

2. **Placer le certificat TLS** dans `./certs/server.crt` et `./certs/server.key` (certificat signé par la PKI d'entreprise).
3. **Préparer le dossier SQLite** avec les droits pour l'UID `1000` (`node`) :

```bash
mkdir -p ./database
chown -R 1000:1000 ./database
```

---

## Lancement & Maintenance

```bash
# Construction et démarrage
docker compose up -d --build

# Vérification de l'état et du HEALTHCHECK
docker compose ps
docker logs -f puma_server
```

### Migrations & Sauvegardes (`C18`)

Les migrations versionnées (`schema_migrations`) s'exécutent automatiquement au démarrage dans des transactions SQLite, précédées d'une sauvegarde atomique `VACUUM INTO` dans `./database/backups/`.

Pour exécuter les migrations ou initialiser l'administrateur local manuellement dans le conteneur :

```bash
docker exec -it puma_server node dist-server/migrate_db.js
docker exec -it puma_server node dist-server/seed.js
```

> [!IMPORTANT]
> Les secrets LDAP (`LDAP_BIND_PASSWORD` / `LDAP_BIND_PASSWORD_FILE`) et SMTP (`SMTP_PASS` / `SMTP_PASS_FILE`) peuvent être configurés soit depuis l'interface **Réglages** (chiffrés AES-256-GCM au repos), soit injectés via variables d'environnement / Docker Secrets (prioritaires).
