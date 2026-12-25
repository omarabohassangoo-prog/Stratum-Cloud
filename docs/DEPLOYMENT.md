# Production deployment

Stratum Cloud includes a server-side Express API, WebSocket endpoint, and SQLite-backed persistent state. GitHub Pages cannot host the complete application. The repository's GitHub Actions workflow validates changes and publishes a Docker image to GitHub Container Registry (GHCR) after pushes to `main` and version tags (`v*.*.*`).

## Deploy on a VPS

Install Docker Engine and the Docker Compose plugin on the VPS, then clone this repository. Configure the application environment and start the service:

```sh
cp .env.example .env
```

Edit `.env` before starting the application. In particular, set a strong `EMS_HISTORY_KEY` (at least 32 characters) and configure the administrator passcode or complete the first-run administrator setup. Do not commit `.env` or put production secrets in GitHub workflow files.

For a locally built image:

```sh
docker compose up -d --build
```

For the image published by GitHub Actions, authenticate to GHCR if the package is private, then pull and start it:

```sh
docker compose pull
docker compose up -d --no-build
```

The service listens on port `3000`, bound to host loopback (`127.0.0.1`) so it is not directly exposed to the Internet. Forward traffic to it from a host-based TLS-terminating reverse proxy. The Compose file persists the SQLite database, backups, and application storage in named Docker volumes (`ems-data` and `app-storage`). Back up those volumes independently of the container image.

Check service readiness with `curl http://localhost:3000/health`. The container also has a Docker health check. To update, pull the new image and run `docker compose up -d --no-build`.

## GitHub Container Registry

The workflow uses the repository-scoped `GITHUB_TOKEN` to publish images. After the first successful push to `main`, open the published package's settings in GitHub and make it public if the VPS should pull without authentication. Otherwise, authenticate the VPS to `ghcr.io` with a token that has `read:packages`.
