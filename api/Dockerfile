# Build context is the REPOSITORY ROOT (so the image can include db/):
#   docker build -f api/Dockerfile -t sozluk-api .

# ---- Stage 1: build. Has dev tools (TypeScript, esbuild), thrown away later.
FROM node:22-alpine AS build
WORKDIR /app
COPY api/package.json api/package-lock.json ./
RUN npm ci
COPY api/ ./
RUN npm run typecheck && npm test && npm run build

# ---- Stage 2: runtime. Only what is needed to run: smaller and safer.
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production \
    DB_DIR=/app/db \
    PORT=8080
COPY api/package.json api/package-lock.json ./
RUN npm ci --omit=dev
COPY --from=build /app/dist ./dist
COPY db ./db
# Do not run as root inside the container
USER node
EXPOSE 8080
CMD ["node", "dist/server.js"]
