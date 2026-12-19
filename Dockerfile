FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package*.json ./
RUN npm ci --include=dev
COPY web web
COPY client.js server.js live.js voice.js ./
RUN npm run build && npm prune --omit=dev
RUN chmod 644 package.json *.js web/*
USER node
EXPOSE 3000
CMD ["node","server.js"]
