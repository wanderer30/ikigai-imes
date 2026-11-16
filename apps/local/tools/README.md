# Vendor tools

Everything needed to package and license the app for a client lives in this
folder. Client packages receive `fingerprint.bat`, `backup-mes.bat`,
`restore-mes.bat`, and `mes-sqlite-maintenance.cjs` under `tools/` (SQLite
backup/restore — see [`docs/BACKUP_RESTORE.md`](../docs/BACKUP_RESTORE.md)).

**Production vs demo:** `create-client-package.bat` builds the **production
SQLite** client folder under `apps/local/client packages/<Client Name>/`.
That package requires an Ed25519 machine-bound license. Do **not** send
`tools/demo-launcher` or `apps/demo` (MySQL / pnpm dev demos) as the customer
deliverable — those paths have **no** production license gate.

**Technical reference:** payload shape, fingerprint algorithm, verify order,
and test fixtures are documented in [`docs/LICENSING.md`](../docs/LICENSING.md).

Packaging requires **Node.js 22.x** (see `apps/local/.nvmrc`) and the committed
lockfile `tools/client-package-package-lock.json`. The isolated build always
runs **`npm ci`** from that file — there is no `npm install` fallback.

### Generate / refresh the client-package lockfile (Node 22 only)

```bat
REM Use Node 22.x (nvm use 22 / fnm use / etc.)
cd apps\local
node -p "process.versions.node"
REM must print 22.x

pnpm exec tsx tools/generate-client-package-lock.ts
git add tools/client-package-package-lock.json
git commit -m "Add client package npm lock for reproducible npm ci"
```

Then build the production package:

```bat
tools\create-client-package.bat
```

Private PEMs under `licensing/` are excluded; packaging fails if any private
key path or `.env*` file appears in the output.

Run the `.bat` files from this tree (they `cd` to `apps/local` themselves).

## One-time setup

Run once, ever, on your own machine:

```
npm run license:keygen
```

This generates `licensing/private/signing-key.pem` (your secret signing
key — never commit it, never send it to anyone) and writes the matching
public key into `src/lib/license-public-key.ts` (safe to ship — it's baked
into every client package so `launcher.exe` can verify licenses offline).

## Creating a new client

There are two ways to get a client set up, depending on whether you have
remote/on-site access to their machine during onboarding:

- **Self-service** (below) — send them the package, they run
  `fingerprint.bat` themselves and paste in a key you send back. No remote
  access needed, but the client does two small manual steps.
- **Remote setup** (see further down) — you drive the whole thing via
  AnyDesk/TeamViewer/RDP or on-site, and hand them a fully activated app.
  They never see a fingerprint or a key.

### Step 1 — Build their package

Double-click **`create-client-package.bat`**.

You'll be asked for:
- **Client name** (e.g. `Acme Manufacturing`)
- **Intended expiry date** (`YYYY-MM-DD`) — just recorded for now; the
  license itself isn't issued yet (see step 3)

This runs a full isolated production build (several minutes — installs
dependencies, builds Next.js, downloads a portable Node runtime, and packs
`launcher.exe`). When it finishes you'll have:

```
apps/local/client packages/<Client Name>/
  launcher.exe            (client's only entry point — first run + every run after)
  node-runtime/node.exe   (portable Node 22.x — version asserted at pack time)
  app/                    (compiled server, no source code)
  licenses/
    license-public-key.txt  (baked in at package time)
    license-key.txt         (client drops their key in here — see step 4)
    license.json             (created on activation)
  config/
    app-config.json         (launcher runtime config, e.g. hostname slug)
  tools/fingerprint.bat
  client-info.txt         (remembers the client name + intended expiry)
  README.txt              (instructions for the client)
```

Send this whole folder to the client (zip it, USB drive, whatever works).

### Step 2 — Get their machine fingerprint

The client double-clicks `tools\fingerprint.bat` inside the package you
sent them. It prints a long hex string tied to their specific machine.
Have them send that value back to you.

### Step 3 — Issue their license

Double-click **`create-license.bat`**.

You'll be asked for:
- **Client name** — must match what you typed in step 1 exactly; if it
  matches, the expiry date you recorded earlier is offered back to you
  automatically (just press Enter to accept it)
- **Machine fingerprint** — paste the value the client sent you
- **Expiry date** — press Enter to reuse the recorded one, or type a new one

This prints (and saves to `licensing/issued/<client-slug>/license-key.txt`,
already named exactly what `launcher.js` looks for — no renaming needed) a
long base64 license key. **Send the client that file.**

### Step 4 — Client activates

The client drops the `license-key.txt` file you sent them into the
`licenses` folder next to `launcher.exe` (already correctly named — no
renaming), then double-clicks `launcher.exe`. It reads the key from that
file automatically — no typing or pasting into the console window. This
only happens once — from then on `launcher.exe` skips straight to starting
the server (and they can delete `licenses\license-key.txt` afterward if
they like).

## Everyday use: launcher.exe

Clients use the same `launcher.exe` for every launch, first time and every
time after. It starts the server and, once it's actually ready (polled, not
a fixed delay), opens the app in the default browser automatically. A
desktop shortcut to `launcher.exe` works great — tell the client to use
that for day-to-day launches; they never need to type a URL.

### Friendly local hostname instead of localhost

Every package bakes in a hostname slug from the client name (e.g.
`crunchy-manufacturing`, from `config/app-config.json`). If `launcher.exe` is run
elevated (right-click → "Run as administrator") the *first* time, it adds a
loopback entry to the Windows hosts file and the browser opens at
`http://<client-slug>:3000` instead of `http://localhost:3000` — from then
on every run (elevated or not) uses that address automatically.

If the client never runs it elevated, this is entirely skipped and
`localhost:3000` is used instead — no error, no prompt, nothing broken.
It's a nice-to-have, not something to chase down if a client doesn't
bother with it.

### Raspberry Pi LAN discovery (packaged)

`launcher.exe` starts the Next server, which advertises **`_ikigai-mes._tcp`**
(unless `MES_MDNS_DISABLE=1`). The console prints `MES_INSTANCE` and
`/api/devices/identify`. First launch also writes `data\pi-device-token.txt`
(plaintext Bearer for `PI-LINE-01`; SQLite stores only a hash). Copy that
token onto the Pi. The Pi must be on the same LAN; Windows Firewall
needs **TCP 3000** and **UDP 5353**. `MES_URL` on the Pi is still a valid
manual IP override.

## Remote setup (hand over a fully activated app)

Use this when you have remote access to the client's machine (AnyDesk,
TeamViewer, RDP, etc.) or are setting the app up on-site. The client ends up
with the app already running — no fingerprint, no key, no prompts.

The fingerprint still has to be generated **on the client's actual
hardware** — there's no way around that, since it's what locks the license
to their machine. The difference here is that *you* perform every step
while remoted in, instead of the client doing any of it themselves.

1. **Build the package** on your own machine first, same as step 1 above:
   ```
   tools\create-client-package.bat
   ```
   Enter the client name and expiry date. No license is issued yet — that's
   expected.

2. **Get the whole package onto the client's machine.** Remote in, then copy
   `apps\local\client packages\<Client Name>\` over (drag-and-drop through the remote
   session, a shared drive, or a USB stick if you're on-site).

3. **Run `tools\fingerprint.bat` yourself**, while remoted into their
   machine. Note the printed fingerprint value.

4. **Issue the license.** You can do this on your own machine (switch
   windows / disconnect briefly) or from a second terminal if you have one
   open locally:
   ```
   tools\create-license.bat
   ```
   Enter the same client name (so it picks up the expiry you already
   recorded) and paste in the fingerprint from step 3.

5. **Activate it while still remoted in.** Copy the `license-key.txt` file
   `issue-license.ts` just wrote (already correctly named) into the
   `licenses` folder next to `launcher.exe` on the client's machine, then
   double-click `launcher.exe`. Confirm you see
   `Starting application server...` and that `http://localhost:3000` loads
   and login works. Delete `licenses\license-key.txt` afterward if you like.

6. **Disconnect.** The app is fully set up — the client just double-clicks
   `launcher.exe` from now on (make them a desktop shortcut to it while
   you're still connected, since it opens the browser for them too).

Since the license is now already in place (`licenses\license.json` next to
`launcher.exe`), the client will never need to touch `license-key.txt` —
every future launch goes straight to starting the server.

## Renewing or re-issuing a license

- **Renewal (same machine):** run `create-license.bat` again with the same
  client name and fingerprint, and a later expiry date. Send them the new
  `license-key.txt` — they drop it into the `licenses` folder next to
  `launcher.exe` again (delete their existing `licenses\license.json`
  first, or the launcher won't re-check it).
- **New/replacement hardware:** the client re-runs `tools\fingerprint.bat`
  on the new machine and sends you the new value; issue a fresh license
  against that fingerprint the same way as step 3.

## Files in this folder

| File | Purpose |
|---|---|
| `create-client-package.bat` | Builds a new client's `.exe` package |
| `create-license.bat` | Issues a signed license key for a fingerprint |
| `fingerprint.bat` | Ships to the client; prints their machine fingerprint |
| `build-exe.ts` | Logic behind `create-client-package.bat` |
| `issue-license.ts` | Logic behind `create-license.bat` |
| `keygen.ts` | One-time signing keypair generator |
| `fingerprint-cli.ts` | Dev-side fingerprint check (not for clients) |
| `read-intended-expiry.cjs` | Helper: recalls the expiry recorded in step 1 |
| `launcher.js` | Source for `launcher.exe` (packaged by `build-exe.ts`) |

## Administrator password recovery (vendor-only)

Use this only when a client loses the administrator password. **Do not** ship
recovery scripts, temporary credentials, or this procedure inside the client
package. There is no authentication bypass and no master password.

### Marker file

Path (packaged): `<install>/data/require-password-change`  
(`MES_DATA_DIR/require-password-change`; in dev, `MES_DATA_DIR` or `<cwd>/data`)

Exact JSON format (nothing else is accepted):

```json
{
  "version": 1,
  "usernames": ["admin"]
}
```

Semantics:

- **Missing file** → normal authentication (no marker-based force-change).
- **Valid file** → listed usernames must change password before using MES.
- **Present but unreadable/malformed** → fail closed for protected access; fix or remove the file.

### Recovery steps

1. Stop MES completely (`launcher.exe` closed; no leftover `node.exe` for that install).
2. Back up with `tools/backup-mes.bat` (SQLite-only; see [`../docs/BACKUP_RESTORE.md`](../docs/BACKUP_RESTORE.md)).
3. Offline, generate a bcrypt hash with cost factor **12** (same as the app), e.g. a one-off Node snippet using `bcryptjs.hash("TemporaryStrongPass!", 12)`.
4. Update only the target user’s `passwordHash` in the stopped database (or on a copy first). Prefer a strong temporary password that is **not** `admin123` / `user123`.
5. Create `data/require-password-change` with the JSON format above listing that username.
6. Start MES, sign in with the temporary password, and complete the forced password change in the UI.
7. Confirm the username was removed from the marker (file deleted if empty). Remove any notes that contain the temporary password.

Seeded defaults `admin` / `admin123` and `user` / `user123` also force a password change without a marker. New passwords must not equal those defaults.

## Client support logs

Each client package writes operational logs under `logs/` next to `launcher.exe`
(`app.log`, `error.log`, `launcher.log`). When diagnosing a field issue, ask the
client (or collect remotely) for that entire `logs/` folder plus the approximate
time of the failure. See [`../LOGGING.md`](../LOGGING.md) for format and env overrides.

## What this does and doesn't protect against

This raises real friction against casual copying: no readable source ships,
and the app is bound to one machine's hardware fingerprint via a signature
only you can produce. It does **not** stop a technically capable person from
extracting the compiled JavaScript from the package and reverse-engineering
it, or stripping the license check out of it. Treat this as a deterrent
layered on top of your actual license agreement with the client, not as a
substitute for one.
