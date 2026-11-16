# Production client licensing

Technical reference for the **production** SQLite client package (Ed25519-signed,
machine-bound licenses). Vendor day-to-day steps live in [`tools/README.md`](../tools/README.md).

## Production vs demo

| | Production client package | Demo / local demo |
|---|---|---|
| Deliverable | `apps/local/client packages/<Client>/` via `create-client-package.bat` | `tools/demo-launcher`, `apps/demo` |
| License gate | Required (launcher + production server boot) | **None** — no license check |
| Database | Packaged SQLite | Typically MySQL / pnpm dev |
| Customer use | Yes | **Never** ship as the customer app |

## Activation workflow

```text
Client runs tools\fingerprint.bat
        │
        ▼
Vendor runs tools\create-license.bat / issue-license.ts
  (needs licensing/private/signing-key.pem — never shipped)
        │
        ▼
Client places license-key.txt in licenses\ next to launcher.exe
        │
        ▼
launcher.exe → ensureLicense()
  • decode base64 blob → license object
  • verify signature, fingerprint, expiry
  • write licenses\license.json
        │
        ▼
Next server (NODE_ENV=production) → instrumentation → verifyLicenseOrExit()
  • reads LICENSE_FILE_PATH (licenses\license.json)
  • same verify order against baked-in public key
```

Paths relative to the package root (`launcher.exe` directory):

- `licenses/license-public-key.txt` — public key (baked at package time)
- `licenses/license-key.txt` — activation blob (client drops this in)
- `licenses/license.json` — decoded license after successful activation

There is no interactive paste prompt; activation is file-based.

## Machine fingerprint

Implementation: [`src/lib/fingerprint.ts`](../src/lib/fingerprint.ts) (duplicated in `tools/launcher.js` for the packaged launcher).

```text
sha256( machineId + "|" + primaryMac + "|" + platform + "|" + arch )
→ 64-character lowercase hex
```

| Input | Source |
|---|---|
| `machineId` | Linux: `/etc/machine-id`. Windows: `HKLM\SOFTWARE\Microsoft\Cryptography\MachineGuid` via `reg query`. Missing → `""`. |
| `primaryMac` | First lexicographic MAC among non-internal interfaces with MAC ≠ `00:00:00:00:00:00`. No virtual-NIC filter. |
| `platform` / `arch` | `os.platform()` / `os.arch()` (e.g. `win32`, `x64`) |

Issuer lowercases the fingerprint before signing; comparison is exact string equality.

**Operational note:** adding/removing NICs (VPN, USB adapters) can change the fingerprint; the client must re-run `fingerprint.bat` and request a re-issue.

**Do not change** this algorithm without a separately approved migration for all issued licenses.

## License payload and Ed25519 verification

### JSON shape

```json
{
  "payload": {
    "client": "Acme Manufacturing",
    "fingerprint": "<64-char-hex>",
    "issuedAt": "2026-01-15T12:00:00.000Z",
    "expiresAt": "2027-07-07T00:00:00.000Z"
  },
  "signature": "<base64 Ed25519 signature>"
}
```

### Signing (vendor)

[`tools/issue-license.ts`](../tools/issue-license.ts):

1. Build payload with key order `client`, `fingerprint`, `issuedAt`, `expiresAt`
2. `fingerprint` trimmed + lowercased; `expiresAt` from `--expires YYYY-MM-DD` via `new Date(expires).toISOString()` (UTC midnight for date-only inputs)
3. `signature = sign(null, Buffer.from(JSON.stringify(payload)), privateKey)` (Ed25519)
4. Ship `base64(JSON.stringify({ payload, signature }))` as `license-key.txt`

Verification re-runs `JSON.stringify(license.payload)` — **key order and string values must be preserved**.

### Verification order (production)

Shared by `evaluateLicense` / `verifyLicenseOrExit` in [`src/lib/license.ts`](../src/lib/license.ts) and mirrored in `launcher.js`:

1. Shape — `payload` and `signature` present
2. Ed25519 verify against public key
3. Fingerprint equality
4. Expiry — `now > Date.parse(expiresAt)` fails (server uses `Date.now()`)

Public key sources:

- Server: [`src/lib/license-public-key.ts`](../src/lib/license-public-key.ts) (`LICENSE_PUBLIC_KEY_PEM`)
- Launcher: `licenses/license-public-key.txt` extracted at package time from that module

## What ships vs what stays private

| Shipped in client package | Never shipped |
|---|---|
| `licenses/license-public-key.txt` | `licensing/private/signing-key.pem` |
| `tools/fingerprint.bat` | `tools/keygen.ts`, `tools/issue-license.ts`, `create-license.bat` |
| (runtime) `license.json` / optional `license-key.txt` | `licensing/issued/*` |
| | `src/lib/license/__fixtures__/*` (test-only keys) |

Packaging guards reject private PEMs, `signing-key*`, `__fixtures__` trees, and `test-*.pem` / `test-private-key*` in the package output. Only `license-public-key*` is explicitly allowed among key-like names.

## Verification fixtures (developers)

Test-only Ed25519 fixtures live under [`src/lib/license/__fixtures__/`](../src/lib/license/__fixtures__/):

- `valid`, `expired`, `machine-mismatch`, `invalid-signature` license JSON
- `valid.license-key.txt` (activation encoding)
- `test-private-key.pem` / `test-public-key.pem` — **TEST ONLY**, never production

Regenerate:

```bat
pnpm exec tsx tools/generate-license-fixtures.ts
```

Unit tests: `src/lib/license.verify.test.ts` (uses fixtures + `evaluateLicense`; never reads `licensing/private/`).
