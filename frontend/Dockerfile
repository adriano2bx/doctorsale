# syntax=docker/dockerfile:1
FROM node:22-alpine AS build
WORKDIR /app
ARG DOCTORSALE_WEB_MODE=evaluation
COPY package.json package-lock.json ./
RUN npm ci
COPY index.html tsconfig.json vite.config.ts ./
COPY src ./src
RUN case "$DOCTORSALE_WEB_MODE" in evaluation|customer) ;; *) echo "DOCTORSALE_WEB_MODE inválido" >&2; exit 1 ;; esac \
    && VITE_DOCTORSALE_DEPLOYMENT_MODE="$DOCTORSALE_WEB_MODE" npm run build

FROM nginx:alpine
COPY nginx.conf /etc/nginx/nginx.conf
COPY --from=build /app/dist /usr/share/nginx/html
# Diretório de cache do nginx pertence ao usuário 101 (execução sem root).
RUN chown -R 101:101 /var/cache/nginx
USER 101
EXPOSE 8080
