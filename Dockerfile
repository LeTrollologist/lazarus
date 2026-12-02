# ---- build stage -----------------------------------------------------------
FROM node:20-alpine AS build

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts

COPY tsconfig.json ./
COPY src ./src
RUN npm run build

# ---- runtime stage ---------------------------------------------------------
FROM node:20-alpine

WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force

COPY --from=build /app/build ./build
COPY public ./public

RUN mkdir -p /data
VOLUME ["/data"]

EXPOSE 8055

# Bind inside the container so the port is reachable; keep TLS in front of it.
CMD ["node", "build/src/index.js", "--workingdir", "/data", "--host", "0.0.0.0", "--headless"]
