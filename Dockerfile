FROM node:22-alpine AS base

WORKDIR /workspace
RUN corepack enable

FROM base AS dependencies

COPY package.json yarn.lock ./
RUN yarn install --frozen-lockfile --non-interactive --ignore-scripts

FROM dependencies AS web

COPY web ./web
COPY api ./api
EXPOSE 3000
CMD ["yarn", "dev:web"]

FROM dependencies AS api

COPY api ./api
EXPOSE 4000
CMD ["yarn", "dev:api"]
