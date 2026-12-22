# Image cho web Kênh người bán của Chợ Mây (Next.js).
# Các biến NEXT_PUBLIC_* trong .env.local được nhúng lúc build: đổi giá trị thì phải build lại.
FROM node:24-alpine AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN NEXT_STANDALONE=1 npm run build

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3003
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
USER node
EXPOSE 3003
CMD ["node", "server.js"]
