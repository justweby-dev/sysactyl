FROM node:24-bookworm-slim
WORKDIR /app
RUN mkdir -m 0700 /app/data && touch /app/data/.initialized && chown -R node:node /app/data
COPY export.mjs auth.mjs server.mjs views.mjs nodekit.mjs features.mjs icons.mjs shared.mjs package.json get.sh GUIDE.md ./
COPY native/catalog.json ./native/
COPY pterodactyl-eggs.json LICENSE-PTERODACTYL.md ./
COPY native.mjs monitor.mjs workspace.mjs provisioning.mjs rewards.mjs telemetry.mjs ./
COPY paper/SysactylLive.jar ./paper/
COPY public/ ./public/
ENV SYSACTYL_CONTAINER=1 DATA_DIR=/app/data NODE_ENV=production
USER node
EXPOSE 3030
CMD ["node","server.mjs"]
