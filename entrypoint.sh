#!/bin/bash
set -e

nginx

cd /up/node
if [ -f "src/.env" ]; then
  exec bun --preload ./shim.js --env-file=src/.env src/index.ts
else
  exec bun --preload ./shim.js src/index.ts
fi
