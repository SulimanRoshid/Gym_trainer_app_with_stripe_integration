#!/usr/bin/env bash
# Runs a command with the Cloudflare token from Infisical, e.g. scripts/cf.sh npx wrangler tail
export INFISICAL_API_URL=https://eu.infisical.com/api
exec infisical secrets-manager run --projectId 38212fdf-96a0-40b8-b0d8-4a8cad77a713 --env dev --silent -- bash -c 'export CLOUDFLARE_API_TOKEN="$(printf %s "$api_token" | tr -d "[:space:]")"; unset api_token api_key; exec mise x node@26.15.1 -- "$@"' _ "$@"
