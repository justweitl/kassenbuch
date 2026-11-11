# --- Bauen -----------------------------------------------------------------
FROM node:22-bookworm-slim AS bau
WORKDIR /app
# Werkzeuge, falls better-sqlite3 nicht als Fertigpaket verfügbar ist
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# Nur bauen, ohne Typprüfung: Die läuft bei der Entwicklung (npm run build / npm test).
# Der native TypeScript-Compiler startet nicht auf jeder virtuellen CPU.
RUN npx vite build && npm prune --omit=dev

# --- Ausführen -------------------------------------------------------------
FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3000 \
    KASSENBUCH_DB=/daten/kassenbuch.sqlite
COPY --from=bau /app/package.json ./
COPY --from=bau /app/node_modules ./node_modules
COPY --from=bau /app/dist ./dist
COPY --from=bau /app/server ./server
COPY --from=bau /app/src/domain ./src/domain
RUN mkdir -p /daten && chown node:node /daten
USER node
VOLUME /daten
EXPOSE 3000
CMD ["node", "server/index.ts"]
