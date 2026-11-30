# syntax=docker/dockerfile:1
# Task Away production image. Multi-arch (linux/amd64, linux/arm64).

ARG NODE_VERSION=26
ARG PNPM_VERSION=12.21.0

# ---- Build (runs natively on the CI machine; output is platform-independent JS) ----
FROM --platform=$BUILDPLATFORM node:${NODE_VERSION}-alpine AS build
ARG PNPM_VERSION
RUN npm install -g pnpm@${PNPM_VERSION}
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
RUN --mount=type=cache,id=pnpm,target=/root/.local/share/pnpm/store pnpm install --frozen-lockfile
COPY . .
RUN pnpm build

# ---- Production dependencies (runs on the target arch so native prebuilds match) ----
FROM node:${NODE_VERSION}-alpine AS prod-deps
ARG PNPM_VERSION
RUN npm install -g pnpm@${PNPM_VERSION}
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
RUN --mount=type=cache,id=pnpm,target=/root/.local/share/pnpm/store \
    pnpm install --prod --frozen-lockfile --ignore-scripts

# ---- Runtime ----
FROM node:${NODE_VERSION}-alpine AS runtime
LABEL org.opencontainers.image.title="Task Away" \
      org.opencontainers.image.description="Simple, private, self-hosted family task manager" \
      org.opencontainers.image.source="https://github.com/brandalorian-dev/task-away" \
      org.opencontainers.image.licenses="AGPL-3.0-or-later"
ENV NODE_ENV=production \
    PORT=3000 \
    MIGRATIONS_DIR=/app/drizzle \
    NODE_OPTIONS=--max-old-space-size=256
WORKDIR /app
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=build /app/build ./build
COPY package.json ./
COPY drizzle ./drizzle
COPY cli ./cli
COPY docker/task-away /usr/local/bin/task-away
RUN chmod 0755 /usr/local/bin/task-away
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/healthz" >/dev/null || exit 1
CMD ["node", "build"]
