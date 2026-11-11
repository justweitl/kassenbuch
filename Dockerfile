# syntax=docker/dockerfile:1

# --- Oberfläche bauen --------------------------------------------------------
# Läuft immer auf der Plattform des Build-Rechners (BUILDPLATFORM). Die Bau-Werkzeuge
# (Vite/Rolldown) brauchen eine CPU mit AVX und werden für Zielplattformen nicht emuliert.
FROM --platform=$BUILDPLATFORM node:22-bookworm-slim AS oberflaeche
WORKDIR /app
COPY package.json package-lock.json ./
# Ohne Installationsskripte: Der SQLite-Treiber wird hier nicht gebraucht (nur in der Laufzeit-Stufe)
RUN npm ci --ignore-scripts
COPY . .
RUN npx vite build

# --- Laufzeit-Abhängigkeiten für die Zielplattform ---------------------------
FROM node:22-bookworm-slim AS abhaengigkeiten
WORKDIR /app
# Werkzeuge, falls better-sqlite3 nicht als Fertigpaket verfügbar ist
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# --- Ausführen ---------------------------------------------------------------
# Braucht keine besonderen CPU-Befehle (läuft auch auf älteren oder virtuellen CPUs)
FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3000 \
    KASSENBUCH_DB=/daten/kassenbuch.sqlite
COPY package.json ./
COPY --from=abhaengigkeiten /app/node_modules ./node_modules
COPY --from=oberflaeche /app/dist ./dist
COPY server ./server
COPY src/domain ./src/domain
RUN mkdir -p /daten && chown node:node /daten
USER node
VOLUME /daten
EXPOSE 3000
CMD ["node", "server/index.ts"]
