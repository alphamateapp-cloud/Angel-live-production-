# Production Dockerfile for Angel Live (Railway / Cloud Run / Docker)
FROM node:22-bookworm-slim

WORKDIR /app

# Install all dependencies (including build tools & tsx) with clean layer caching
COPY package.json ./
RUN npm install --legacy-peer-deps --no-audit --no-fund

# Copy application source and build the Vite production bundle
COPY . .
RUN npm run build && mkdir -p /app/uploads/gifts

ENV NODE_ENV=production
ENV PORT=3000

EXPOSE 3000

CMD ["./node_modules/.bin/tsx", "server.ts"]
