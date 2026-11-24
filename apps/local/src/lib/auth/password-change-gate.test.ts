import assert from "node:assert/strict";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
  chmodSync,
  existsSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import bcrypt from "bcryptjs";
import { evaluatePasswordChangeGate } from "./password-change-gate";
import {
  removeUsernameFromPasswordChangeMarker,
  writePasswordChangeMarker,
  parsePasswordChangeMarker,
  readPasswordChangeMarker,
  passwordChangeMarkerPath,
} from "./password-change-marker";
import { isKnownDefaultPassword } from "./default-passwords";
import {
  isUnauthenticatedPublicPath,
  resolveMiddlewareAuthDecision,
} from "@/lib/auth.config";
import { PasswordChangeRequiredError } from "@/lib/session";

describe("default passwords", () => {
  it("recognizes known defaults and rejects others", () => {
    assert.equal(isKnownDefaultPassword("admin123"), true);
    assert.equal(isKnownDefaultPassword("user123"), true);
    assert.equal(isKnownDefaultPassword("Str0ng-Enough!"), false);
  });
});

describe("password-change marker parse/read", () => {
  let dataDir = "";

  before(() => {
    dataDir = mkdtempSync(path.join(tmpdir(), "mes-marker-"));
  });

  after(() => {
    try {
      rmSync(dataDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  });

  it("treats a missing marker as normal authentication", () => {
    const result = readPasswordChangeMarker(dataDir);
    assert.equal(result.status, "missing");
  });

  it("accepts a valid marker and forces only listed usernames", async () => {
    writePasswordChangeMarker(["admin"], dataDir);
    const listed = await evaluatePasswordChangeGate({
      username: "admin",
      plaintextPassword: "NotDefault1!",
      dataDir,
    });
    const other = await evaluatePasswordChangeGate({
      username: "user",
      plaintextPassword: "NotDefault1!",
      dataDir,
    });
    assert.equal(listed.mustChangePassword, true);
    assert.equal(listed.passwordGateError, false);
    assert.equal(other.mustChangePassword, false);
  });

  it("forces change for known default passwords without a marker", async () => {
    const emptyDir = mkdtempSync(path.join(tmpdir(), "mes-marker-empty-"));
    try {
      const gate = await evaluatePasswordChangeGate({
        username: "admin",
        plaintextPassword: "admin123",
        dataDir: emptyDir,
      });
      assert.equal(gate.mustChangePassword, true);
      assert.equal(gate.reason, "known_default_password");
    } finally {
      rmSync(emptyDir, { recursive: true, force: true });
    }
  });

  it("detects default password hashes on refresh without plaintext", async () => {
    const emptyDir = mkdtempSync(path.join(tmpdir(), "mes-marker-hash-"));
    try {
      const hash = await bcrypt.hash("user123", 4);
      const gate = await evaluatePasswordChangeGate({
        username: "user",
        passwordHash: hash,
        dataDir: emptyDir,
      });
      assert.equal(gate.mustChangePassword, true);
      assert.equal(gate.reason, "password_hash_matches_default");
    } finally {
      rmSync(emptyDir, { recursive: true, force: true });
    }
  });

  it("does not block normal accounts with non-default passwords", async () => {
    const emptyDir = mkdtempSync(path.join(tmpdir(), "mes-marker-ok-"));
    try {
      const hash = await bcrypt.hash("UniquePass99!", 4);
      const gate = await evaluatePasswordChangeGate({
        username: "operator",
        plaintextPassword: "UniquePass99!",
        passwordHash: hash,
        dataDir: emptyDir,
      });
      assert.equal(gate.mustChangePassword, false);
      assert.equal(gate.passwordGateError, false);
    } finally {
      rmSync(emptyDir, { recursive: true, force: true });
    }
  });

  it("fails closed on malformed marker JSON", async () => {
    writeFileSync(passwordChangeMarkerPath(dataDir), "{not-json", "utf8");
    const gate = await evaluatePasswordChangeGate({
      username: "anyone",
      plaintextPassword: "UniquePass99!",
      dataDir,
    });
    assert.equal(gate.mustChangePassword, true);
    assert.equal(gate.passwordGateError, true);
    assert.equal(gate.markerStatus, "error");
  });

  it("fails closed on malformed marker shape", () => {
    assert.throws(
      () => parsePasswordChangeMarker(JSON.stringify({ usernames: ["admin"] })),
      /version/,
    );
    assert.throws(
      () =>
        parsePasswordChangeMarker(
          JSON.stringify({ version: 1, usernames: ["admin"], extra: true }),
        ),
      /only/,
    );
  });

  it("fails closed when the marker file is unreadable", async () => {
    if (process.platform === "win32") {
      // ACL lockdown is environment-specific; simulate via a directory path.
      const blocked = path.join(dataDir, "blocked-as-dir");
      mkdirSync(blocked, { recursive: true });
      // Point reader at parent with a file replaced by a directory name collision:
      // write a nested dir named like the marker under a custom data dir.
      const custom = mkdtempSync(path.join(tmpdir(), "mes-marker-dir-"));
      try {
        mkdirSync(passwordChangeMarkerPath(custom), { recursive: true });
        const result = readPasswordChangeMarker(custom);
        assert.equal(result.status, "error");
        const gate = await evaluatePasswordChangeGate({
          username: "admin",
          dataDir: custom,
        });
        assert.equal(gate.passwordGateError, true);
        assert.equal(gate.mustChangePassword, true);
      } finally {
        rmSync(custom, { recursive: true, force: true });
      }
      return;
    }

    const custom = mkdtempSync(path.join(tmpdir(), "mes-marker-perm-"));
    try {
      writePasswordChangeMarker(["admin"], custom);
      const filePath = passwordChangeMarkerPath(custom);
      chmodSync(filePath, 0);
      const result = readPasswordChangeMarker(custom);
      assert.equal(result.status, "error");
      chmodSync(filePath, 0o644);
    } finally {
      try {
        chmodSync(passwordChangeMarkerPath(custom), 0o644);
      } catch {
        // ignore
      }
      rmSync(custom, { recursive: true, force: true });
    }
  });

  it("removes a username and deletes the file when empty", () => {
    const custom = mkdtempSync(path.join(tmpdir(), "mes-marker-rm-"));
    try {
      writePasswordChangeMarker(["admin", "user"], custom);
      const first = removeUsernameFromPasswordChangeMarker("admin", custom);
      assert.equal(first.removed, true);
      assert.equal(first.deletedFile, false);
      const mid = readPasswordChangeMarker(custom);
      assert.equal(mid.status, "ok");
      if (mid.status === "ok") {
        assert.deepEqual(mid.marker.usernames, ["user"]);
      }
      const second = removeUsernameFromPasswordChangeMarker("user", custom);
      assert.equal(second.removed, true);
      assert.equal(second.deletedFile, true);
      assert.equal(existsSync(passwordChangeMarkerPath(custom)), false);
    } finally {
      rmSync(custom, { recursive: true, force: true });
    }
  });

  it("throws when clearing a username from a malformed marker", () => {
    const custom = mkdtempSync(path.join(tmpdir(), "mes-marker-bad-rm-"));
    try {
      writeFileSync(passwordChangeMarkerPath(custom), "nope", "utf8");
      assert.throws(
        () => removeUsernameFromPasswordChangeMarker("admin", custom),
        /malformed|Marker/i,
      );
    } finally {
      rmSync(custom, { recursive: true, force: true });
    }
  });
});

describe("bypass prevention contracts", () => {
  it("keeps device APIs public without a user session", () => {
    assert.equal(isUnauthenticatedPublicPath("/api/devices/identify"), true);
    assert.equal(
      isUnauthenticatedPublicPath("/api/devices/production-count"),
      true,
    );
    assert.equal(isUnauthenticatedPublicPath("/dashboard"), false);
    assert.equal(isUnauthenticatedPublicPath("/change-password"), false);
  });

  it("exposes PasswordChangeRequiredError for requireAuth callers", () => {
    const err = new PasswordChangeRequiredError();
    assert.equal(err.name, "PasswordChangeRequiredError");
  });

  it("authorized callback source redirects flagged users to change-password", () => {
    const source = readFileSync(
      path.join(__dirname, "..", "auth.config.ts"),
      "utf8",
    );
    assert.match(source, /mustChangePassword/);
    assert.match(source, /\/change-password/);
    assert.match(source, /api\/devices/);
    assert.match(source, /applyAuthSessionClaims/);
  });

  it("middleware decision helper still enforces first-login redirects", () => {
    const flagged = { user: { mustChangePassword: true } };
    assert.deepEqual(
      resolveMiddlewareAuthDecision(flagged, "/dashboard"),
      { type: "redirect", pathname: "/change-password" },
    );
    assert.deepEqual(
      resolveMiddlewareAuthDecision(flagged, "/change-password"),
      { type: "allow" },
    );
  });

  it("requireAuth blocks password-change flags while allow helper does not", () => {
    const source = readFileSync(
      path.join(__dirname, "..", "session.ts"),
      "utf8",
    );
    assert.match(source, /PasswordChangeRequiredError/);
    assert.match(source, /requireAuthAllowPasswordChange/);
    assert.match(
      source,
      /mustChangePassword[\s\S]*PasswordChangeRequiredError/,
    );
  });

  it("password change refuses to report success when marker update fails", () => {
    const source = readFileSync(
      path.join(__dirname, "..", "actions", "password-change.actions.ts"),
      "utf8",
    );
    assert.match(source, /removeUsernameFromPasswordChangeMarker/);
    assert.match(source, /recovery marker could not be updated/);
    assert.match(source, /unstable_update/);
  });

  it("JWT refresh re-evaluates the password-change gate", () => {
    const source = readFileSync(
      path.join(__dirname, "..", "auth.ts"),
      "utf8",
    );
    assert.match(source, /evaluatePasswordChangeGate/);
    assert.match(source, /trigger === "update"/);
    assert.match(source, /passwordHash: true/);
    assert.match(source, /mustChangePassword = gate\.mustChangePassword/);
  });
});

