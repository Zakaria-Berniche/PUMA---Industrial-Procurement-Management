# ==========================================
# Étape 1 : Construction (Build Frontend + Backend TS -> JS)
# ==========================================
FROM node:20-alpine AS build

RUN apk add --no-cache python3 make g++

WORKDIR /app

# Installation reproductible des dépendances (C21)
COPY package.json package-lock.json ./
RUN npm ci --legacy-peer-deps

# Copie des sources et compilation complète (Frontend Vite + Backend TypeScript)
COPY . .
RUN npm run build && npm run build:server

# Suppression des dépendances de développement pour l'image runtime
RUN npm prune --omit=dev --legacy-peer-deps

# ==========================================
# Étape 2 : Exécution durcie (Runtime non-root)
# ==========================================
FROM node:20-alpine AS runtime

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3001

# Préparation du répertoire SQLite avec propriété dédiée à l'utilisateur non-privilégié node
RUN mkdir -p /app/database && chown -R node:node /app

COPY --from=build --chown=node:node /app/package.json ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --from=build --chown=node:node /app/dist-server ./dist-server

# Exécution strictement non-root (C21)
USER node

EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3001/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

# Exécution du JavaScript compilé (sans tsx / outils de dev)
CMD ["node", "dist-server/index.js"]
