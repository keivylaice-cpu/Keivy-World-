FROM node:22-slim

WORKDIR /app

COPY package.json ./
RUN npm install --no-audit --no-fund

COPY . .

ENV NODE_ENV=production
RUN npm run build

EXPOSE 8080

CMD ["node", "server.ts"]
