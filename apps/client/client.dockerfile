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

# 4. Build Client
RUN npm run build --workspace=packages/shared
RUN npm run build --workspace=apps/client

# --- Serve Stage ---
FROM nginx:alpine
COPY --from=builder /app/dist/public /usr/share/nginx/html
COPY apps/client/nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
