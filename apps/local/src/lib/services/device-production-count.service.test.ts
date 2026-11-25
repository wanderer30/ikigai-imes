import assert from "node:assert/strict";
import { describe, it } from "node:test";
import bcrypt from "bcryptjs";
import { Prisma } from "@prisma/client";
import {
  HEADER_FIELD_LABELS,
  MANAGEMENT_BOARD_FORM_NAME,
  SHIFT_1_SLOTS,
  SHIFT_2_SLOTS,
  SLOT_FIELDS,
  getSlotFieldLabel,
} from "@/lib/constants/management-board";
import {
  recordProductionCountWith,
  toProductionCountErrorResponse,
  type ProductionCountDeps,
  type ProductionCountErrorCode,
} from "./device-production-count.service";

const TOKEN = "pi-test-token";
const TOKEN_HASH = bcrypt.hashSync(TOKEN, 4);
const DEVICE_CODE = "PI-LINE-01";
/** Production day 2026-09-19 (Asia/Manila), slot 8:15-9:00. */
const DAY1_0830 = "2026-09-19T08:30:00+08:00";
const DAY1_SLOT = "8:15-9:00";
/** After the 06:00 rollover: production day 2026-09-20. */
const DAY2_0700 = new Date("2026-09-20T07:00:00+08:00");

type FakeEvent = {
  deviceId: string;
  eventId: string;
  quantity: number;
  acceptedQuantity: number;
  slotLabel: string;
  submissionId: string;
  productionDayKey: string;
  occurredAt: Date;
};

function p2002(): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError(
    "Unique constraint failed on the fields: (`deviceId`,`eventId`)",
    { code: "P2002", clientVersion: "test" },
  );
}

/** Let the first `n` callers through only once all `n` have arrived. */
function barrier(n: number): () => Promise<void> {
  let arrived = 0;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  return async () => {
    arrived++;
    if (arrived >= n) release();
    if (arrived <= n) await gate;
  };
}

function createWorld(options?: {
  lineCode?: string | null;
  boardLine?: string;
  isActive?: boolean;
}) {
  const fieldLabels = [
    HEADER_FIELD_LABELS.lineNo,
    ...[...SHIFT_1_SLOTS, ...SHIFT_2_SLOTS].flatMap((slot) =>
      SLOT_FIELDS.map((field) => getSlotFieldLabel(slot, field)),
    ),
  ];
  const fields = fieldLabels.map((label) => ({ id: `f:${label}`, label }));
  const labelOf = (fieldId: string) => fieldId.slice(2);

  const state = {
    now: new Date(DAY1_0830),
    device: {
      id: "device-1",
      deviceCode: DEVICE_CODE,
      name: "Line 01 Pi",
      ownerUserId: "owner-1",
      lineCode: options?.lineCode ?? null,
      tokenHash: TOKEN_HASH,
      isActive: options?.isActive ?? true,
      lastSeenAt: null,
      createdAt: new Date(0),
      updatedAt: new Date(0),
    },
    board: {
      id: "board-1",
      lifecycleStatus: "ACTIVE",
      values: new Map<string, string | null>(),
    },
    events: [] as FakeEvent[],
    ensureCalls: 0,
    transactions: 0,
    auditCalls: 0,
    beforeEventLookup: null as null | (() => Promise<void>),
    txOptions: [] as unknown[],
  };
  if (options?.boardLine) {
    state.board.values.set(`f:${HEADER_FIELD_LABELS.lineNo}`, options.boardLine);
  }

  const valueRows = (values: Map<string, string | null>) =>
    [...values].map(([fieldId, value]) => ({
      id: `v:${fieldId}`,
      fieldId,
      value,
      field: { id: fieldId, label: labelOf(fieldId) },
    }));

  let txLock: Promise<unknown> = Promise.resolve();

  const db = {
    device: {
      findUnique: async ({ where }: { where: { deviceCode: string } }) =>
        where.deviceCode === state.device.deviceCode ? state.device : null,
    },
    productionCountEvent: {
      findUnique: async ({
        where,
      }: {
        where: { deviceId_eventId: { deviceId: string; eventId: string } };
      }) => {
        if (state.beforeEventLookup) await state.beforeEventLookup();
        const { deviceId, eventId } = where.deviceId_eventId;
        return (
          state.events.find(
            (e) => e.deviceId === deviceId && e.eventId === eventId,
          ) ?? null
        );
      },
    },
    $transaction: <T>(fn: (tx: unknown) => Promise<T>, options?: unknown): Promise<T> => {
      state.txOptions.push(options);
      const run = async () => {
        state.transactions++;
        const stagedValues = new Map(state.board.values);
        const stagedEvents: FakeEvent[] = [];
        const tx = {
          $executeRaw: async () => 1,
          formSubmission: {
            findUnique: async ({ where }: { where: { id: string } }) =>
              where.id === state.board.id
                ? {
                    id: state.board.id,
                    lifecycleStatus: state.board.lifecycleStatus,
                    formVersion: {
                      form: { name: MANAGEMENT_BOARD_FORM_NAME },
                      fields,
                    },
                    values: valueRows(stagedValues),
                  }
                : null,
            update: async () => ({}),
          },
          productionCountEvent: {
            create: async ({ data }: { data: FakeEvent }) => {
              const clash = [...state.events, ...stagedEvents].some(
                (e) =>
                  e.deviceId === data.deviceId && e.eventId === data.eventId,
              );
              if (clash) throw p2002();
              stagedEvents.push({ ...data });
              return data;
            },
          },
          submissionValue: {
            upsert: async ({
              where,
              update,
            }: {
              where: { submissionId_fieldId: { fieldId: string } };
              update: { value: string };
            }) => {
              stagedValues.set(where.submissionId_fieldId.fieldId, update.value);
              return {};
            },
          },
          device: { update: async () => state.device },
        };
        const result = await fn(tx);
        state.board.values = stagedValues;
        state.events.push(...stagedEvents);
        return result;
      };
      const next = txLock.then(run, run);
      txLock = next.catch(() => undefined);
      return next;
    },
  };

  const deps: ProductionCountDeps = {
    db: db as unknown as ProductionCountDeps["db"],
    ensureActiveManagementBoard: (async () => {
      state.ensureCalls++;
      return {
        id: state.board.id,
        values: valueRows(state.board.values).map(({ value, field }) => ({
          value,
          field,
        })),
      };
    }) as unknown as ProductionCountDeps["ensureActiveManagementBoard"],
    lockActiveBoardRow: async () => {},
    logEvent: async () => {
      state.auditCalls++;
    },
    now: () => state.now,
  };

  const actual = (slot: string) =>
    state.board.values.get(`f:${getSlotFieldLabel(slot, "Actual Quantity")}`);

  const send = (eventId: string, token: string | null = TOKEN, timestamp = DAY1_0830) =>
    recordProductionCountWith(
      deps,
      { deviceCode: DEVICE_CODE, eventId, quantity: 1, timestamp },
      token,
      undefined,
    );

  return { state, deps, actual, send };
}

async function rejectsWithCode(
  promise: Promise<unknown>,
  status: number,
  code: ProductionCountErrorCode,
): Promise<void> {
  await assert.rejects(promise, (error: unknown) => {
    const response = toProductionCountErrorResponse(error);
    assert.equal(response.status, status);
    assert.equal(response.body.code, code);
    assert.equal(response.body.success, false);
    assert.equal(typeof response.body.error, "string");
    return true;
  });
}

describe("recordProductionCount — accept and duplicate", () => {
  it("accepts a new event with the existing 200 response shape", async () => {
    const { send, actual, state } = createWorld();
    const result = await send("evt-1");

    assert.deepEqual(Object.keys(result).sort(), [
      "acceptedQuantity",
      "eventId",
      "newActualQty",
      "productionDayKey",
      "slotLabel",
      "submissionId",
      "success",
    ]);
    assert.equal(result.success, true);
    assert.equal(result.duplicate, undefined);
    assert.equal(result.slotLabel, DAY1_SLOT);
    assert.equal(result.productionDayKey, "2026-09-19");
    assert.equal(result.newActualQty, 1);
    assert.equal(actual(DAY1_SLOT), "1");
    assert.equal(state.events.length, 1);
    assert.equal(state.auditCalls, 1);
  });

  it("returns DUPLICATE with duplicate:true and never counts twice", async () => {
    const { send, actual, state } = createWorld();
    await send("evt-1");
    const retry = await send("evt-1");

    assert.equal(retry.success, true);
    assert.equal(retry.duplicate, true);
    assert.equal(retry.code, "DUPLICATE");
    assert.equal(retry.eventId, "evt-1");
    assert.equal(retry.acceptedQuantity, 1);
    assert.equal(retry.slotLabel, DAY1_SLOT);
    assert.equal(retry.submissionId, "board-1");
    assert.equal(retry.productionDayKey, "2026-09-19");
    assert.equal(retry.newActualQty, undefined);
    assert.equal(actual(DAY1_SLOT), "1");
    assert.equal(state.events.length, 1);
    assert.equal(state.transactions, 1);
  });

  it("returns DUPLICATE for a previously accepted eventId after the 06:00 rollover", async () => {
    const { send, actual, state } = createWorld();
    await send("evt-1");
    const ensureBefore = state.ensureCalls;
    const eventBefore = { ...state.events[0]! };

    state.now = DAY2_0700;
    const retry = await send("evt-1");

    assert.equal(retry.success, true);
    assert.equal(retry.duplicate, true);
    assert.equal(retry.code, "DUPLICATE");
    assert.equal(state.ensureCalls, ensureBefore, "duplicate must not touch boards");
    assert.equal(state.transactions, 1);
    assert.equal(actual(DAY1_SLOT), "1");
    assert.equal(state.events.length, 1);
    assert.deepEqual(state.events[0], eventBefore);
  });

  it("rejects EVENT_ID_CONFLICT when the same eventId retries with a different quantity", async () => {
    const { deps, actual, state } = createWorld();
    await recordProductionCountWith(
      deps,
      { deviceCode: DEVICE_CODE, eventId: "evt-1", quantity: 1, timestamp: DAY1_0830 },
      TOKEN,
    );
    const eventBefore = { ...state.events[0]! };

    await rejectsWithCode(
      recordProductionCountWith(
        deps,
        { deviceCode: DEVICE_CODE, eventId: "evt-1", quantity: 2, timestamp: DAY1_0830 },
        TOKEN,
      ),
      409,
      "EVENT_ID_CONFLICT",
    );

    assert.equal(actual(DAY1_SLOT), "1");
    assert.equal(state.events.length, 1);
    assert.deepEqual(state.events[0], eventBefore);
    assert.equal(state.transactions, 1);
  });

  it("rejects EVENT_ID_CONFLICT when the same eventId retries with a different timestamp", async () => {
    const { deps, actual, state } = createWorld();
    await recordProductionCountWith(
      deps,
      { deviceCode: DEVICE_CODE, eventId: "evt-1", quantity: 1, timestamp: DAY1_0830 },
      TOKEN,
    );
    const eventBefore = { ...state.events[0]! };

    await rejectsWithCode(
      recordProductionCountWith(
        deps,
        {
          deviceCode: DEVICE_CODE,
          eventId: "evt-1",
          quantity: 1,
          timestamp: "2026-09-19T08:45:00+08:00",
        },
        TOKEN,
      ),
      409,
      "EVENT_ID_CONFLICT",
    );

    assert.equal(actual(DAY1_SLOT), "1");
    assert.equal(state.events.length, 1);
    assert.deepEqual(state.events[0], eventBefore);
  });

  it("still rejects a NEW event from the previous production day as HISTORICAL_DAY", async () => {
    const { send, state } = createWorld();
    state.now = DAY2_0700;
    await rejectsWithCode(send("evt-late"), 409, "HISTORICAL_DAY");
    assert.equal(state.events.length, 0);
    assert.equal(state.transactions, 0);
  });

  it("returns DUPLICATE for an accepted event after its board was archived", async () => {
    const { send, actual, state } = createWorld();
    await send("evt-1");
    state.board.lifecycleStatus = "ARCHIVED";

    const retry = await send("evt-1");

    assert.equal(retry.duplicate, true);
    assert.equal(retry.code, "DUPLICATE");
    assert.equal(retry.submissionId, "board-1");
    assert.equal(state.transactions, 1);
    assert.equal(actual(DAY1_SLOT), "1");
  });

  it("rejects a NEW event against an archived board as BOARD_NOT_ACTIVE (retryable)", async () => {
    const { send, actual, state } = createWorld();
    await send("evt-1");
    state.board.lifecycleStatus = "ARCHIVED";

    await rejectsWithCode(send("evt-2"), 409, "BOARD_NOT_ACTIVE");
    assert.equal(state.events.length, 1);
    assert.equal(actual(DAY1_SLOT), "1");
  });
});

describe("recordProductionCount — simultaneous submissions", () => {
  it("creates one event when the same eventId is submitted concurrently", async () => {
    const { send, actual, state } = createWorld();
    state.beforeEventLookup = barrier(2);

    const results = await Promise.all([send("evt-race"), send("evt-race")]);

    assert.equal(
      state.transactions,
      2,
      "both requests must pass the pre-check so the unique constraint decides",
    );
    const duplicates = results.filter((r) => r.duplicate === true);
    const accepted = results.filter((r) => r.duplicate !== true);
    assert.equal(accepted.length, 1);
    assert.equal(duplicates.length, 1);
    assert.equal(duplicates[0]!.code, "DUPLICATE");
    assert.equal(state.events.length, 1);
    assert.equal(actual(DAY1_SLOT), "1");
    assert.equal(state.auditCalls, 1);
  });

  it("counts distinct concurrent events once each", async () => {
    const { send, actual, state } = createWorld();
    await Promise.all([send("evt-a"), send("evt-b"), send("evt-c")]);
    assert.equal(state.events.length, 3);
    assert.equal(actual(DAY1_SLOT), "3");
  });

  it("on P2002 race, mismatched quantity yields EVENT_ID_CONFLICT without mutating the winner", async () => {
    const { deps, state, actual } = createWorld();
    const winner: FakeEvent = {
      deviceId: "device-1",
      eventId: "evt-1",
      quantity: 1,
      acceptedQuantity: 1,
      slotLabel: DAY1_SLOT,
      submissionId: "board-1",
      productionDayKey: "2026-09-19",
      occurredAt: new Date(DAY1_0830),
    };
    state.events.push(winner);
    state.board.values.set(
      `f:${getSlotFieldLabel(DAY1_SLOT, "Actual Quantity")}`,
      "1",
    );
    const eventBefore = { ...winner };
    const backup = [...state.events];

    // Pre-TX lookup misses (race); restore the winner before create so P2002 fires.
    let lookups = 0;
    state.beforeEventLookup = async () => {
      lookups++;
      if (lookups === 1) {
        state.events.length = 0;
      }
    };
    const ensure = deps.ensureActiveManagementBoard;
    deps.ensureActiveManagementBoard = (async (...args) => {
      state.events.length = 0;
      state.events.push(...backup);
      return ensure(...args);
    }) as typeof ensure;

    await rejectsWithCode(
      recordProductionCountWith(
        deps,
        {
          deviceCode: DEVICE_CODE,
          eventId: "evt-1",
          quantity: 2,
          timestamp: DAY1_0830,
        },
        TOKEN,
      ),
      409,
      "EVENT_ID_CONFLICT",
    );

    assert.equal(actual(DAY1_SLOT), "1");
    assert.equal(state.events.length, 1);
    assert.deepEqual(state.events[0], eventBefore);
    assert.equal(state.auditCalls, 0);
  });
});

describe("recordProductionCount — authentication, validation, board and line checks", () => {
  it("rejects a missing token as UNAUTHORIZED", async () => {
    const { send } = createWorld();
    await rejectsWithCode(send("evt-1", null), 401, "UNAUTHORIZED");
  });

  it("rejects a wrong token as UNAUTHORIZED", async () => {
    const { send } = createWorld();
    await rejectsWithCode(send("evt-1", "wrong-token"), 401, "UNAUTHORIZED");
  });

  it("rejects an unknown device as UNAUTHORIZED", async () => {
    const { deps } = createWorld();
    await rejectsWithCode(
      recordProductionCountWith(
        deps,
        { deviceCode: "PI-UNKNOWN", eventId: "evt-1", quantity: 1, timestamp: DAY1_0830 },
        TOKEN,
        undefined,
      ),
      401,
      "UNAUTHORIZED",
    );
  });

  it("rejects an inactive device as DEVICE_INACTIVE", async () => {
    const { send } = createWorld({ isActive: false });
    await rejectsWithCode(send("evt-1"), 403, "DEVICE_INACTIVE");
  });

  it("does not reveal duplicates to unauthenticated callers", async () => {
    const { send } = createWorld();
    await send("evt-1");
    await rejectsWithCode(send("evt-1", "wrong-token"), 401, "UNAUTHORIZED");
    await rejectsWithCode(send("evt-1", null), 401, "UNAUTHORIZED");
  });

  it("rejects an unparseable timestamp as INVALID_INPUT", async () => {
    const { send, state } = createWorld();
    await rejectsWithCode(send("evt-1", TOKEN, "not-a-date"), 400, "INVALID_INPUT");
    assert.equal(state.events.length, 0);
  });

  it("rejects a Line No. mismatch as LINE_MISMATCH", async () => {
    const { send, state } = createWorld({ lineCode: "LINE-A", boardLine: "LINE-B" });
    await rejectsWithCode(send("evt-1"), 409, "LINE_MISMATCH");
    assert.equal(state.events.length, 0);
  });

  it("accepts when the device lineCode matches the board", async () => {
    const { send, actual } = createWorld({ lineCode: "LINE-A", boardLine: "LINE-A" });
    const result = await send("evt-1");
    assert.equal(result.duplicate, undefined);
    assert.equal(actual(DAY1_SLOT), "1");
  });
});

describe("recordProductionCount — lock failure without app-level retry", () => {
  const lockTimeout = () =>
    new Prisma.PrismaClientKnownRequestError("Lock wait timeout exceeded; try restarting transaction", {
      code: "P2034",
      clientVersion: "test",
    });

  it("propagates a lock timeout as INTERNAL_ERROR with no partial writes; a later submit counts once", async () => {
    const world = createWorld();
    world.deps.lockActiveBoardRow = async () => {
      throw lockTimeout();
    };
    await rejectsWithCode(world.send("evt-1"), 500, "INTERNAL_ERROR");
    assert.equal(world.state.transactions, 1);
    assert.equal(world.state.events.length, 0);
    assert.equal(world.actual(DAY1_SLOT), undefined);
    assert.equal(world.state.auditCalls, 0);

    world.deps.lockActiveBoardRow = async () => {};
    const retry = await world.send("evt-1");
    assert.equal(retry.duplicate, undefined);
    assert.equal(world.actual(DAY1_SLOT), "1");
    const again = await world.send("evt-1");
    assert.equal(again.duplicate, true);
    assert.equal(world.state.events.length, 1);
  });
});
