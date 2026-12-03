# Imagem de produção: um processo Node serve API, socket e o front buildado.

# ---------- 1. Build do front ----------
FROM node:22-alpine AS web
WORKDIR /app/web
COPY web/package.json web/package-lock.json ./
RUN npm ci --no-fund --no-audit
COPY web/ ./
RUN npm run build

# ---------- 2. Dependências do servidor ----------
FROM node:22-alpine AS server-deps
WORKDIR /app/server
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev --no-fund --no-audit

# ---------- 3. Imagem final ----------
FROM node:22-alpine
ENV NODE_ENV=production PORT=4000
WORKDIR /app/server
COPY --from=server-deps /app/server/node_modules ./node_modules
COPY server/package.json ./
COPY server/src ./src
COPY --from=web /app/web/dist /app/web/dist
# O servidor procura o front em ../web/dist e o JSON local em data/ (relativos a /app/server).
RUN mkdir -p data && chown -R node:node /app/server/data
USER node
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD wget -qO- http://127.0.0.1:4000/api/health || exit 1
CMD ["node", "src/index.js"]
