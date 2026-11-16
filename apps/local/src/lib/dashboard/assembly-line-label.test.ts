import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  canonicalProductionLineKey,
  counterLineText,
  dashboardLineLabel,
} from "./assembly-line-label";

describe("canonicalProductionLineKey", () => {
  it("collapses numeric, LINE N, and Assembly Line N variants", () => {
    assert.equal(canonicalProductionLineKey("1"), "1");
    assert.equal(canonicalProductionLineKey("LINE 1"), "1");
    assert.equal(canonicalProductionLineKey("Assembly Line 1"), "1");
    assert.equal(canonicalProductionLineKey("assembly line 2"), "2");
    assert.equal(canonicalProductionLineKey(" line 3 "), "3");
  });

  it("leaves unrelated codes and the default null line alone", () => {
    assert.equal(canonicalProductionLineKey(null), null);
    assert.equal(canonicalProductionLineKey("L1"), "L1");
    assert.equal(canonicalProductionLineKey("LINE-AH4"), "LINE-AH4");
    assert.equal(canonicalProductionLineKey("LINE AH4"), "LINE AH4");
  });
});

describe("dashboardLineLabel", () => {
  it("maps a null or blank key to Assembly Line 1", () => {
    assert.equal(dashboardLineLabel(null), "Assembly Line 1");
    assert.equal(dashboardLineLabel(undefined), "Assembly Line 1");
    assert.equal(dashboardLineLabel(" "), "Assembly Line 1");
    assert.equal(dashboardLineLabel("   "), "Assembly Line 1");
  });

  it("maps numeric keys to sequential assembly line names", () => {
    assert.equal(dashboardLineLabel("2"), "Assembly Line 2");
    assert.equal(dashboardLineLabel(" 3 "), "Assembly Line 3");
    assert.equal(dashboardLineLabel("10"), "Assembly Line 10");
    assert.equal(dashboardLineLabel("LINE 1"), "Assembly Line 1");
    assert.equal(dashboardLineLabel("Assembly Line 1"), "Assembly Line 1");
  });

  it("leaves non-numeric keys unchanged", () => {
    assert.equal(dashboardLineLabel("L1"), "L1");
    assert.equal(dashboardLineLabel("LINE-AH4"), "LINE-AH4");
  });

  it("keeps the null line as Default line when key 1 is also present", () => {
    const present = [null, "1", "2"];
    assert.equal(dashboardLineLabel(null, present), "Default line");
    assert.equal(dashboardLineLabel(" ", present), "Default line");
    assert.equal(dashboardLineLabel("1", present), "Assembly Line 1");
    assert.equal(dashboardLineLabel("LINE 1", present), "Assembly Line 1");
    assert.equal(dashboardLineLabel("2", present), "Assembly Line 2");
  });
});

describe("counterLineText", () => {
  it("uses the same names as the line tiles", () => {
    const present = [null, "2", "LINE-AH4"];
    assert.equal(counterLineText("PI-01", null, present), "PI-01 · Assembly Line 1");
    assert.equal(counterLineText("PI-02", "2", present), "PI-02 · Assembly Line 2");
    assert.equal(counterLineText("PI-03", "LINE-AH4", present), "PI-03 · LINE-AH4");
  });

  it("does not give the default counter and key 1 the same name", () => {
    const present = [null, "1"];
    assert.equal(counterLineText("PI-A", null, present), "PI-A · Default line");
    assert.equal(counterLineText("PI-B", "1", present), "PI-B · Assembly Line 1");
  });
});
