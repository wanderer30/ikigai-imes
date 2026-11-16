# License verification fixtures (TEST ONLY)

These files are **test-only**. They must never be used to license a production
client package and must never be copied into `client packages/`.

- `test-private-key.pem` / `test-public-key.pem` — dedicated Ed25519 pair for fixtures
- Production signing key remains at `licensing/private/signing-key.pem` (gitignored)
- Canonical test fingerprint (64 hex chars): `aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa`

Regenerate after changing payload shape:

```bat
pnpm exec tsx tools/generate-license-fixtures.ts
```
