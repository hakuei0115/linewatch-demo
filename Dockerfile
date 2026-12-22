FROM node:22-bookworm-slim AS dependencies
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev --no-fund --no-audit

FROM node:22-bookworm-slim AS api
WORKDIR /app
ENV NODE_ENV=production
COPY --from=dependencies /app/node_modules ./node_modules
COPY server ./server
USER node
CMD ["node","server/http.mjs"]

FROM node:22-bookworm-slim AS device
WORKDIR /app
COPY server/model.mjs server/device.mjs ./server/
USER node
CMD ["node","server/device.mjs"]

FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci --no-fund --no-audit
COPY src ./src
COPY index.html tsconfig.json vite.config.ts ./
RUN npm run build

FROM nginxinc/nginx-unprivileged:stable-alpine AS web
COPY deploy/web.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html