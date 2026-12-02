#!/usr/bin/env bash
set -euo pipefail
mkdir -p "$(dirname "$0")/certs"
openssl req -x509 -nodes -days 365 -newkey rsa:2048 \
  -keyout "$(dirname "$0")/certs/privkey.pem" \
  -out "$(dirname "$0")/certs/fullchain.pem" \
  -subj "/C=US/ST=CA/L=SanFrancisco/O=EnterpriseX/CN=localhost"
echo "Generated self-signed TLS certs in infrastructure/nginx/certs/"
