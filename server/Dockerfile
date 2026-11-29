# NagarMitra AI - Express Backend Service
FROM node:20-alpine AS base

WORKDIR /app

# Set production environment defaults
ENV NODE_ENV=production
ENV PORT=5000

# Install production dependencies only
COPY package.json package-lock.json* ./
RUN npm ci --omit=dev --ignore-scripts || npm install --omit=dev --ignore-scripts

# Copy server application code
COPY server/ ./server/

# Ensure persistent evidence storage directory exists with node user ownership
RUN mkdir -p /app/server/storage/evidence && chown -R node:node /app/server/storage

# Run as unprivileged node user
USER node

EXPOSE 5000

# Container liveness check probe
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://localhost:5000/api/health/live || exit 1

CMD ["node", "server/index.js"]
