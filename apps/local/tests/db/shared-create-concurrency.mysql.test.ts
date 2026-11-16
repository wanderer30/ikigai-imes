import { dockerAvailable } from "./disposable-db";
import { describe, it } from "node:test";
import { defineSharedCreateConcurrencySuite } from "./shared-create-concurrency.suite";

if (dockerAvailable()) {
  defineSharedCreateConcurrencySuite("mysql");
} else {
  describe("concurrent shared-record creation (mysql)", () => {
    it("requires Docker", { skip: "Docker is not available; MySQL disposable tests skipped" }, () => {});
  });
}
