# LAN Party Planner: self-contained image. All data lives in the /data volume.
FROM node:24-alpine AS build
WORKDIR /app
RUN npm install -g bun@1
COPY package.json bun.lock bunfig.toml ./
RUN bun install --frozen-lockfile
COPY . .
ENV NITRO_PRESET=node-server
ARG APP_VERSION=dev
ARG APP_COMMIT=local
ENV VITE_APP_VERSION=${APP_VERSION} VITE_APP_COMMIT=${APP_COMMIT}
RUN bun run build

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000 DATA_DIR=/data
COPY --from=build /app/.output ./.output
VOLUME /data
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s \
  CMD wget -q -O /dev/null http://127.0.0.1:3000/auth || exit 1
CMD ["node", ".output/server/index.mjs"]
