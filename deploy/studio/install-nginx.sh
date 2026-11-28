#!/usr/bin/env bash
# Run once on the server with sudo: issues the certificate and adds the vhost.
set -Eeuo pipefail

site=studio.mirailabs.space
config="/etc/nginx/sites-available/$site"
enabled="/etc/nginx/sites-enabled/$site"
acme=/var/www/mirai-studio-acme
cert="/etc/letsencrypt/live/$site"

if [[ -e "$config" ]] && ! grep -q '^# Mirai Studio origin$' "$config"; then
    echo "An nginx config already exists at $config" >&2
    exit 1
fi
if [[ -e "$enabled" && "$(readlink -f "$enabled")" != "$config" ]]; then
    echo "A different nginx site is already enabled for $site" >&2
    exit 1
fi

install -d -m 755 "$acme"
if [[ ! -s "$cert/fullchain.pem" ]]; then
    cat > "$config" <<'NGINX'
# Mirai Studio origin
server {
    listen 80;
    server_name studio.mirailabs.space;

    location /.well-known/acme-challenge/ {
        root /var/www/mirai-studio-acme;
    }
    location / {
        return 404;
    }
}
NGINX
    ln -sfn "$config" "$enabled"
    nginx -t
    systemctl reload nginx
    certbot certonly --webroot -w "$acme" --non-interactive --agree-tos -d "$site"
fi

cat > "$config" <<'NGINX'
# Mirai Studio origin
server {
    listen 80;
    server_name studio.mirailabs.space;

    location /.well-known/acme-challenge/ {
        root /var/www/mirai-studio-acme;
    }
    location / {
        return 301 https://$server_name$request_uri;
    }
}
server {
    listen 443 ssl http2;
    server_name studio.mirailabs.space;

    ssl_certificate /etc/letsencrypt/live/studio.mirailabs.space/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/studio.mirailabs.space/privkey.pem;
    include /etc/letsencrypt/options-ssl-nginx.conf;
    ssl_dhparam /etc/letsencrypt/ssl-dhparams.pem;

    # videos
    client_max_body_size 2G;

    location / {
        proxy_pass http://127.0.0.1:4007;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto https;
        # the agent chat and MCP stream their answers
        proxy_buffering off;
        proxy_read_timeout 600s;
    }
}
NGINX
ln -sfn "$config" "$enabled"
nginx -t
systemctl reload nginx
echo "https://$site is proxied to Postiz"
