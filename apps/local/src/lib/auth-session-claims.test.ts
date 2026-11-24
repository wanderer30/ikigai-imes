import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { UserRole } from "@prisma/client";
import type { Session } from "next-auth";
import type { JWT } from "next-auth/jwt";
import { applyAuthSessionClaims } from "@/lib/auth-session-claims";
import {
  resolveMiddlewareAuthDecision,
  sessionRequiresPasswordChange,
} from "@/lib/auth.config";

function baseSession(): Session {
  return {
    expires: "2099-01-01T00:00:00.000Z",
    user: {
      id: "placeholder",
      username: "placeholder",
      role: UserRole.STANDARD_USER,
      name: "Placeholder",
      email: "placeholder",
    },
  };
}

function token(overrides: Partial<JWT> = {}): JWT {
  return {
    id: "user-1",
    username: "admin",
    role: UserRole.ADMIN,
    ...overrides,
  };
}

describe("applyAuthSessionClaims", () => {
  it("does not create an authenticated session when token.id is missing", () => {
    const missingId = token();
    delete (missingId as { id?: string }).id;
    const result = applyAuthSessionClaims(baseSession(), missingId);
    assert.equal(result.user, undefined);
  });

  it("maps mustChangePassword and passwordGateError from the JWT (first login)", () => {
    const result = applyAuthSessionClaims(
      baseSession(),
      token({ mustChangePassword: true, passwordGateError: false }),
    );
    assert.ok(result.user);
    assert.equal(result.user.id, "user-1");
    assert.equal(result.user.username, "admin");
    assert.equal(result.user.role, UserRole.ADMIN);
    assert.equal(result.user.mustChangePassword, true);
    assert.equal(result.user.passwordGateError, false);
  });

  it("clears flags for subsequent login after password change", () => {
    const result = applyAuthSessionClaims(
      baseSession(),
      token({ mustChangePassword: false, passwordGateError: false }),
    );
    assert.ok(result.user);
    assert.equal(result.user.mustChangePassword, false);
    assert.equal(result.user.passwordGateError, false);
  });

  it("treats passwordGateError as a force-change signal", () => {
    const result = applyAuthSessionClaims(
      baseSession(),
      token({ mustChangePassword: false, passwordGateError: true }),
    );
    assert.ok(result.user);
    assert.equal(result.user.passwordGateError, true);
    assert.equal(
      sessionRequiresPasswordChange({ user: result.user }),
      true,
    );
  });
});

describe("resolveMiddlewareAuthDecision (password-change enforcement)", () => {
  const flagged = {
    user: { mustChangePassword: true, passwordGateError: false },
  };
  const unflagged = {
    user: { mustChangePassword: false, passwordGateError: false },
  };

  it("first login: flagged user can access /change-password", () => {
    assert.deepEqual(
      resolveMiddlewareAuthDecision(flagged, "/change-password"),
      { type: "allow" },
    );
  });

  it("first login: flagged user cannot access protected dashboard", () => {
    assert.deepEqual(
      resolveMiddlewareAuthDecision(flagged, "/dashboard"),
      { type: "redirect", pathname: "/change-password" },
    );
  });

  it("after password change: unflagged user can access the dashboard", () => {
    assert.deepEqual(
      resolveMiddlewareAuthDecision(unflagged, "/dashboard"),
      { type: "allow" },
    );
  });

  it("subsequent login: unflagged user is sent from /login to dashboard", () => {
    assert.deepEqual(
      resolveMiddlewareAuthDecision(unflagged, "/login"),
      { type: "redirect", pathname: "/dashboard" },
    );
  });

  it("first login: flagged user is sent from /login to change-password", () => {
    assert.deepEqual(
      resolveMiddlewareAuthDecision(flagged, "/login"),
      { type: "redirect", pathname: "/change-password" },
    );
  });

  it("unflagged user cannot access /change-password", () => {
    assert.deepEqual(
      resolveMiddlewareAuthDecision(unflagged, "/change-password"),
      { type: "redirect", pathname: "/dashboard" },
    );
  });

  it("unauthenticated users are denied protected routes", () => {
    assert.deepEqual(resolveMiddlewareAuthDecision(null, "/dashboard"), {
      type: "deny",
    });
    assert.deepEqual(
      resolveMiddlewareAuthDecision(null, "/change-password"),
      { type: "deny" },
    );
  });
});

describe("edge/node session claim wiring contracts", () => {
  it("auth.config registers an edge session callback using applyAuthSessionClaims", () => {
    const source = readFileSync(
      path.join(__dirname, "auth.config.ts"),
      "utf8",
    );
    assert.match(source, /applyAuthSessionClaims/);
    assert.match(source, /callbacks:\s*\{[\s\S]*session:\s*async/);
    assert.match(source, /resolveMiddlewareAuthDecision/);
    assert.doesNotMatch(source, /from ["']@\/lib\/db["']/);
    assert.doesNotMatch(source, /from ["']node:fs["']/);
    assert.doesNotMatch(source, /evaluatePasswordChangeGate/);
  });

  it("auth.ts reuses applyAuthSessionClaims and keeps Node-only jwt refresh", () => {
    const source = readFileSync(path.join(__dirname, "auth.ts"), "utf8");
    assert.match(source, /applyAuthSessionClaims/);
    assert.match(source, /session:\s*async \(\{ session, token \}\) => applyAuthSessionClaims/);
    assert.match(source, /jwt:\s*async/);
    assert.match(source, /evaluatePasswordChangeGate/);
    assert.match(source, /from ["']@\/lib\/db["']/);
  });
});
