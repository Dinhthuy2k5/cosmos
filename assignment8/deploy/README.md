# Assignment 8 production deployment

The production API is a separate Compose project. MongoDB stays on a private Docker network; Nginx reaches only the API through the existing `iaa_default` network. The browser calls the same HTTPS origin at `/api/v1`, so the local development URL is not baked into the deployed frontend.

## Local configuration

No VM terminal step is required. By default, `deploy.ps1` reads `assignment8/backend/.env`. If you want production credentials separate from local development, create `assignment8/deploy/.env` on this computer from `.env.example` and fill it; the deploy script prefers that file when it exists. Both `.env` paths are ignored by Git.

The script sends only `JWT_SECRET`, `ADMIN_FULL_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` and `SEED_DEMO_PASSWORD` over SCP to the Oracle host configured in `deploy.ps1`. It excludes the local `MONGODB_URI` and other settings, does not print secret values, and removes its temporary `.env.upload` file after transfer. The remote `assignment8/deploy/.env` is updated from the selected local source on every deploy.

## Deploy

From the repository root in PowerShell, run:

```powershell
.\deploy.ps1
```

The root build copies `assignment8/frontend` to `dist/assignment8/frontend`. The deploy script uploads the backend source, Compose config and filtered runtime variables, validates Compose remotely, starts MongoDB/API, then replaces the static build and restarts Nginx. Nginx routes `/api/v1/*` to the private API service and serves `/assignment8/frontend/` without long-lived asset caching.

## Operations

Run on the server from `/home/ubuntu/cosmos-web/assignment8/deploy` if you need to inspect logs:

```bash
docker compose -p assignment8-prod ps
docker compose -p assignment8-prod logs -f api
docker compose -p assignment8-prod logs -f seed
```

To stop only Assignment 8 while retaining the database volume:

```bash
docker compose -p assignment8-prod down
```

Do not add `-v` unless intentionally deleting the production database. The configured URL is `https://cosmos0.duckdns.org/assignment8/frontend/`; verify the active hostname after deployment.
