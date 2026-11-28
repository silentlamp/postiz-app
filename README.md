# MiraiLabs Studio

Internal tool of Mirai Labs to schedule and publish posts to Facebook, Instagram, Threads
and TikTok. It runs at <https://studio.mirailabs.space>.

- Sign in with a Control Plane operator account.
- Plan posts in the calendar, they are published by a background workflow.
- Drive it from agents and scripts through MCP, the CLI or the public API.

How it is set up, deployed and kept in sync with upstream: [FORK.md](FORK.md).

## Layout

| Path | Content |
|---|---|
| `apps/backend` | API (NestJS) |
| `apps/orchestrator` | Background jobs (Temporal) |
| `apps/frontend` | Web app |
| `libraries` | Code shared between them |

pnpm only. `.env.example` lists the configuration.

## License and origin

Based on [Postiz](https://github.com/gitroomhq/postiz-app) by Gitroom, licensed under the
[GNU AGPL-3.0](LICENSE). This fork keeps that license, and its source is published for the
people who use it.
