# syntax=docker/dockerfile:1@sha256:572cebbc2b15e6f84c077742952674889cb63cd5e9b80abdffcbe587b6f19183
FROM node:22-alpine@sha256:2dcba0c1231f6aeb65339ab6c76a46f4c1e5f697de5a48243abdcbf50edbc498 AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
RUN npm run build && npm prune --omit=dev

FROM node:22-alpine@sha256:2dcba0c1231f6aeb65339ab6c76a46f4c1e5f697de5a48243abdcbf50edbc498
WORKDIR /app
ENV NODE_ENV=production
# npm só é necessário no estágio de build. Removê-lo da imagem runtime elimina
# dependências globais não usadas pela API sem afetar o `node dist/server.js`.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx \
    && apk add --no-cache --upgrade busybox busybox-binsh ssl_client \
    && mkdir -p /var/lib/doctorsale/product-files \
    && chown node:node /var/lib/doctorsale/product-files \
    && chmod 700 /var/lib/doctorsale/product-files
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY migrations ./migrations
COPY package.json ./
USER node
EXPOSE 3000
CMD ["node", "dist/server.js"]
