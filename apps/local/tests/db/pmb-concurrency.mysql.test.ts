import { dockerAvailable } from "./disposable-db";
import { describe, it } from "node:test";
import { definePmbConcurrencySuite } from "./pmb-concurrency.suite";

if (dockerAvailable()) {
  definePmbConcurrencySuite("mysql");
} else {
  describe("PMB and Pi concurrency on a real engine (mysql)", () => {
    it("requires Docker", { skip: "Docker is not available; MySQL disposable tests skipped" }, () => {});
  });
}
