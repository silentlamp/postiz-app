#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

root="$HOME/mirai-studio"
compose_source="${1:?compose source path required}"
image="${2:?Postiz image required}"

[[ "$image" =~ ^ghcr\.io/silentlamp/postiz-app:sha-[0-9a-f]{40}$ ]]

mkdir -p "$root/releases"
exec 9>"$root/release.lock"
flock -w 900 9

# generated once and kept: losing ENCRYPTION_KEY means reconnecting every channel
touch "$root/.env"
ensure() {
    grep -q "^$1=" "$root/.env" || printf '%s=%s\n' "$1" "$2" >> "$root/.env"
}
ensure POSTGRES_PASSWORD "$(openssl rand -hex 32)"
ensure TEMPORAL_POSTGRES_PASSWORD "$(openssl rand -hex 32)"
ensure JWT_SECRET "$(openssl rand -hex 48)"
ensure ENCRYPTION_KEY "$(openssl rand -base64 32)"

candidate="$(mktemp -d "$root/releases/release.XXXXXXXX")"
cp "$compose_source" "$candidate/compose.yml"
printf 'POSTIZ_IMAGE=%s\nSTUDIO_ENV_FILE=%s\n' "$image" "$root/.env" > "$candidate/images.env"

compose() {
    local release="$1"
    shift
    docker compose --project-name mirai-studio --project-directory "$root" \
        --env-file "$root/.env" --env-file "$release/images.env" \
        -f "$release/compose.yml" "$@"
}

# a wrong password proves the whole path: nginx, backend and Control Plane
smoke() {
    local body
    body="$(curl --silent --show-error --max-time 20 \
        -H 'Content-Type: application/json' \
        --data '{"email":"deploy-probe@example.invalid","password":"invalid-deploy-probe-password","provider":"LOCAL","providerToken":""}' \
        http://127.0.0.1:4007/api/auth/login)"
    echo "Sign in probe answered: $body"
    [[ "$body" == "Invalid email or password" ]]
}

previous="$(readlink -f "$root/current" || true)"

compose "$candidate" config --quiet
docker image inspect "$image" >/dev/null

if ! compose "$candidate" up -d --wait --wait-timeout 600 || ! smoke; then
    compose "$candidate" ps >&2
    compose "$candidate" logs --tail 80 postiz >&2
    # the application logs are inside the container, in pm2
    compose "$candidate" exec -T postiz pm2 logs --nostream --lines 60 >&2 || true
    if [[ -f "$previous/compose.yml" ]]; then
        echo "Restoring the previously active release" >&2
        compose "$previous" up -d --wait --wait-timeout 600
    else
        compose "$candidate" stop postiz
    fi
    exit 1
fi

ln -sfn "$candidate" "$root/current.new"
mv -Tf "$root/current.new" "$root/current"
compose "$candidate" ps

# the images are large, keep the live one and the one before it
keep="$image"
if [[ -f "$previous/images.env" ]]; then
    keep+=" $(sed -n 's/^POSTIZ_IMAGE=//p' "$previous/images.env")"
fi
for old in $(docker image ls --format '{{.Repository}}:{{.Tag}}' ghcr.io/silentlamp/postiz-app); do
    [[ " $keep " == *" $old "* ]] || docker image rm "$old" || true
done
