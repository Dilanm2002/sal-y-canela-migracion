FROM node:22-alpine AS base
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=base /app/node_modules ./node_modules
COPY package*.json ./
COPY src ./src
COPY tsconfig.json ./
# tsx corre TypeScript directo, sin paso de build aparte (igual que en desarrollo)
RUN npm i -g tsx
EXPOSE 3001
CMD ["tsx", "src/app.ts"]
