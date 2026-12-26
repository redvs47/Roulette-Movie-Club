# syntax=docker/dockerfile:1
# Reel Society server: the API, the website and (in the default "server-captions"
# target) self-hosted captions with whisper.cpp and ffmpeg. Built for x86_64 (Intel/AMD).
# Settings come from .env when the container starts; nothing secret is baked in.
# docker-compose.yml builds it for linux/amd64.

# Debian 13 (trixie): the database driver needs its newer system library (glibc 2.38+)
ARG NODE_IMAGE=node:22-trixie-slim

# ---------- The website ----------
FROM ${NODE_IMAGE} AS web
WORKDIR /src/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund && test -x node_modules/.bin/react-scripts
COPY i18n/ /src/i18n/
COPY frontend/ ./
# Empty: the website talks to the server at its own address
ENV REACT_APP_API_URL=
RUN npm run build

# ---------- whisper.cpp, for captions on video reviews ----------
FROM debian:trixie-slim AS whisper
ARG WHISPER_VERSION=v1.7.6
RUN apt-get update \
 && apt-get install -y --no-install-recommends build-essential cmake git ca-certificates \
 && rm -rf /var/lib/apt/lists/*
RUN git clone --depth 1 --branch "${WHISPER_VERSION}" https://github.com/ggml-org/whisper.cpp /whisper
WORKDIR /whisper
# Tuned for the CPU it is built on. Building on another machine? Add -DGGML_NATIVE=OFF.
RUN cmake -B build -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF -DWHISPER_BUILD_TESTS=OFF -DWHISPER_BUILD_EXAMPLES=ON \
 && cmake --build build -j"$(nproc)" --target whisper-cli \
 && cp build/bin/whisper-cli /usr/local/bin/whisper-cli

# ---------- The server, without captions ----------
FROM ${NODE_IMAGE} AS server
WORKDIR /app/backend
COPY backend/package.json backend/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY backend/ ./
COPY --from=web /src/frontend/build /app/web
ENV NODE_ENV=production \
    PORT=3001 \
    WEB_DIR=/app/web \
    DB_PATH=/data/reel-society.db \
    UPLOAD_DIR=/data/uploads \
    BACKUP_DIR=/backups \
    FORCE_HTTPS=true \
    TRUST_PROXY=1
RUN mkdir -p /data /backups && chown -R node:node /data /backups
USER node
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3001/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"
CMD ["node", "server.js"]

# ---------- The server with captions (the default in docker-compose.yml) ----------
FROM server AS server-captions
USER root
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg libgomp1 \
 && rm -rf /var/lib/apt/lists/*
COPY --from=whisper /usr/local/bin/whisper-cli /usr/local/bin/whisper-cli
# The model file lives on the server in ./models (see the README), not in the image
ENV WHISPER_CMD=/usr/local/bin/whisper-cli \
    WHISPER_MODEL=/models/ggml-small.bin
USER node
