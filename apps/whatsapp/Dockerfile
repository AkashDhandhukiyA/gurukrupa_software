# Always-on 24/7 Baileys WhatsApp microservice container
# Build from repository root: docker build -f apps/whatsapp/Dockerfile .
FROM node:22-slim

RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates git && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Copy root metadata (referenced by file:../.. in apps/whatsapp/package.json) and logo for PDF invoices
COPY package.json ./package.json
COPY apps/web/public/logo.jpg ./apps/web/public/logo.jpg

# Install WhatsApp service dependencies
COPY apps/whatsapp/package.json apps/whatsapp/package-lock.json ./apps/whatsapp/
WORKDIR /app/apps/whatsapp
RUN npm install --omit=dev

# Copy service source code
COPY apps/whatsapp/src ./src

ENV NODE_ENV=production
ENV PORT=3001
ENV AUTH_DIR=/data/auth_info

RUN mkdir -p /data/auth_info
EXPOSE 3001

CMD ["node", "src/server.js"]
