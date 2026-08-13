FROM node:22-alpine@sha256:c610fcdfb1d5b4740dd70c284ed3cb16bb857e0f7166196e36a5501df7a3aa32 AS build

WORKDIR /workspace

ARG VITE_API_BASE_URL=/api/v1

ENV VITE_API_BASE_URL=${VITE_API_BASE_URL}

RUN corepack enable && corepack prepare pnpm@11.15.1 --activate

COPY frontend/package.json frontend/pnpm-lock.yaml frontend/pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

COPY frontend ./
RUN pnpm build:h5

FROM nginx:1.27-alpine@sha256:65645c7bb6a0661892a8b03b89d0743208a18dd2f3f17a54ef4b76fb8e2f2a10

ARG APP_REVISION=unknown
ARG APP_SOURCE_STATE=unknown

LABEL org.opencontainers.image.revision="${APP_REVISION}" \
      com.youthmemory.source-state="${APP_SOURCE_STATE}"

COPY deploy/nginx/frontend.conf /etc/nginx/conf.d/default.conf
COPY deploy/nginx/amap-disabled.conf /etc/nginx/amap-location.conf
COPY deploy/nginx/render-amap-runtime.sh /docker-entrypoint.d/40-render-amap-runtime.sh
COPY --from=build /workspace/dist/build/h5 /usr/share/nginx/html

EXPOSE 80
