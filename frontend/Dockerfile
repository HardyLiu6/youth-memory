FROM node:22-alpine@sha256:16e22a550f3863206a3f701448c45f7912c6896a62de43add43bb9c86130c3e2 AS build

WORKDIR /workspace

ARG VITE_API_BASE_URL=/api/v1
ARG VITE_AMAP_WEB_KEY=

ENV VITE_API_BASE_URL=${VITE_API_BASE_URL}
ENV VITE_AMAP_WEB_KEY=${VITE_AMAP_WEB_KEY}

RUN corepack enable && corepack prepare pnpm@11.15.1 --activate

COPY frontend/package.json frontend/pnpm-lock.yaml frontend/pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

COPY frontend ./
RUN pnpm build:h5

FROM nginx:1.27-alpine@sha256:65645c7bb6a0661892a8b03b89d0743208a18dd2f3f17a54ef4b76fb8e2f2a10

COPY deploy/nginx/frontend.conf /etc/nginx/conf.d/default.conf
COPY --from=build /workspace/dist/build/h5 /usr/share/nginx/html

EXPOSE 80
