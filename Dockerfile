# Multi-stage single-origin production Dockerfile for public HTTPS deployment (Render / Cloud)
FROM node:20-alpine AS web-build
WORKDIR /build/web
COPY web/package*.json ./
RUN npm ci || npm install
COPY web/index.html web/vite.config.js ./
COPY web/public ./public
COPY web/src ./src
RUN npm run build

FROM node:20-alpine AS production
WORKDIR /app
ENV NODE_ENV=production

COPY api/package*.json ./api/
RUN cd ./api && (npm ci --omit=dev || npm install --omit=dev) && npm cache clean --force

COPY api/src ./api/src
COPY --from=web-build /build/web/dist ./web/dist

USER node
WORKDIR /app/api
EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "const p=process.env.PORT||3001;fetch('http://127.0.0.1:'+p+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "src/server.js"]
