# Fertig gebautes Spiel (deploy.sh legt dist/, server/ und map/ daneben); auf dem Server wird nichts übersetzt.
FROM node:22-alpine
WORKDIR /app
COPY dist dist
COPY map public/map
COPY server server
ENV NODE_ENV=production PORT=8080 DATA_DIR=/data TRUST_PROXY=1 NUR_MIT_EINLADUNG=1
USER 10001:10001
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD wget -qO /dev/null http://127.0.0.1:8080/ || exit 1
CMD ["node", "--max-old-space-size=200", "server/main.mjs"]
