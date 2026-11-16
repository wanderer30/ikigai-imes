import { dockerAvailable } from "./disposable-db";
import { describe, it } from "node:test";
import { defineDlrIdempotencySuite } from "./dlr-idempotency.suite";

if (dockerAvailable()) {
  defineDlrIdempotencySuite("mysql");
} else {
  describe("DLR idempotency on a real engine (mysql)", () => {
    it("requires Docker", { skip: "Docker is not available; MySQL disposable tests skipped" }, () => {});
  });
}
