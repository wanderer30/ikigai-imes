import { dockerAvailable } from "./disposable-db";
import { describe, it } from "node:test";
import { defineSubmissionServiceSuite } from "./submission-service.suite";

if (dockerAvailable()) {
  defineSubmissionServiceSuite("mysql");
} else {
  describe("submission service on a real engine (mysql)", () => {
    it("requires Docker", { skip: "Docker is not available; MySQL disposable tests skipped" }, () => {});
  });
}
