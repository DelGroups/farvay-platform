# The same site as on Vercel, for our own server. Build from the repository root:
#   docker build -f apps/web/Dockerfile -t farvay-web .
#   docker run -p 3000:3000 -e SITE_URL=https://your-domain.example -e MAIL_DOMAIN=your-domain.example farvay-web
FROM node:22-alpine AS deps
WORKDIR /repo
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/
RUN npm ci --workspace @farvay/web --include-workspace-root

FROM node:22-alpine AS build
WORKDIR /repo
COPY --from=deps /repo/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build -w @farvay/web

FROM node:22-alpine AS run
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
RUN addgroup -S farvay && adduser -S farvay -G farvay
COPY --from=build --chown=farvay:farvay /repo/apps/web/.next/standalone ./
COPY --from=build --chown=farvay:farvay /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=farvay:farvay /repo/apps/web/public ./apps/web/public
USER farvay
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
