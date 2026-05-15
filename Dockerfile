# Node + system libs required by Puppeteer/Chromium for whatsapp-web.js
FROM node:20-bookworm-slim

ENV NODE_ENV=production \
    PORT=8080 \
    PUPPETEER_CACHE_DIR=/root/.cache/puppeteer

# System dependencies needed by the Chromium that Puppeteer downloads.
# Without these you get: "libglib-2.0.so.0: cannot open shared object file"
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    fonts-liberation \
    fonts-noto-color-emoji \
    libasound2 \
    libatk-bridge2.0-0 \
    libatk1.0-0 \
    libc6 \
    libcairo2 \
    libcups2 \
    libdbus-1-3 \
    libdrm2 \
    libexpat1 \
    libgbm1 \
    libglib2.0-0 \
    libnspr4 \
    libnss3 \
    libpango-1.0-0 \
    libpangocairo-1.0-0 \
    libx11-6 \
    libx11-xcb1 \
    libxcb1 \
    libxcomposite1 \
    libxdamage1 \
    libxext6 \
    libxfixes3 \
    libxkbcommon0 \
    libxrandr2 \
    libxshmfence1 \
    wget \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package*.json ./
# `npm ci` triggers puppeteer's postinstall, which downloads Chromium into
# PUPPETEER_CACHE_DIR. Use --omit=dev for a smaller image.
RUN npm ci --omit=dev

COPY . .

EXPOSE 8080

CMD ["node", "server.js"]
