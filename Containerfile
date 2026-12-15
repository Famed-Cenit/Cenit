# Node 24 LTS security release; immutable multi-platform digest verified on 2026-12-01.
FROM docker.io/library/node:24.22.3-bookworm-slim@sha256:dc26ae92c9fb15cf6b1d63e20f0944b2efe0f115b20e00be48fb23fceb061c54 AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/contracts/package.json packages/contracts/package.json
RUN node -e "if(require('./package.json').packageManager !== 'npm@11.19.0') process.exit(1)" \
    && npm install --global npm@11.19.0 && npm ci

FROM dependencies AS build
ARG CENIT_BASE_PATH=/
ENV CENIT_BASE_PATH=$CENIT_BASE_PATH
COPY . .
RUN npm run build \
    && test -f apps/api/dist/server.js \
    && test -f apps/web/dist/index.html \
    && test -f dist/operations/db/seeds/load-academic.js \
    && test -f dist/operations/db/import/cli-argos-staging.js \
    && test -f db/migrations/meta/_journal.json

FROM dependencies AS production-dependencies
RUN npm prune --omit=dev --ignore-scripts

FROM docker.io/library/node:24.22.3-bookworm-slim@sha256:dc26ae92c9fb15cf6b1d63e20f0944b2efe0f115b20e00be48fb23fceb061c54 AS runtime
ARG VCS_REF
ARG CENIT_BASE_PATH=/
LABEL org.opencontainers.image.source="https://github.com/Famed-Cenit/Cenit" \
      org.opencontainers.image.revision=$VCS_REF
WORKDIR /app
COPY --from=production-dependencies --chown=1000:1000 /app/ /app/
COPY --from=build --chown=1000:1000 /app/apps/api/dist/ apps/api/dist/
# Plantillas de los formularios oficiales (Personal y Bienes).
COPY --from=build --chown=1000:1000 /app/apps/api/assets apps/api/assets
COPY --from=build --chown=1000:1000 /app/apps/web/dist/ apps/web/dist/
COPY --from=build --chown=1000:1000 /app/packages/contracts/dist/ packages/contracts/dist/
COPY --from=build --chown=1000:1000 /app/db/migrations/ db/migrations/
COPY --from=build --chown=1000:1000 /app/deploy/migrate.cjs deploy/migrate.cjs
COPY --from=build --chown=1000:1000 /app/deploy/import-nutrition-staging.sh deploy/import-nutrition-staging.sh
COPY --from=build --chown=1000:1000 ["/app/deploy/scripts/argos_archive.py", "/app/deploy/scripts/extract_argos.py", "/app/deploy/scripts/review_argos_options.py", "/app/deploy/scripts/review_argos_prerequisites.py", "/app/deploy/scripts/prepare_nutrition_import.py", "deploy/scripts/"]
COPY --from=build --chown=1000:1000 /app/dist/operations/ operations/
COPY --from=build --chown=1000:1000 /app/catalogs/academic/nutricion-diagrama-r2.json catalogs/academic/nutricion-diagrama-r2.json
COPY --from=build --chown=1000:1000 ["/app/Docs/Foto prerequisitos Nutricion.jpeg", "Docs/Foto prerequisitos Nutricion.jpeg"]
COPY --from=build --chown=1000:1000 /app/Docs/COTEJO-CATALOGO-ACADEMICO.md Docs/COTEJO-CATALOGO-ACADEMICO.md
ENV NODE_ENV=production APP_ENV=demo HOST=0.0.0.0 PORT=3000 CENIT_BASE_PATH=$CENIT_BASE_PATH
USER 1000:1000
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=5s --start-period=30s --retries=6 \
  CMD node -e "fetch('http://127.0.0.1:3000/health/ready',{signal:AbortSignal.timeout(4000)}).then(async r=>process.exit(r.ok&&(await r.json()).status==='ready'?0:1)).catch(()=>process.exit(1))"
CMD ["node", "apps/api/dist/server.js"]
