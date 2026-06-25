FROM node:22-alpine AS build

WORKDIR /workspace

ARG VITE_API_BASE_URL=/api/v1
ARG VITE_AMAP_WEB_KEY=

ENV VITE_API_BASE_URL=${VITE_API_BASE_URL}
ENV VITE_AMAP_WEB_KEY=${VITE_AMAP_WEB_KEY}

RUN corepack enable && corepack prepare pnpm@10.15.0 --activate

COPY frontend/package.json frontend/pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

COPY frontend ./
RUN pnpm build:h5

FROM nginx:1.27-alpine

COPY deploy/nginx/frontend.conf /etc/nginx/conf.d/default.conf
COPY --from=build /workspace/dist/build/h5 /usr/share/nginx/html

EXPOSE 80
