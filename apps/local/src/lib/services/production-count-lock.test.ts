import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DatabaseSync } from "node:sqlite";
import {
  isSqliteDatabaseUrl,
  lockActiveBoardRow,
  type ProductionCountLockClient,
} from "./production-count-lock";

function captureLockSql(
  databaseUrl: string,
  submissionId = "board-1",
): Promise<string> {
  let sql = "";
  const tx: ProductionCountLockClient = {
    $executeRaw: (strings: TemplateStringsArray, ...values: unknown[]) => {
      sql = strings.join("?");
      assert.deepEqual(values, [submissionId]);
      return Promise.resolve(1);
    },
  };
  return lockActiveBoardRow(tx, submissionId, databaseUrl).then(() => sql);
}

describe("isSqliteDatabaseUrl", () => {
  it("treats packaged client file: URLs as SQLite", () => {
    assert.equal(isSqliteDatabaseUrl("file:./data/app.sqlite"), true);
    assert.equal(
      isSqliteDatabaseUrl("file:C:/MES/data/app.sqlite"),
      true,
    );
  });

  it("treats MySQL development URLs as not SQLite", () => {
    assert.equal(
      isSqliteDatabaseUrl("mysql://root:rootpass@localhost:3307/mes_digital_forms"),
      false,
    );
  });
});

describe("lockActiveBoardRow", () => {
  it("uses SELECT … FOR UPDATE on MySQL (dev/Docker)", async () => {
    const sql = await captureLockSql(
      "mysql://root:rootpass@localhost:3307/mes_digital_forms",
    );
    assert.match(sql, /SELECT id FROM FormSubmission WHERE id = \?/i);
    assert.match(sql, /FOR UPDATE/i);
    assert.doesNotMatch(sql, /UPDATE FormSubmission SET/i);
  });

  it("uses a no-op UPDATE lock on SQLite (no FOR UPDATE)", async () => {
    const sql = await captureLockSql("file:./data/app.sqlite");
    assert.match(sql, /UPDATE FormSubmission SET updatedAt = updatedAt WHERE id = \?/i);
    assert.doesNotMatch(sql, /FOR UPDATE/i);
  });
});

describe("SQLite production-count constraints", () => {
  it("rejects the MySQL FOR UPDATE syntax", () => {
    const db = new DatabaseSync(":memory:");
    db.exec(`CREATE TABLE FormSubmission (id TEXT PRIMARY KEY, updatedAt TEXT)`);
    db.exec(`INSERT INTO FormSubmission (id, updatedAt) VALUES ('board-1', 't0')`);
    assert.throws(
      () => {
        db.exec(`SELECT id FROM FormSubmission WHERE id = 'board-1' FOR UPDATE`);
      },
      /near "FOR": syntax error/i,
    );
    db.close();
  });

  it("accepts the SQLite no-op UPDATE lock", () => {
    const db = new DatabaseSync(":memory:");
    db.exec(`CREATE TABLE FormSubmission (id TEXT PRIMARY KEY, updatedAt TEXT)`);
    db.exec(`INSERT INTO FormSubmission (id, updatedAt) VALUES ('board-1', 't0')`);
    db.exec(
      `UPDATE FormSubmission SET updatedAt = updatedAt WHERE id = 'board-1'`,
    );
    const row = db
      .prepare(`SELECT id, updatedAt FROM FormSubmission WHERE id = ?`)
      .get("board-1") as { id: string; updatedAt: string };
    assert.equal(row.id, "board-1");
    assert.equal(row.updatedAt, "t0");
    db.close();
  });

  it("rejects duplicate deviceId+eventId (idempotency unique)", () => {
    const db = new DatabaseSync(":memory:");
    db.exec(`
      CREATE TABLE ProductionCountEvent (
        deviceId TEXT NOT NULL,
        eventId TEXT NOT NULL,
        acceptedQuantity INTEGER NOT NULL,
        UNIQUE(deviceId, eventId)
      )
    `);
    db.prepare(
      `INSERT INTO ProductionCountEvent (deviceId, eventId, acceptedQuantity) VALUES (?, ?, ?)`,
    ).run("dev-1", "evt-1", 1);
    assert.throws(
      () => {
        db.prepare(
          `INSERT INTO ProductionCountEvent (deviceId, eventId, acceptedQuantity) VALUES (?, ?, ?)`,
        ).run("dev-1", "evt-1", 1);
      },
      /UNIQUE constraint failed/i,
    );
    db.close();
  });

  it("increments ACTIVE board Actual only after the SQLite write lock", () => {
    const db = new DatabaseSync(":memory:");
    db.exec(`
      CREATE TABLE FormSubmission (
        id TEXT PRIMARY KEY,
        lifecycleStatus TEXT NOT NULL,
        updatedAt TEXT,
        actual INTEGER NOT NULL
      )
    `);
    db.exec(
      `INSERT INTO FormSubmission (id, lifecycleStatus, updatedAt, actual)
       VALUES ('board-1', 'ACTIVE', 't0', 4)`,
    );

    function applyCount(quantity: number): number {
      db.exec("BEGIN");
      db.exec(
        `UPDATE FormSubmission SET updatedAt = updatedAt WHERE id = 'board-1'`,
      );
      const board = db
        .prepare(
          `SELECT lifecycleStatus, actual FROM FormSubmission WHERE id = ?`,
        )
        .get("board-1") as { lifecycleStatus: string; actual: number };
      if (board.lifecycleStatus !== "ACTIVE") {
        db.exec("ROLLBACK");
        throw new Error("Board is no longer ACTIVE; refresh and retry");
      }
      const next = board.actual + quantity;
      db.prepare(`UPDATE FormSubmission SET actual = ? WHERE id = ?`).run(
        next,
        "board-1",
      );
      db.exec("COMMIT");
      return next;
    }

    assert.equal(applyCount(1), 5);
    assert.equal(applyCount(2), 7);
    const archived = db
      .prepare(`SELECT actual FROM FormSubmission WHERE id = ?`)
      .get("board-1") as { actual: number };
    assert.equal(archived.actual, 7);

    db.prepare(
      `UPDATE FormSubmission SET lifecycleStatus = 'ARCHIVED' WHERE id = ?`,
    ).run("board-1");
    assert.throws(() => applyCount(1), /no longer ACTIVE/);
    const afterArchive = db
      .prepare(`SELECT actual FROM FormSubmission WHERE id = ?`)
      .get("board-1") as { actual: number };
    assert.equal(afterArchive.actual, 7);
    db.close();
  });
});
