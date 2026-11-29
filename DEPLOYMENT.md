# Deploying ZenLink

## Short answer

Use **Render** (free web service, Docker runtime). **Vercel is not suitable**:
ZenLink needs a long-running Python process, real C++ subprocesses,
Server-Sent Events and a writable runtime directory. Vercel's static/serverless
model cannot provide those. The same Docker image also works on Fly.io or
Railway.

> Why Docker on Render: the native Python runtime has a read-only system
> filesystem, so `apt-get` fails when installing `build-essential`, `cmake` and
> `libsodium-dev`. The Docker build has full control over the image.

## Want to run it locally instead?

Clone the GitHub repository and follow the instructions published with it:

```sh
git clone https://github.com/destined07/ZenLink.git && cd ZenLink
```

<https://github.com/destined07/ZenLink> → [STARTUP.md](STARTUP.md) has the full
build, test and launch sequence. The running site also shows it under
**Engineering Lab → Setup from source**. The live demo is
<https://zenlink-28go.onrender.com>.

## Render (recommended)

1. Push the repository to GitHub (already done at
   `https://github.com/destined07/ZenLink.git`).
2. Open <https://dashboard.render.com> → **New** → **Blueprint** → connect the
   ZenLink repo. Render reads [render.yaml](render.yaml), which sets
   `runtime: docker` and points at the root [Dockerfile](Dockerfile).
3. The Docker build installs the OS packages, compiles the C++ engine into
   `build/`, installs `api/requirements.txt`, and runs `npm ci && npm run build`
   so `web/dist/` is ready to serve. This replaces the failed
   native-Python `apt-get` build step.
4. The container starts with `python scripts/run_api.py`. Render supplies
   `PORT`; the app reads it when `ZENLINK_PORT` is unset.
5. The app automatically trusts Render's injected `RENDER_EXTERNAL_HOSTNAME`
   when `ZENLINK_ALLOW_PUBLIC=1`, so the site works even if you skip the manual
   env edit. The blueprint also pins the current host:
   - `ZENLINK_PUBLIC_HOSTS=zenlink-28go.onrender.com`
   - `ZENLINK_ALLOWED_ORIGINS=https://zenlink-28go.onrender.com`

   If you recreate the service and get a different URL, either update both
   values in the Render dashboard or rely on `RENDER_EXTERNAL_HOSTNAME`.
6. Open the assigned URL. `/api/health` needs no token. The page injects the
   launch token into the served HTML, so the UI works immediately; direct API
   calls need `X-ZenLink-Token` or `?token=`. You can read the generated token
   from the Render startup logs, or set `ZENLINK_API_TOKEN` yourself.

Environment variables are documented in [.env.example](.env.example). For
local development, leave `ZENLINK_ALLOW_PUBLIC=0` and use the defaults.

## What the public opt-in changes

By default the API is local-only: it binds to loopback and rejects foreign
`Host`/`Origin` headers. On a hosted service you must set
`ZENLINK_ALLOW_PUBLIC=1`. Only then will `scripts/run_api.py` accept
`ZENLINK_HOST=0.0.0.0`. The exact
public host and origin come from `ZENLINK_PUBLIC_HOSTS` /
`ZENLINK_ALLOWED_ORIGINS`, and on Render the injected
`RENDER_EXTERNAL_HOSTNAME` (plus `https://<hostname>`) is allowed
automatically. All other API security rules (token, path confinement, upload
limits) remain in force.

Treat a public deployment as a demo: the token is injected into every served
page, so any visitor can use the API through the UI. Do not expose it as a
private transfer service.

## Free-tier limits

- Free instances sleep after 15 idle minutes; the first request after inactivity
  can take about a minute, and SSE streams spanning a sleep will drop.
- Runtime files under `api/runtime/` are ephemeral. Uploads, received files,
  traces and transfer history disappear when the instance restarts or spins down.
- CPU/memory limits make the full 50 MiB benchmark matrix impractical. The UI
  benchmark uses the fixed configuration but should be treated as a smoke run.
- Receivers and managed senders still target loopback; cross-device receiving
  is not enabled. Remote sends remain sender-only and unverified.

## Other platforms

- **Fly.io / Railway:** deploy the root Dockerfile and set the same public
  opt-in variables, with your assigned domain as host and origin.
- **Local only + public URL without code changes:** run the API locally and put
  it behind a tunnel (for example Cloudflare Tunnel). Keep
  `ZENLINK_ALLOW_PUBLIC=0`, but note the built-in Host check will reject the
  tunnel hostname unless you add it to `ZENLINK_PUBLIC_HOSTS` with the opt-in.
