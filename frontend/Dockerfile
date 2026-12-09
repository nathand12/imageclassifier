# The built frontend, served by nginx. nginx also forwards /api to the backend, so the browser
# sees one origin (the session and CSRF cookies need that). Started by the root
# docker-compose.yaml (service "frontend"); for development use `npm run dev` instead.

# ---- build ----
FROM node:22.23.4-bookworm-slim AS build
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# ---- serve ----
FROM nginx:1.29-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /src/dist /usr/share/nginx/html
EXPOSE 80
