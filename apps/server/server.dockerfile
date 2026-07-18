FROM node:20-alpine AS builder
WORKDIR /app

# 1. Copy package definitions
COPY package.json package-lock.json ./
COPY apps/server/package.json ./apps/server/
COPY apps/client/package.json ./apps/client/
COPY packages/shared/package.json ./packages/shared/

# 2. Install dependencies
RUN npm ci

# 3. Copy source code
COPY . .

# 4. Build workspace
RUN npm run build --workspace=packages/shared
RUN npm run build --workspace=apps/server

# --- Production Stage ---
FROM node:20-alpine AS runner
WORKDIR /app

# Copy necessary files from builder
COPY --from=builder /app/package.json ./
COPY --from=builder /app/package-lock.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/apps/server/package.json ./apps/server/
COPY --from=builder /app/apps/server/dist ./apps/server/dist
COPY --from=builder /app/apps/server/drizzle ./apps/server/drizzle
COPY --from=builder /app/packages/shared/package.json ./packages/shared/
COPY --from=builder /app/packages/shared/dist ./packages/shared/dist

ENV NODE_ENV=production
EXPOSE 3000

CMD ["node", "apps/server/dist/main.js"]
