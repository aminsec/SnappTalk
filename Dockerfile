
FROM ubuntu:24.04

ENV DEBIAN_FRONTEND=noninteractive
ENV SHELL=/bin/bash

# Install dependencies
RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    unzip \
    ca-certificates \
    nginx \
    && rm -rf /var/lib/apt/lists/*

# Install Bun
ENV BUN_INSTALL="/root/.bun"
ENV PATH="${BUN_INSTALL}/bin:${PATH}"

RUN curl -fsSL https://bun.sh/install | bash

# Nginx configuration
COPY nginx.conf /etc/nginx/nginx.conf
COPY nginx-default.conf /etc/nginx/sites-available/default

# Backend
WORKDIR /up/node

COPY node/package.json node/bun.lock* ./
RUN bun install --frozen-lockfile

COPY node/ .

# Frontend
WORKDIR /up/react

COPY react/package.json react/bun.lock* ./
RUN bun install --frozen-lockfile

COPY react/ .

RUN bun --bun run build && rm -rf node_modules

# Entrypoint
WORKDIR /up

COPY entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh

EXPOSE 80 443

ENTRYPOINT ["/entrypoint.sh"]

