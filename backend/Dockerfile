# Imagen de producción para Render (runtime: docker). Multi-stage: compila con las
# dependencias de desarrollo y copia a la imagen final solo dist + node_modules de producción.
FROM node:24-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci --ignore-scripts
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=3001
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/contracts ./contracts
COPY --from=build /app/public ./public
COPY package.json ./
EXPOSE 3001
USER node
# Render inyecta PORT; main.ts lo lee (por defecto 3001)
CMD ["node", "dist/main"]
