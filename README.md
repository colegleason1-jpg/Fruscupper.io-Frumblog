# Frumscupper Dispatches

The public research journal for Frumscupper, with a deterministic Theta-0 workbench, a vector sprite studio, and the FRUM utility ledger.

## Run locally

The recovery build was tested with Node 24 and Bun 1.4.5. Install the locked dependencies, then start the development server.

```sh
bun install --frozen-lockfile
npm run dev
```

Open `http://localhost:3000`. The development server offers a local checkout sandbox when Stripe credentials are unset. The production server disables purchases when Stripe is unconfigured.

## Check the release

```sh
npm run lint
npm test
npm run build
npm start
```

The build produces the public site in `dist/` and the Express entry point in `build/server.mjs`. The five source dispatches and the fifteen sprite definitions live in `src/data/`. The December 1 edition reconstructs the preview from the surviving renderer, photographs and public source material.

## Stage the service

Run a single Express instance with a persistent disk. Set `DATA_DIR` to its mount path so published edits, accounts, chain history and the signing identity survive a redeploy. The local default is `./data/`. Set the admin credentials, `SESSION_SECRET` and `APP_URL` in the host environment. See `.env.example` for optional integrations.

Use `/api/health` for the service health check. The included Cloudflare Worker reads `/api/watchdog`. Configure the same optional `WATCHDOG_SECRET` on the origin and the Worker. The in-app **Deploy Guide** covers staging and domain verification. [Render persistent disks](https://render.com/docs/disks) · [Cloudflare DNS on Render](https://render.com/docs/configure-cloudflare-dns)
