FROM node:20-alpine AS builder
WORKDIR /app

# 1) package manifests
COPY package.json package-lock.json ./
COPY apps/max-bot/package.json ./apps/max-bot/

# 2) install deps (workspace)
RUN npm ci

# 3) copy sources + build
COPY . .
RUN npm run build --workspace=apps/max-bot

# --- Production stage ---
FROM node:20-alpine AS runner
WORKDIR /app

COPY --from=builder /app/package.json ./
COPY --from=builder /app/package-lock.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/apps/max-bot/package.json ./apps/max-bot/
COPY --from=builder /app/apps/max-bot/dist ./apps/max-bot/dist

ENV NODE_ENV=production

CMD ["node", "apps/max-bot/dist/index.js"]


