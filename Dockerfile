FROM node:22-bookworm-slim

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    git \
    bash \
    python3 \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json* bun.lock* ./
RUN npm install

COPY . .
RUN npm run build && npm prune --omit=dev && npm cache clean --force
RUN chmod +x /app/start-local.sh

ENV NODE_ENV=production
ENV PORT=3000
ENV HOST=0.0.0.0
ENV OPENCODE_HOST=127.0.0.1
ENV OPENCODE_PORT=4096
ENV OPENCODE_SERVER_URL=http://127.0.0.1:4096
ENV OPENCODE_AUTO_START=true

EXPOSE 3000 4096

CMD ["bash", "/app/start-local.sh"]
