# syntax=docker/dockerfile:1

# One image serves both halves of the app: NestJS under /api, and the built SPA
# on every other path. They must share an origin — see the note in
# apps/api/src/main.ts for why.

FROM node:20-bookworm-slim AS base
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
RUN corepack enable
WORKDIR /app

FROM base AS build
# pnpm asks for confirmation before purging a modules directory, and in a
# non-TTY build that prompt is answered by nobody: the --prod install below
# silently does nothing. CI=true makes every pnpm prompt take its default.
ENV CI=true
# argon2 is a native addon and there is no musl prebuild worth betting on.
# That is why this is bookworm-slim rather than alpine, and why the toolchain
# is installed here and nowhere else.
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 make g++ \
 && rm -rf /var/lib/apt/lists/*

# Manifests first. This layer is rebuilt only when a dependency actually
# changes, so an ordinary code edit skips the install completely.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile

COPY packages/shared packages/shared
COPY apps/api apps/api
COPY apps/web apps/web

# shared goes first, and it emits BOTH builds: NestJS reads the CommonJS one,
# Vite reads the ESM one. Building only one of them fails the other side at
# runtime rather than at build time — the worst possible place to find out.
RUN pnpm --filter @benhai/shared build \
 && pnpm --filter @benhai/api build \
 && pnpm --filter @benhai/web build

# Drop devDependencies in place. argon2 keeps the binary it just compiled, so
# the runtime stage needs no compiler at all.
RUN pnpm install --frozen-lockfile --prod

FROM base AS runtime
ENV NODE_ENV=production
# Copied whole and in one piece: pnpm's node_modules is a web of symlinks into
# .pnpm/, and cherry-picking directories out of it breaks every one of them.
COPY --from=build /app /app
WORKDIR /app/apps/api
# Cloud Run replaces this with its own PORT. The default just keeps a plain
# `docker run` usable without arguments.
ENV PORT=8080
EXPOSE 8080
# Seed dev data (idempotent/additive) then start. Migrations run inside the API
# on boot (migrationsRun). timeout guards against the seed's DB pool lingering.
CMD ["sh", "-c", "timeout 60 node dist/scripts/seed-dev.js || true; exec node dist/main.js"]
