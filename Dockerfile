# Production image: only runtime dependencies, runs as the non-root "node" user.
FROM node:22-alpine

ENV NODE_ENV=production
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY src ./src
COPY scripts ./scripts

USER node
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:${PORT:-3000}/health/live || exit 1

# exec form: node is PID 1 and receives SIGTERM directly -> graceful shutdown
CMD ["node", "src/server.js"]
