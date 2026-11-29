FROM ubuntu:24.04

ENV DEBIAN_FRONTEND=noninteractive
ENV SHELL=/bin/bash

# unzip is required by the Bun installer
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

# Nginx config
COPY nginx.conf /etc/nginx/nginx.conf
COPY nginx-default.conf /etc/nginx/sites-available/default

# Backend
WORKDIR /up/node
COPY node/package.json up/node/bun.lock* ./
RUN bun install --frozen-lockfile
COPY node/ .

# Frontend: build, then remove node_modules in the same layer
WORKDIR /up/react
COPY react/package.json up/react/bun.lock* ./
RUN bun install --frozen-lockfile
COPY react/ .
RUN bun --bun run build && rm -rf node_modules

# Entrypoint
WORKDIR /up
COPY entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh

EXPOSE 80
ENTRYPOINT ["/entrypoint.sh"]
