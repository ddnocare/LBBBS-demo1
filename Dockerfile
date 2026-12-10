FROM node:22.11.0-alpine

WORKDIR /app
COPY . .

ENV NODE_ENV=production \
    NODE_OPTIONS=--experimental-sqlite \
    PORT=9124 \
    HOST=0.0.0.0 \
    LB_DB_PATH=/data/lbbbs.sqlite \
    LB_BACKUP_DIR=/data/backups

RUN mkdir -p /data/backups

EXPOSE 9124

CMD ["node", "server/index.js"]
