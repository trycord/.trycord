<div align="center">
  <img src="frontend/assets/trycord-assets/app/trycord-app-icon.svg" width="72" alt="Trycord logo">
  <h1>Trycord</h1>
  <p><strong>A place for your community, on a server you can own.</strong></p>
  <p>
    <a href="https://trycord.dev">Try Trycord</a> ·
    <a href="docs/selfhosting.md">Self-host it</a> ·
    <a href="docs/api/README.md">Build with it</a> ·
    <a href="https://github.com/trycord/.trycord/releases">Releases</a>
  </p>
</div>

Trycord is open-source chat for communities. Text channels, threads, DMs and voice rooms live on the same instance, alongside the roles and moderation tools that keep the community running. Join an existing instance or run one under your own domain.

![After Hours, an example community in the Trycord web app](public/media/ember-workspace-preview.webp)

[Mobile preview](public/media/ember-mobile-preview.webp) · [Project roadmap](public/roadmap.html) · [MIT license](LICENSE)

## Quick start

For a local instance from source, use **Node.js 22 LTS (22.13 or newer) or Node.js 24+** and npm. The example configuration uses SQLite and serves the API, public site and web app from one server.

```bash
npm --prefix frontend ci
npm --prefix frontend run build

cd backend
npm ci
cp .env.example .env
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Set `JWT_SECRET` in `backend/.env` to the generated value. Keep the example's SQLite settings for a local trial, or use the [database and deployment guide](docs/selfhosting.md) for a public instance. Then, from `backend/`:

```bash
npm run migrate
npm start
```

Open [localhost:9971/app/](http://localhost:9971/app/) and register an account. To make it an instance administrator, add its username to `ADMIN_USERNAMES` as described in the [self-hosting guide](docs/selfhosting.md).

## Run an instance

| If you want to… | Start here |
|---|---|
| Deploy with Docker, Express, or Nginx | [Self-hosting](docs/selfhosting.md) |
| Configure the instance | [Environment reference](backend/.env.example) |
| Set up voice, video, and relays | [Voice setup](docs/voice.md) |
| Back up or restore your data | [Backups](docs/backups.md) |
| Run multiple instances | [Instances](docs/instances.md) |
| Monitor your instance | [Status monitor](docs/status-monitor.md) |

The unified server serves the bundled app at `/app/` by default, with no mount or client-directory setting needed. The checkout install above builds it into `frontend/dist`; the Docker image includes it. If the build is missing, build it once and restart. Set `TRYCORD_CLIENT_DIR` only for another built directory (relative to `backend/`), or `TRYCORD_APP_MOUNT` to choose another prefix. Rebuild the web app after updating its source.

## Repository

| Path | What it contains |
|---|---|
| [`backend/`](backend/) | REST API, realtime gateway, storage and instance services |
| [`frontend/`](frontend/) | Web app for desktop and mobile browsers |
| [`trycord-desktop/`](trycord-desktop/) | Desktop shell for the web app |
| [`native/`](native/) | Native app source |
| [`public/`](public/) | Public website, developer portal, and legal pages |
| [`sdk/`](sdk/) | Bot and integration tooling |

For development, start with the [API docs](docs/api/README.md), [architecture](docs/architecture.md), and [verification matrix](docs/verification-matrix.md). The [desktop](docs/desktop.md) and [launcher](docs/launcher.md) guides cover packaged clients. Run `npm --prefix frontend test` and `npm --prefix backend test` from the repository root after installing the corresponding dependencies.

## Security and license

Report vulnerabilities privately using [SECURITY.md](SECURITY.md), not a public issue. Trycord is available under the [MIT License](LICENSE).
