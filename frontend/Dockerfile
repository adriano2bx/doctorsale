# syntax=docker/dockerfile:1@sha256:572cebbc2b15e6f84c077742952674889cb63cd5e9b80abdffcbe587b6f19183
FROM node:22-alpine@sha256:2dcba0c1231f6aeb65339ab6c76a46f4c1e5f697de5a48243abdcbf50edbc498 AS build
WORKDIR /app
# Builds are customer-facing by default. Evaluation must be requested explicitly.
ARG DOCTORSALE_WEB_MODE=customer
COPY package.json package-lock.json ./
RUN npm ci
COPY index.html tsconfig.json vite.config.ts ./
COPY src ./src
RUN case "$DOCTORSALE_WEB_MODE" in evaluation|customer) ;; *) echo "DOCTORSALE_WEB_MODE inválido" >&2; exit 1 ;; esac \
    && VITE_DOCTORSALE_DEPLOYMENT_MODE="$DOCTORSALE_WEB_MODE" npm run build

FROM nginx:alpine@sha256:25a0ee122bb000ec1286aa01f6dd34c8e01fb1a2c730e723398c513093cdc2c8
COPY nginx.conf /etc/nginx/nginx.conf
COPY --from=build /app/dist /usr/share/nginx/html
# Diretório de cache do nginx pertence ao usuário 101 (execução sem root).
RUN apk add --no-cache --upgrade \
      busybox=1.37.0-r34 \
      busybox-binsh=1.37.0-r34 \
      ssl_client=1.37.0-r34 \
    && chown -R 101:101 /var/cache/nginx
USER 101
EXPOSE 8080
