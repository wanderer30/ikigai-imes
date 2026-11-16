/**
 * In-memory stand-in for the Prisma calls made by the shared Assembly services
 * (defect projection, guarded creates). Transactions are serialized, stage their
 * writes on a copy, and commit only on success. Unsupported query shapes throw.
 */
import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { getProductionDayKey } from "@mes/shared";
import {
  DEFECT_LOSS_REPORT_FORM_NAME,
  DLR_V2_FIELD_LABELS,
  HEADER_FIELD_LABELS as DLR_LABELS,
  fgFieldLabel,
  ipFieldLabel,
} from "@/lib/constants/defect-loss-report";
import {
  MANAGEMENT_BOARD_FORM_NAME,
  SHIFT_1_SLOTS,
  SHIFT_2_SLOTS,
  getSlotFieldLabel,
} from "@/lib/constants/management-board";
import { PCR_ASSEMBLY_FORM_NAME } from "@/lib/constants/production-control-record-assembly";
import type { ActiveManagementBoard } from "@/lib/services/active-management-board.service";
import type { ProjectionDeps } from "@/lib/services/pmb-defect-projection.service";

export type FakeSubmission = {
  id: string;
  formId: string;
  formVersionId: string;
  status: string;
  lifecycleStatus: string;
  productionDayKey: string | null;
  productionLineKey: string | null;
  idempotencyKey: string | null;
  createdBy: string;
  updatedBy: string;
  createdAt: Date;
  updatedAt: Date;
  values: Map<string, string>;
};

type FakeVersion = {
  id: string;
  versionNumber: number;
  publishedAt: Date | null;
  fields: Array<{ id: string; label: string; isRequired?: boolean }>;
};

type FakeForm = { id: string; name: string; status: string; versions: FakeVersion[] };

export type FakeCategoryReport = {
  id: string;
  productionDayKey: string;
  productionLineKey: string | null;
  slotLabel: string;
  status: string;
  idempotencyKey: string;
  partName: string;
  partNo: string;
  lineNo: string;
  createdBy: string;
  updatedBy: string;
  createdAt: Date;
  updatedAt: Date;
  quantities: Array<{ id: string; categoryKey: string; quantity: number }>;
};

type Store = {
  subs: Map<string, FakeSubmission>;
  audits: Array<Record<string, unknown>>;
  categoryReports: Map<string, FakeCategoryReport>;
};

const ALL_SLOTS = [...SHIFT_1_SLOTS, ...SHIFT_2_SLOTS] as readonly string[];

function fieldsFor(versionId: string, labels: string[], requiredLabels: readonly string[] = []) {
  return labels.map((label) => ({
    id: `${versionId}:${label}`,
    label,
    ...(requiredLabels.includes(label) ? { isRequired: true } : {}),
  }));
}

export const DLR_TEST_LABELS: string[] = [
  DLR_LABELS.datePrepared,
  DLR_LABELS.partName,
  DLR_LABELS.partNumber,
  DLR_LABELS.lineNo,
  DLR_LABELS.productionDate,
  DLR_LABELS.shift,
  DLR_V2_FIELD_LABELS.reportedAt,
  DLR_V2_FIELD_LABELS.pmbSlot,
  ...[1, 2, 3].flatMap((n) => [fgFieldLabel(n, "defectQty"), fgFieldLabel(n, "total")]),
  ipFieldLabel(1, "defectQty"),
  ipFieldLabel(1, "total"),
  DLR_LABELS.fgOverallTotal,
  DLR_LABELS.ipOverallTotal,
];

export function p2002(): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError("Unique constraint failed on the fields: (`idempotencyKey`)", {
    code: "P2002",
    clientVersion: "test",
  });
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !(value instanceof Date);
}

function cloneStore(store: Store): Store {
  const subs = new Map<string, FakeSubmission>();
  for (const [id, sub] of store.subs) subs.set(id, { ...sub, values: new Map(sub.values) });
  const categoryReports = new Map<string, FakeCategoryReport>();
  for (const [id, report] of store.categoryReports) {
    categoryReports.set(id, { ...report, quantities: report.quantities.map((row) => ({ ...row })) });
  }
  return { subs, audits: [...store.audits], categoryReports };
}

export type FakeWorldOptions = {
  /** When the DLR v2 version was published; null = v2 not installed. */
  dlrV2PublishedAt?: Date | null;
  /** A later DLR version (v3), with or without the v2 fields. */
  dlrV3?: { publishedAt: Date; withV2Fields: boolean };
  /** DLR v2/v3 fields marked required; none by default. */
  dlrRequiredLabels?: string[];
  now?: Date;
};

export const PMB_TEST_SLOT_FIELDS = [
  "Plan Quantity",
  "Plan Sum",
  "Actual Quantity",
  "Actual Sum",
  "Difference",
  "Difference Sum",
  "Defective Qty",
  "Reason for Delay/Advance",
] as const;

export function createFakeAssemblyWorld(options: FakeWorldOptions = {}) {
  const pmbVersion: FakeVersion = {
    id: "pmb-v1",
    versionNumber: 1,
    publishedAt: new Date("2026-01-01T00:00:00Z"),
    fields: fieldsFor("pmb-v1", [
      "Date",
      "Line No.",
      "Part Name",
      ...ALL_SLOTS.flatMap((slot) => PMB_TEST_SLOT_FIELDS.map((f) => getSlotFieldLabel(slot, f))),
    ]),
  };
  const dlrV1: FakeVersion = {
    id: "dlr-v1",
    versionNumber: 1,
    publishedAt: new Date("2026-01-01T00:00:00Z"),
    fields: fieldsFor(
      "dlr-v1",
      DLR_TEST_LABELS.filter(
        (l) => l !== DLR_V2_FIELD_LABELS.reportedAt && l !== DLR_V2_FIELD_LABELS.pmbSlot,
      ),
    ),
  };
  const dlrV2: FakeVersion = {
    id: "dlr-v2",
    versionNumber: 2,
    publishedAt: options.dlrV2PublishedAt === undefined ? new Date("2026-10-01T10:00:00+08:00") : options.dlrV2PublishedAt,
    fields: fieldsFor("dlr-v2", DLR_TEST_LABELS, options.dlrRequiredLabels),
  };
  const dlrV3: FakeVersion | null = options.dlrV3
    ? {
        id: "dlr-v3",
        versionNumber: 3,
        publishedAt: options.dlrV3.publishedAt,
        fields: fieldsFor(
          "dlr-v3",
          options.dlrV3.withV2Fields
            ? DLR_TEST_LABELS
            : DLR_TEST_LABELS.filter(
                (l) => l !== DLR_V2_FIELD_LABELS.reportedAt && l !== DLR_V2_FIELD_LABELS.pmbSlot,
              ),
          options.dlrRequiredLabels,
        ),
      }
    : null;
  const pcrVersion: FakeVersion = {
    id: "pcr-v1",
    versionNumber: 1,
    publishedAt: new Date("2026-01-01T00:00:00Z"),
    fields: fieldsFor("pcr-v1", ["Date", "Remarks"]),
  };

  const forms: FakeForm[] = [
    { id: "pmb", name: MANAGEMENT_BOARD_FORM_NAME, status: "PUBLISHED", versions: [pmbVersion] },
    {
      id: "dlr",
      name: DEFECT_LOSS_REPORT_FORM_NAME,
      status: "PUBLISHED",
      versions: [dlrV1, ...(dlrV2.publishedAt ? [dlrV2] : []), ...(dlrV3 ? [dlrV3] : [])],
    },
    { id: "pcr", name: PCR_ASSEMBLY_FORM_NAME, status: "PUBLISHED", versions: [pcrVersion] },
  ];
  const versions = new Map(forms.flatMap((f) => f.versions.map((v) => [v.id, { form: f, version: v }] as const)));
  const labelOf = (fieldId: string) => fieldId.slice(fieldId.indexOf(":") + 1);

  let committed: Store = { subs: new Map(), audits: [], categoryReports: new Map() };
  let txChain: Promise<unknown> = Promise.resolve();
  let counter = 0;

  const world = {
    now: options.now ?? new Date("2026-10-02T09:00:00+08:00"),
    transactions: 0,
    /** Operation names per transaction, in order. */
    txOps: [] as string[][],
    hooks: {
      /** Runs before each transaction stages its copy (simulates a concurrent commit). */
      beforeTransaction: null as null | (() => void),
      /** Hide the next in-transaction idempotency-key lookup (forces the P2002 path). */
      hideNextTxKeyLookup: false,
      /** Throw from the next audit write (forces a rollback). */
      failNextAudit: false,
      /**
       * After this many successful audit writes, the next one throws.
       * 1 lets the first audit commit in the staged transaction and fails the second.
       */
      auditWritesUntilFailure: null as number | null,
    },
    forms,
    get store() {
      return committed;
    },
  };

  function matchesValue(actual: unknown, condition: unknown): boolean {
    if (isObject(condition)) {
      if ("not" in condition) return actual !== condition.not;
      if ("in" in condition) return (condition.in as unknown[]).includes(actual);
      if ("startsWith" in condition) {
        return typeof actual === "string" && actual.startsWith(String(condition.startsWith));
      }
      if ("gte" in condition || "lte" in condition) {
        if (typeof actual !== "string") return false;
        if (typeof condition.gte === "string" && actual < condition.gte) return false;
        if (typeof condition.lte === "string" && actual > condition.lte) return false;
        return true;
      }
      throw new Error(`fake db: unsupported condition ${JSON.stringify(condition)}`);
    }
    return actual === condition;
  }

  function matchesLabel(label: string, condition: unknown): boolean {
    if (isObject(condition)) {
      if ("endsWith" in condition) return label.endsWith(String(condition.endsWith));
      if ("in" in condition) return (condition.in as string[]).includes(label);
      if ("contains" in condition) return label.includes(String(condition.contains));
    }
    return label === condition;
  }

  function matches(sub: FakeSubmission, where: Record<string, unknown> | undefined): boolean {
    if (!where) return true;
    for (const [key, condition] of Object.entries(where)) {
      switch (key) {
        case "id":
        case "idempotencyKey":
        case "productionDayKey":
        case "productionLineKey":
        case "status":
        case "lifecycleStatus":
        case "createdBy":
          if (!matchesValue(sub[key], condition)) return false;
          break;
        case "formVersion": {
          const c = condition as { formId?: string; form?: { name?: string } };
          if (c.formId !== undefined && sub.formId !== c.formId) return false;
          if (c.form?.name !== undefined) {
            const name = versions.get(sub.formVersionId)?.form.name;
            if (name !== c.form.name) return false;
          }
          break;
        }
        case "values": {
          const some = (condition as { some: { field: { label: unknown }; value?: unknown } }).some;
          const hit = [...sub.values].some(
            ([fieldId, value]) =>
              matchesLabel(labelOf(fieldId), some.field.label) &&
              (some.value === undefined || value === some.value),
          );
          if (!hit) return false;
          break;
        }
        case "OR":
          if (!(condition as Record<string, unknown>[]).some((c) => matches(sub, c))) return false;
          break;
        default:
          throw new Error(`fake db: unsupported where key ${key}`);
      }
    }
    return true;
  }

  function shape(sub: FakeSubmission, select?: Record<string, unknown>) {
    const { form, version } = versions.get(sub.formVersionId)!;
    let values = [...sub.values].map(([fieldId, value]) => ({
      fieldId,
      value,
      field: { id: fieldId, label: labelOf(fieldId) },
    }));
    const valueSelect = select?.values as { where?: { field?: { label?: unknown } } } | undefined;
    const labelCondition = valueSelect?.where?.field?.label;
    if (labelCondition !== undefined) {
      values = values.filter((v) => matchesLabel(v.field.label, labelCondition));
    }
    return {
      ...sub,
      values,
      formVersion: { id: version.id, formId: form.id, form: { name: form.name }, fields: version.fields },
    };
  }

  function matchesCategory(report: FakeCategoryReport, where: Record<string, unknown> | undefined): boolean {
    if (!where) return true;
    for (const [key, condition] of Object.entries(where)) {
      switch (key) {
        case "id":
        case "idempotencyKey":
        case "productionDayKey":
        case "productionLineKey":
        case "slotLabel":
        case "status":
        case "createdBy":
          if (!matchesValue(report[key], condition)) return false;
          break;
        default:
          throw new Error(`fake db: unsupported category where key ${key}`);
      }
    }
    return true;
  }

  function cloneCategory(report: FakeCategoryReport): FakeCategoryReport & {
    creator: { fullName: string };
  } {
    return {
      ...report,
      quantities: report.quantities.map((row) => ({ ...row })),
      creator: { fullName: report.createdBy },
    };
  }

  function makeClient(store: Store, ops: string[] | null) {
    const op = (name: string) => ops?.push(name);
    const inTx = ops !== null;
    return {
      $executeRaw: async () => {
        op("executeRaw");
        return 1;
      },
      form: {
        findFirst: async ({ where }: { where: { name: string; status?: string } }) => {
          op("form.findFirst");
          const form = forms.find(
            (f) => f.name === where.name && (!where.status || f.status === where.status),
          );
          if (!form) return null;
          return {
            id: form.id,
            name: form.name,
            versions: form.versions
              .filter((v) => v.publishedAt)
              .sort((a, b) => b.versionNumber - a.versionNumber),
          };
        },
      },
      formField: {
        findFirst: async ({ where }: { where: { formVersionId: string; label: string } }) => {
          op("formField.findFirst");
          const version = versions.get(where.formVersionId)?.version;
          return version?.fields.find((f) => f.label === where.label) ?? null;
        },
      },
      formSubmission: {
        findUnique: async ({ where, select }: { where: { id?: string; idempotencyKey?: string }; select?: Record<string, unknown> }) => {
          op("formSubmission.findUnique");
          if (where.idempotencyKey !== undefined) {
            if (inTx && world.hooks.hideNextTxKeyLookup) {
              world.hooks.hideNextTxKeyLookup = false;
              return null;
            }
            const hit = [...store.subs.values()].find((s) => s.idempotencyKey === where.idempotencyKey);
            return hit ? shape(hit, select) : null;
          }
          const hit = where.id ? store.subs.get(where.id) : undefined;
          return hit ? shape(hit, select) : null;
        },
        findMany: async ({
          where,
          select,
          orderBy,
          take,
        }: {
          where?: Record<string, unknown>;
          select?: Record<string, unknown>;
          orderBy?: { createdAt?: "asc" | "desc" };
          take?: number;
        }) => {
          op("formSubmission.findMany");
          let rows = [...store.subs.values()].filter((s) => matches(s, where));
          if (orderBy?.createdAt) {
            const dir = orderBy.createdAt === "desc" ? -1 : 1;
            rows = rows.sort((a, b) => dir * (a.createdAt.getTime() - b.createdAt.getTime()));
          }
          if (take !== undefined) rows = rows.slice(0, take);
          return rows.map((s) => shape(s, select));
        },
        findFirst: async ({
          where,
          select,
        }: {
          where?: Record<string, unknown>;
          select?: Record<string, unknown>;
        }) => {
          op("formSubmission.findFirst");
          const hit = [...store.subs.values()].find((s) => matches(s, where));
          return hit ? shape(hit, select) : null;
        },
        count: async ({ where }: { where?: Record<string, unknown> }) =>
          [...store.subs.values()].filter((s) => matches(s, where)).length,
        create: async ({
          data,
        }: {
          data: Omit<Partial<FakeSubmission>, "values"> & {
            formVersionId: string;
            values?: { create: Array<{ fieldId: string; value: string }> };
          };
        }) => {
          op("formSubmission.create");
          if (
            data.idempotencyKey &&
            [...store.subs.values()].some((s) => s.idempotencyKey === data.idempotencyKey)
          ) {
            throw p2002();
          }
          const { form } = versions.get(data.formVersionId)!;
          const sub: FakeSubmission = {
            id: `sub-${++counter}`,
            formId: form.id,
            formVersionId: data.formVersionId,
            status: data.status ?? "PENDING",
            lifecycleStatus: data.lifecycleStatus ?? "ACTIVE",
            productionDayKey: data.productionDayKey ?? null,
            productionLineKey: data.productionLineKey ?? null,
            idempotencyKey: data.idempotencyKey ?? null,
            createdBy: data.createdBy ?? "unknown",
            updatedBy: data.updatedBy ?? data.createdBy ?? "unknown",
            createdAt: world.now,
            updatedAt: world.now,
            values: new Map((data.values?.create ?? []).map((v) => [v.fieldId, v.value])),
          };
          store.subs.set(sub.id, sub);
          return { id: sub.id };
        },
        update: async ({ where, data }: { where: { id: string }; data: Partial<FakeSubmission> }) => {
          op("formSubmission.update");
          const sub = store.subs.get(where.id);
          if (!sub) throw new Error("fake db: record not found");
          Object.assign(sub, data);
          return { id: sub.id };
        },
      },
      submissionValue: {
        findUnique: async ({ where }: { where: { submissionId_fieldId: { submissionId: string; fieldId: string } } }) => {
          op("submissionValue.findUnique");
          const { submissionId, fieldId } = where.submissionId_fieldId;
          const value = store.subs.get(submissionId)?.values.get(fieldId);
          return value === undefined ? null : { value };
        },
        upsert: async ({
          where,
          create,
          update,
        }: {
          where: { submissionId_fieldId: { submissionId: string; fieldId: string } };
          create: { value: string };
          update: { value: string };
        }) => {
          op("submissionValue.upsert");
          const { submissionId, fieldId } = where.submissionId_fieldId;
          const sub = store.subs.get(submissionId);
          if (!sub) throw new Error("fake db: submission not found");
          sub.values.set(fieldId, sub.values.has(fieldId) ? update.value : create.value);
          return {};
        },
      },
      categoryDefectReport: {
        findUnique: async ({ where }: { where: { id?: string; idempotencyKey?: string } }) => {
          op("categoryDefectReport.findUnique");
          const hit = where.id
            ? store.categoryReports.get(where.id)
            : [...store.categoryReports.values()].find((report) => report.idempotencyKey === where.idempotencyKey);
          return hit ? cloneCategory(hit) : null;
        },
        findMany: async ({
          where,
          orderBy,
        }: {
          where?: Record<string, unknown>;
          orderBy?: { createdAt?: "asc" | "desc" };
        }) => {
          op("categoryDefectReport.findMany");
          let rows = [...store.categoryReports.values()].filter((report) => matchesCategory(report, where));
          if (orderBy?.createdAt) {
            const dir = orderBy.createdAt === "desc" ? -1 : 1;
            rows = rows.sort((a, b) => dir * (a.createdAt.getTime() - b.createdAt.getTime()));
          }
          return rows.map(cloneCategory);
        },
        count: async ({ where }: { where?: Record<string, unknown> }) => {
          op("categoryDefectReport.count");
          return [...store.categoryReports.values()].filter((report) => matchesCategory(report, where)).length;
        },
        create: async ({
          data,
        }: {
          data: Omit<FakeCategoryReport, "id" | "createdAt" | "updatedAt" | "quantities"> & {
            quantities?: { create: Array<{ categoryKey: string; quantity: number }> };
          };
        }) => {
          op("categoryDefectReport.create");
          if ([...store.categoryReports.values()].some((report) => report.idempotencyKey === data.idempotencyKey)) {
            throw p2002();
          }
          const report: FakeCategoryReport = {
            id: `cdr-${++counter}`,
            productionDayKey: data.productionDayKey,
            productionLineKey: data.productionLineKey,
            slotLabel: data.slotLabel,
            status: data.status,
            idempotencyKey: data.idempotencyKey,
            partName: data.partName,
            partNo: data.partNo,
            lineNo: data.lineNo,
            createdBy: data.createdBy,
            updatedBy: data.updatedBy,
            createdAt: world.now,
            updatedAt: world.now,
            quantities: (data.quantities?.create ?? []).map((row) => ({
              id: `cdq-${++counter}`,
              categoryKey: row.categoryKey,
              quantity: row.quantity,
            })),
          };
          store.categoryReports.set(report.id, report);
          return { id: report.id };
        },
        update: async ({
          where,
          data,
        }: {
          where: { id: string };
          data: Partial<FakeCategoryReport> & {
            quantities?: { create?: Array<{ categoryKey: string; quantity: number }> };
          };
        }) => {
          op("categoryDefectReport.update");
          const report = store.categoryReports.get(where.id);
          if (!report) throw new Error("fake db: category report not found");
          const { quantities, ...rest } = data;
          Object.assign(report, rest, { updatedAt: world.now });
          for (const row of quantities?.create ?? []) {
            report.quantities.push({
              id: `cdq-${++counter}`,
              categoryKey: row.categoryKey,
              quantity: row.quantity,
            });
          }
          return { id: report.id };
        },
      },
      categoryDefectQuantity: {
        deleteMany: async ({ where }: { where: { reportId: string } }) => {
          op("categoryDefectQuantity.deleteMany");
          const report = store.categoryReports.get(where.reportId);
          if (report) report.quantities = [];
          return { count: 0 };
        },
      },
      auditLog: {
        create: async ({ data }: { data: Record<string, unknown> }) => {
          op("auditLog.create");
          if (world.hooks.failNextAudit) {
            world.hooks.failNextAudit = false;
            throw new Error("audit write failed");
          }
          if (world.hooks.auditWritesUntilFailure !== null) {
            if (world.hooks.auditWritesUntilFailure <= 0) {
              world.hooks.auditWritesUntilFailure = null;
              throw new Error("audit write failed");
            }
            world.hooks.auditWritesUntilFailure -= 1;
          }
          store.audits.push(data);
          return data;
        },
      },
      $transaction: async <T>(fn: (tx: unknown) => Promise<T>): Promise<T> => {
        const run = async () => {
          world.transactions++;
          world.hooks.beforeTransaction?.();
          const staged = cloneStore(committed);
          const txOps: string[] = [];
          world.txOps.push(txOps);
          const result = await fn(makeClient(staged, txOps));
          committed = staged;
          return result;
        };
        const next = txChain.then(run, run);
        txChain = next.catch(() => undefined);
        return next;
      },
    };
  }

  const client = makeClient({
    get subs() {
      return committed.subs;
    },
    get audits() {
      return committed.audits;
    },
    get categoryReports() {
      return committed.categoryReports;
    },
  } as Store, null);

  function fieldId(versionId: string, label: string): string {
    return `${versionId}:${label}`;
  }

  function insert(sub: Partial<FakeSubmission> & { formVersionId: string; values?: Map<string, string> }) {
    const { form } = versions.get(sub.formVersionId)!;
    const row: FakeSubmission = {
      id: sub.id ?? `seed-${randomUUID().slice(0, 8)}`,
      formId: form.id,
      status: "PENDING",
      lifecycleStatus: "ACTIVE",
      productionDayKey: null,
      productionLineKey: null,
      idempotencyKey: null,
      createdBy: "user-a",
      updatedBy: "user-a",
      createdAt: world.now,
      updatedAt: world.now,
      values: new Map(),
      ...sub,
    };
    committed.subs.set(row.id, row);
    return row;
  }

  function insertBoard(dayKey: string, lineKey: string | null, extra: Partial<FakeSubmission> = {}) {
    return insert({ formVersionId: "pmb-v1", productionDayKey: dayKey, productionLineKey: lineKey, ...extra });
  }

  function asActiveBoard(sub: FakeSubmission): ActiveManagementBoard {
    return {
      id: sub.id,
      productionDayKey: sub.productionDayKey ?? "",
      storedProductionDayKey: sub.productionDayKey,
      productionLineKey: sub.productionLineKey,
      lifecycleStatus: sub.lifecycleStatus as ActiveManagementBoard["lifecycleStatus"],
      updatedAt: sub.updatedAt,
      createdAt: sub.createdAt,
      status: sub.status as ActiveManagementBoard["status"],
      formVersionId: sub.formVersionId,
      formId: sub.formId,
      values: [],
    };
  }

  function findBoard(dayKey: string, lineKey: string | null): FakeSubmission | null {
    return (
      [...committed.subs.values()].find(
        (s) => s.formId === "pmb" && s.productionDayKey === dayKey && s.productionLineKey === lineKey,
      ) ?? null
    );
  }

  function cell(boardId: string, slot: string): string {
    return committed.subs.get(boardId)?.values.get(fieldId("pmb-v1", getSlotFieldLabel(slot, "Defective Qty"))) ?? "";
  }

  function setCell(boardId: string, slot: string, value: string) {
    committed.subs.get(boardId)!.values.set(fieldId("pmb-v1", getSlotFieldLabel(slot, "Defective Qty")), value);
  }

  function projectionDeps(overrides: Partial<ProjectionDeps> = {}): ProjectionDeps {
    return {
      client: client as unknown as ProjectionDeps["client"],
      databaseUrl: "file:./fake.db",
      now: () => world.now,
      lockBoard: async (tx) => {
        await tx.$executeRaw`lock-board`;
      },
      ensureBoard: async (_userId, opts) => {
        const lineKey = opts.lineCode ?? null;
        const dayKey = getProductionDayKey(opts.referenceDate ?? world.now);
        const existing = findBoard(dayKey, lineKey);
        return asActiveBoard(existing ?? insertBoard(dayKey, lineKey));
      },
      findBoard: async (dayKey, lineKey) => {
        const board = findBoard(dayKey, lineKey);
        return board ? asActiveBoard(board) : null;
      },
      retry: { sleep: async () => undefined },
      ...overrides,
    };
  }

  return {
    world,
    client,
    fieldId,
    insert,
    insertBoard,
    findBoard,
    cell,
    setCell,
    projectionDeps,
    submissions: () => [...committed.subs.values()],
    audits: () => committed.audits,
    categoryReports: () => [...committed.categoryReports.values()],
  };
}
