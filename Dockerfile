FROM node:22-alpine AS builder
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm install --registry https://registry.npmmirror.com
COPY . .
RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3800 \
    HOST=0.0.0.0 \
    DESKFLOW_DATA=/app/data
RUN apk add --no-cache openssh-client
COPY package.json package-lock.json* ./
RUN npm install --registry https://registry.npmmirror.com --omit=dev
COPY --from=builder /app/dist ./dist
COPY server ./server
COPY src/workbench-china-holidays.json ./src/workbench-china-holidays.json
COPY scripts ./scripts
COPY config ./config
RUN mkdir -p /app/data
EXPOSE 3800
VOLUME ["/app/data"]
CMD ["node", "server/index.mjs"]
