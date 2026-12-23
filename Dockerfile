FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package*.json ./
RUN npm ci --include=dev
COPY web web
COPY studio.js desk.js client.js server.js playback.js live.js voice.js speech.js models.js install-voices.js neural.js synthesize.js ./
RUN node install-voices.js && npm run build && npm prune --omit=dev
RUN chown -R node:node .voices && chmod 644 package.json *.js && chmod -R a+rX web
USER node
EXPOSE 3000
CMD ["node","server.js"]
