# Internal fork

MiraiLabs Studio is our internal build of Postiz for publishing to Facebook, Instagram,
Threads and TikTok.

## Branches

| Branch | Use |
|---|---|
| `main` | Mirror of `gitroomhq/postiz-app`. Never commit here. |
| `fork` | Our working branch. Branch from it and open pull requests against it. |

Bring in upstream changes:

```sh
git remote add upstream https://github.com/gitroomhq/postiz-app   # once
git switch main && git pull --ff-only upstream main && git push origin main
git switch fork && git merge main
```

A "deleted by us / modified by them" conflict on a billing or sign-up file is resolved by
keeping it deleted (`git rm <file>`).

## What differs from upstream

- **Sign in:** only with a Control Plane operator account (`CONTROL_PLANE_URL`). No
  registration, password reset or social sign in. The Control Plane tokens stay encrypted
  in Redis, the browser holds a Postiz token that points to them.
- **Team:** everybody joins one organization. Control Plane admins are `SUPERADMIN` there,
  members are `USER`. A disabled or deleted operator loses web access within about a minute.
- **Accounts:** managed in Control Plane. Self-service account deletion is removed. A
  member removed or re-roled inside Postiz is restored at their next sign in, so revoke
  access in Control Plane.
- **Billing:** the Stripe and RevenueCat endpoints and the billing screens are gone. The
  database schema and the subscription services are untouched. Leave `STRIPE_*` unset, which
  is what keeps every plan limit off.

Not covered by Control Plane sign in: the organization's public API key and the OAuth tokens
issued to MCP clients keep working after an operator is disabled. Rotate or revoke them in
Settings when someone leaves.

## Name

The product is called MiraiLabs Studio in everything people read. Internal names stay as
upstream has them (`@gitroom/*`, `postiz` containers, volumes, environment variables, the
Mastra agent id), so upstream merges stay possible. Expect conflicts on renamed strings:
keep the upstream change and put our name back, and check new strings after a merge with
`git grep -w Postiz -- apps libraries`.

## Control Plane setup

- Start with an empty Postiz database. On an existing one, everybody joins its oldest
  organization and email and password accounts can no longer sign in.
- Set `CONTROL_PLANE_URL` on the backend.
- Add the Postiz backend address to `TRUSTED_PROXY_CIDRS` on Control Plane, so its sign
  in rate limit applies per person.
- A temporary operator password has to be changed in the Control Plane console first.

## Connecting the channels

`FRONTEND_URL` and `NEXT_PUBLIC_BACKEND_URL` must be public HTTPS addresses. Each network
needs its own developer app, with the redirect URL
`<FRONTEND_URL>/integrations/social/<provider>`.

| Channel | `<provider>` | Variables |
|---|---|---|
| Facebook Page | `facebook` | `FACEBOOK_APP_ID`, `FACEBOOK_APP_SECRET` |
| Instagram (through a Facebook Page) | `instagram` | `FACEBOOK_APP_ID`, `FACEBOOK_APP_SECRET` |
| Instagram (standalone login) | `instagram-standalone` | `INSTAGRAM_APP_ID`, `INSTAGRAM_APP_SECRET` |
| Threads | `threads` | `THREADS_APP_ID`, `THREADS_APP_SECRET` |
| TikTok | `tiktok` | `TIKTOK_CLIENT_ID`, `TIKTOK_CLIENT_SECRET` |

Per network requirements (app review, permissions, media rules) are in the upstream
documentation: <https://docs.postiz.com/providers>.

## MCP, CLI and public API

All three talk to our server, with a key or a sign in from Settings > Agents / Dev.

- MCP with sign in: `https://studio.mirailabs.space/mcp-oauth-dynamic`. Sign in to Studio in
  the browser first.
- MCP with the API key: `https://studio.mirailabs.space/mcp`, header
  `Authorization: Bearer <key>`.
- CLI (`npm install -g postiz`): set both `POSTIZ_API_URL=https://studio.mirailabs.space/api`
  and `POSTIZ_API_KEY`. Without the URL the CLI sends the key to Postiz Cloud.

Do not use `postiz auth:login` or the "official connector" listings: both belong to Postiz
Cloud, not to this server.

## Deployment

`studio.mirailabs.space`. A push to `fork` runs the **Deploy Studio** workflow: it builds the
image, pushes it to GHCR and releases it over SSH with `deploy/studio/`. A release that fails
its health check or sign in probe is replaced by the previous one.

Repository secrets: `VPS_HOST`, `VPS_USER`, `VPS_DEPLOY_SSH_KEY`, `VPS_SSH_KNOWN_HOSTS`.

On the server, in `~/mirai-studio`:

- `.env` holds the generated secrets and the channel credentials. Back it up: without
  `ENCRYPTION_KEY` every channel has to be connected again. After editing it, run the
  workflow again with a new commit, or `docker compose ... up -d` from `current`.
- Once, for DNS and TLS: `sudo bash ~/mirai-studio/install-nginx.sh`.

Postiz joins the Control Plane compose network and reaches it at `http://control-plane:8090`.
Database migrations are `prisma db push` on start, so a rollback does not undo schema changes.
