import {
  FormStatus,
  LifecycleStatus,
  SubmissionStatus,
  type Prisma,
  type PrismaClient,
} from "@prisma/client";
import {
  getProductionDayKey,
  getSubmissionDateFromValues,
} from "@mes/shared";
import {
  distinctRawLineKeys,
  lineKeysMatch,
  normalizeLineKey,
  pickCanonicalBoard,
} from "@/lib/assembly/shared-records";
import {
  DuplicateCanonicalLineError,
  toStandardAssemblyLineKey,
} from "@/lib/assembly/standard-assembly-lines";
import { AuditAction } from "@/lib/constants/audit-actions";
import {
  HEADER_FIELD_LABELS,
  MANAGEMENT_BOARD_FORM_NAME,
} from "@/lib/constants/management-board";
import { db } from "@/lib/db";
import {
  lockFormRow,
  lockedTransactionOptions,
  withLockRetry,
  type LockRetryOptions,
} from "@/lib/services/assembly-record-lock";

export { normalizeLineKey } from "@/lib/assembly/shared-records";

export type SubmissionValueRow = {
  value: string | null;
  field: { label: string };
};

export type SameDaySubmission = {
  id: string;
  createdAt: Date;
  values: SubmissionValueRow[];
};

export type EnsureActiveBoardOptions = {
  /** Mirrors Device.lineCode; null/undefined = default single-line board (v1). */
  lineCode?: string | null;
  /** Override "now" for tests / deterministic day key. */
  referenceDate?: Date;
};

export type ActiveManagementBoard = {
  id: string;
  productionDayKey: string;
  /** Raw column value; null for legacy rows matched by Date / createdAt. */
  storedProductionDayKey?: string | null;
  productionLineKey: string | null;
  lifecycleStatus: LifecycleStatus;
  updatedAt: Date;
  createdAt: Date;
  status: SubmissionStatus;
  formVersionId: string;
  formId: string;
  values: Array<{ value: string | null; field: { id: string; label: string } }>;
};

/** Any Prisma client or interactive-transaction client for the app schema. */
export type BoardDbClient = PrismaClient;
type BoardTxClient = Prisma.TransactionClient;

/** Test seams for the guarded create; production callers never pass these. */
export type GuardedCreateDeps = {
  databaseUrl?: string | null;
  lockFormRow?: typeof lockFormRow;
  retry?: LockRetryOptions;
};

const boardInclude = {
  values: { select: { value: true, field: { select: { id: true, label: true } } } },
  formVersion: { select: { id: true, formId: true } },
} as const;

type BoardRow = Prisma.FormSubmissionGetPayload<{ include: typeof boardInclude }>;

export async function getPublishedManagementBoardForm(client: BoardDbClient | BoardTxClient = db) {
  return client.form.findFirst({
    where: { name: MANAGEMENT_BOARD_FORM_NAME, status: FormStatus.PUBLISHED },
    include: {
      versions: {
        orderBy: { versionNumber: "desc" },
        take: 1,
        include: { fields: { select: { id: true, label: true } } },
      },
    },
  });
}

function toActiveBoard(board: BoardRow, dayKey: string): ActiveManagementBoard {
  return {
    id: board.id,
    productionDayKey: board.productionDayKey ?? dayKey,
    storedProductionDayKey: board.productionDayKey,
    productionLineKey: board.productionLineKey ?? null,
    lifecycleStatus: board.lifecycleStatus ?? LifecycleStatus.ACTIVE,
    updatedAt: board.updatedAt,
    createdAt: board.createdAt,
    status: board.status,
    formVersionId: board.formVersionId,
    formId: board.formVersion.formId,
    values: board.values,
  };
}

/**
 * Candidate boards for a production day across all users: every keyed row for
 * the day plus recent legacy rows (no day key) matched later by Date / createdAt.
 */
async function loadBoardCandidates(
  client: BoardDbClient | BoardTxClient,
  formId: string,
  dayKey: string,
): Promise<BoardRow[]> {
  const [keyed, legacy] = await Promise.all([
    client.formSubmission.findMany({
      where: { productionDayKey: dayKey, formVersion: { formId } },
      orderBy: { createdAt: "desc" },
      include: boardInclude,
    }),
    client.formSubmission.findMany({
      where: { productionDayKey: null, formVersion: { formId } },
      orderBy: { createdAt: "desc" },
      take: 40,
      include: boardInclude,
    }),
  ]);
  return [...keyed, ...legacy];
}

function boardsForLine(rows: BoardRow[], dayKey: string, lineKey: string | null): BoardRow[] {
  return rows.filter(
    (row) =>
      lineKeysMatch(row.productionLineKey, lineKey) &&
      pickCanonicalBoard([row], dayKey, lineKey) !== null,
  );
}

/**
 * Archive ACTIVE boards for this line from earlier production days (or with no day key),
 * across all users. Does not change review status. Idempotent.
 */
async function archiveStaleBoardsForLine(
  client: BoardDbClient | BoardTxClient,
  formId: string,
  currentDayKey: string,
  lineKey: string | null,
): Promise<number> {
  const actives = await client.formSubmission.findMany({
    where: { lifecycleStatus: LifecycleStatus.ACTIVE, formVersion: { formId } },
    select: { id: true, productionDayKey: true, productionLineKey: true },
  });

  const toArchive = actives.filter(
    (row) =>
      lineKeysMatch(row.productionLineKey, lineKey) &&
      (row.productionDayKey == null || row.productionDayKey < currentDayKey),
  );
  if (toArchive.length === 0) return 0;

  await client.formSubmission.updateMany({
    where: { id: { in: toArchive.map((r) => r.id) } },
    data: { lifecycleStatus: LifecycleStatus.ARCHIVED },
  });
  return toArchive.length;
}

/**
 * Archive ACTIVE Management Boards for this line that are not for the given day.
 * Shared across users; `userId` is kept for existing callers.
 */
export async function archiveStaleActiveManagementBoards(
  _userId: string,
  currentDayKey: string,
  lineCode?: string | null,
): Promise<number> {
  const form = await db.form.findFirst({
    where: { name: MANAGEMENT_BOARD_FORM_NAME, status: FormStatus.PUBLISHED },
    select: { id: true },
  });
  if (!form) return 0;
  return archiveStaleBoardsForLine(db, form.id, currentDayKey, normalizeLineKey(lineCode));
}

async function createMinimalActiveBoard(
  tx: BoardTxClient,
  userId: string,
  formVersionId: string,
  fields: Array<{ id: string; label: string }>,
  dayKey: string,
  lineKey: string | null,
): Promise<BoardRow> {
  const fieldId = (label: string) => fields.find((f) => f.label === label)?.id;

  const valueCreates: Array<{ value: string; field: { connect: { id: string } } }> = [];
  const dateFieldId = fieldId(HEADER_FIELD_LABELS.date);
  if (dateFieldId) {
    valueCreates.push({ value: dayKey, field: { connect: { id: dateFieldId } } });
  }
  if (lineKey) {
    const lineFieldId = fieldId(HEADER_FIELD_LABELS.lineNo);
    if (lineFieldId) {
      valueCreates.push({ value: lineKey, field: { connect: { id: lineFieldId } } });
    }
  }

  return tx.formSubmission.create({
    data: {
      formVersionId,
      status: SubmissionStatus.PENDING,
      productionDayKey: dayKey,
      lifecycleStatus: LifecycleStatus.ACTIVE,
      productionLineKey: lineKey,
      createdBy: userId,
      updatedBy: userId,
      values: valueCreates.length > 0 ? { create: valueCreates } : undefined,
    },
    include: boardInclude,
  });
}

async function auditActor(tx: BoardTxClient, userId: string) {
  const user = await tx.user.findUnique({
    where: { id: userId },
    select: { fullName: true, role: true },
  });
  return { actorName: user?.fullName ?? "System", actorRole: user?.role ?? "SYSTEM" };
}

/** Inside the Form-row lock: pick the canonical board, create it if missing, fix metadata and archive duplicates. */
async function ensureBoardInLock(
  tx: BoardTxClient,
  userId: string,
  form: { id: string; versionId: string; fields: Array<{ id: string; label: string }> },
  dayKey: string,
  lineKey: string | null,
): Promise<BoardRow> {
  const matching = boardsForLine(await loadBoardCandidates(tx, form.id, dayKey), dayKey, lineKey);

  // Distinct stored keys that canonicalize to the same standard line must not be merged.
  const standard = toStandardAssemblyLineKey(lineKey);
  if (standard) {
    const rawKeys = distinctRawLineKeys(matching);
    if (rawKeys.length > 1) {
      throw new DuplicateCanonicalLineError(standard, rawKeys);
    }
  }

  const activeRows = matching.filter((row) => row.lifecycleStatus === LifecycleStatus.ACTIVE);
  let piBoardIds = new Set<string>();
  if (activeRows.length > 1) {
    const events = await tx.productionCountEvent.findMany({
      where: { submissionId: { in: activeRows.map((r) => r.id) } },
      select: { submissionId: true },
      distinct: ["submissionId"],
    });
    piBoardIds = new Set(events.map((e) => e.submissionId));
  }

  const ranked = matching.map((row) => ({ ...row, hasPiEvents: piBoardIds.has(row.id) }));
  const canonical = pickCanonicalBoard(ranked, dayKey, lineKey);

  if (!canonical) {
    return createMinimalActiveBoard(tx, userId, form.versionId, form.fields, dayKey, lineKey);
  }

  let board: BoardRow = canonical;
  const needsMetaUpdate =
    canonical.productionDayKey !== dayKey ||
    canonical.lifecycleStatus !== LifecycleStatus.ACTIVE ||
    canonical.productionLineKey !== lineKey;
  if (needsMetaUpdate) {
    board = await tx.formSubmission.update({
      where: { id: canonical.id },
      data: {
        productionDayKey: dayKey,
        lifecycleStatus: LifecycleStatus.ACTIVE,
        productionLineKey: lineKey,
      },
      include: boardInclude,
    });
  }

  const duplicates = activeRows.filter((row) => row.id !== board.id);
  if (duplicates.length > 0) {
    await tx.formSubmission.updateMany({
      where: { id: { in: duplicates.map((d) => d.id) } },
      data: { lifecycleStatus: LifecycleStatus.ARCHIVED },
    });
    const actor = await auditActor(tx, userId);
    for (const duplicate of duplicates) {
      await tx.auditLog.create({
        data: {
          action: AuditAction.PMB_DUPLICATE_ARCHIVED,
          entityType: "FormSubmission",
          entityId: duplicate.id,
          entityName: MANAGEMENT_BOARD_FORM_NAME,
          actorId: userId,
          actorName: actor.actorName,
          actorRole: actor.actorRole,
          details: {
            productionDayKey: dayKey,
            productionLineKey: lineKey,
            keptSubmissionId: board.id,
            createdBy: duplicate.createdBy,
          },
        },
      });
    }
  }

  return board;
}

/**
 * Ensure exactly one ACTIVE Management Board for the production day and line,
 * shared by all users. Creation is serialized by the Form-row lock with a
 * bounded retry on lock/busy errors. Does not alter review status.
 */
export async function ensureActiveManagementBoardWith(
  client: BoardDbClient,
  userId: string,
  options: EnsureActiveBoardOptions = {},
  deps: GuardedCreateDeps = {},
): Promise<ActiveManagementBoard> {
  const dayKey = getProductionDayKey(options.referenceDate ?? new Date());
  const normalized = normalizeLineKey(options.lineCode);
  // New writes for the three plant lines always use the short canonical key.
  const lineKey = toStandardAssemblyLineKey(normalized) ?? normalized;
  const databaseUrl = deps.databaseUrl === undefined ? process.env.DATABASE_URL : deps.databaseUrl;
  const lock = deps.lockFormRow ?? lockFormRow;

  const published = await getPublishedManagementBoardForm(client);
  const version = published?.versions[0];
  if (!published || !version) {
    throw new Error(
      `Published form "${MANAGEMENT_BOARD_FORM_NAME}" not found. Run db:seed.`,
    );
  }
  const form = { id: published.id, versionId: version.id, fields: version.fields };

  await archiveStaleBoardsForLine(client, form.id, dayKey, lineKey);

  const board = await withLockRetry(async () => {
    const matching = boardsForLine(
      await loadBoardCandidates(client, form.id, dayKey),
      dayKey,
      lineKey,
    );
    const standard = toStandardAssemblyLineKey(lineKey);
    if (standard) {
      const rawKeys = distinctRawLineKeys(matching);
      if (rawKeys.length > 1) {
        throw new DuplicateCanonicalLineError(standard, rawKeys);
      }
    }
    const canonical = pickCanonicalBoard(matching, dayKey, lineKey);
    const activeCount = matching.filter((r) => r.lifecycleStatus === LifecycleStatus.ACTIVE).length;
    if (
      canonical &&
      canonical.productionDayKey === dayKey &&
      canonical.lifecycleStatus === LifecycleStatus.ACTIVE &&
      canonical.productionLineKey === lineKey &&
      activeCount === 1
    ) {
      return canonical;
    }

    return client.$transaction(async (tx) => {
      await lock(tx, form.id, databaseUrl);
      return ensureBoardInLock(tx, userId, form, dayKey, lineKey);
    }, lockedTransactionOptions(databaseUrl));
  }, deps.retry);

  return toActiveBoard(board, dayKey);
}

/**
 * Ensure the shared ACTIVE Management Board for today's production day (+ optional line).
 * Signature used by the Pi production-count path; delegates to the guarded create.
 */
export async function ensureActiveManagementBoard(
  userId: string,
  options: EnsureActiveBoardOptions = {},
): Promise<ActiveManagementBoard> {
  return ensureActiveManagementBoardWith(db, userId, options);
}

/**
 * Read-only: the shared canonical board for (day, line), ACTIVE or ARCHIVED.
 * Never creates a board.
 */
export async function findCanonicalManagementBoard(
  dayKey: string,
  lineCode: string | null | undefined,
  client: BoardDbClient | BoardTxClient = db,
): Promise<ActiveManagementBoard | null> {
  const lineKey = normalizeLineKey(lineCode);
  const form = await client.form.findFirst({
    where: { name: MANAGEMENT_BOARD_FORM_NAME, status: FormStatus.PUBLISHED },
    select: { id: true },
  });
  if (!form) return null;
  const rows = await loadBoardCandidates(client, form.id, dayKey);
  const board = pickCanonicalBoard(rows, dayKey, lineKey);
  return board ? toActiveBoard(board, dayKey) : null;
}

/**
 * Resolve the shared ACTIVE board for today (+ line). Never returns ARCHIVED.
 * Prefer ensureActiveManagementBoard for writes; this is a read helper.
 */
export async function findActiveManagementBoard(
  _userId: string,
  options: EnsureActiveBoardOptions = {},
): Promise<ActiveManagementBoard | null> {
  const dayKey = getProductionDayKey(options.referenceDate ?? new Date());
  const board = await findCanonicalManagementBoard(dayKey, options.lineCode);
  if (!board || board.lifecycleStatus !== LifecycleStatus.ACTIVE) return null;
  if (board.productionDayKey !== dayKey) return null;
  return board;
}

/**
 * Shared board for a production day and line. Today: ensured (created once if missing).
 * Earlier days: read-only canonical lookup.
 */
export async function findLatestSameDayManagementBoardSubmission(
  userId: string,
  productionDayKey: string = getProductionDayKey(),
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- positional slot kept for existing callers
  _take = 20,
  lineKey?: string | null,
): Promise<SameDaySubmission | null> {
  const board =
    productionDayKey === getProductionDayKey()
      ? await ensureActiveManagementBoard(userId, { lineCode: lineKey })
      : await findCanonicalManagementBoard(productionDayKey, lineKey);
  if (!board) return null;
  return {
    id: board.id,
    createdAt: board.createdAt,
    values: board.values.map((v) => ({ value: v.value, field: { label: v.field.label } })),
  };
}

export function resolveProductionDayKeyFromValues(
  values: Array<{ value: string | null; field: { label: string } }>,
  createdAt: Date,
): string {
  const raw = getSubmissionDateFromValues(values);
  if (raw) {
    const trimmed = raw.trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) return trimmed.slice(0, 10);
  }
  return getProductionDayKey(createdAt);
}
