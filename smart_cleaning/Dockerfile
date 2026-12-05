FROM node:24-alpine
WORKDIR /app
COPY config.yaml *.mjs ./
COPY web ./web
CMD ["node", "server.mjs"]
