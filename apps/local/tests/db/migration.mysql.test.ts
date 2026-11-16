import { dockerAvailable } from "./disposable-db";
import { describe, it } from "node:test";
import { defineMigrationSuite } from "./migration.suite";

if (dockerAvailable()) {
  defineMigrationSuite("mysql");
} else {
  describe("idempotencyKey migration (mysql)", () => {
    it("requires Docker", { skip: "Docker is not available; MySQL disposable tests skipped" }, () => {});
  });
}
