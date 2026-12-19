# syntax=docker/dockerfile:1
FROM node:22-trixie-slim@sha256:8aab0e10f343ab58893adc2250a47ec2bd1d3bf0d255e2d971a3045abbaea4e1 AS build
ENV PNPM_HOME=/opt/pnpm
ENV PATH=/opt/pnpm:$PATH
WORKDIR /work
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates openssl \
    && rm -rf /var/lib/apt/lists/* \
    && npm install --global --no-audit --no-fund pnpm@9.15.4
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/config/package.json packages/config/package.json
COPY packages/shared/package.json packages/shared/package.json
COPY packages/ui/package.json packages/ui/package.json
RUN pnpm install --frozen-lockfile
COPY . .
ENV VITE_API_BASE_URL=/api
RUN pnpm --dir apps/api exec prisma generate && pnpm build

FROM build AS api-distribution
RUN pnpm --filter @smartstudy-ai/api deploy --prod --ignore-scripts /out/api \
    && cp -a apps/api/dist apps/api/prisma /out/api/ \
    && cd /out/api && node node_modules/prisma/build/index.js generate
COPY scripts/operator-access.mjs /out/api/operator-access.mjs

FROM gcr.io/distroless/nodejs22-debian13:nonroot@sha256:985b7a195968208e02e7af9713e0941b395b71a0cc861f218991076a73a28533 AS api
WORKDIR /app
ENV NODE_ENV=production
ENV PATH=/nodejs/bin:$PATH
ENTRYPOINT []
COPY --from=api-distribution --chown=65532:65532 /out/api/ ./
USER 65532:65532
EXPOSE 5000
HEALTHCHECK --interval=10s --timeout=3s --start-period=10s CMD ["node","-e","fetch('http://127.0.0.1:'+ (process.env.PORT || 5000) +'/api/ready').then(r=>{process.exitCode=r.ok?0:1},()=>{process.exitCode=1})"]
CMD ["node","dist/index.js"]

FROM cgr.dev/chainguard/wolfi-base@sha256:08fde33c72c0d405d41a7176291e445d12572ce9adc8fe494aa0be6e92f826a5 AS web
RUN printf '%s\n' https://packages.wolfi.dev/os > /etc/apk/repositories \
    && apk upgrade --no-cache \
    && apk add --no-cache nginx-mainline=1.31.11-r0 curl=8.24.0-r0
COPY deploy/nginx/nginx.conf /etc/nginx/nginx.conf
USER 101:101
COPY --from=build /work/apps/web/dist/ /usr/share/nginx/html/
COPY deploy/nginx/production.conf /etc/nginx/conf.d/default.conf
COPY deploy/nginx/site.fragment.conf /etc/nginx/site.fragment.conf
EXPOSE 8443
HEALTHCHECK --interval=10s --timeout=3s --start-period=5s CMD ["curl","--fail","--silent","--insecure","--output","/dev/null","https://127.0.0.1:8443/healthz"]

CMD ["nginx","-g","daemon off;"]

FROM api AS pilot
COPY --from=build --chown=65532:65532 /work/apps/web/dist/ /app/public/
ENV DEPLOYMENT_MODE=pilot
ENV BIND_HOST=0.0.0.0
