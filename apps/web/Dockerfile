# The same site as on Vercel, for our own server. Build from the repository root:
#   docker build -f apps/web/Dockerfile --build-arg SITE_URL=https://your-domain.example --build-arg MAIL_DOMAIN=your-domain.example -t farvay-web .
#   docker run -p 3000:3000 -e SITE_URL=https://your-domain.example -e MAIL_DOMAIN=your-domain.example farvay-web
# Most pages are built once, so the site address and mail domain must be given when building (build args) as well as
# when running (for the API and emails). Without them the pages point to http://localhost:3000 and name no email.
FROM node:22-alpine AS deps
WORKDIR /repo
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/
RUN npm ci --workspace @farvay/web --include-workspace-root

FROM node:22-alpine AS build
WORKDIR /repo
COPY --from=deps /repo/node_modules ./node_modules
COPY . .
ARG SITE_URL
ARG MAIL_DOMAIN
ENV NEXT_TELEMETRY_DISABLED=1 SITE_URL=${SITE_URL} MAIL_DOMAIN=${MAIL_DOMAIN}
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
