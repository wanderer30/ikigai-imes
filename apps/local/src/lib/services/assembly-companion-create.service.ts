import {
  LifecycleStatus,
  SubmissionStatus,
  type Prisma,
  type PrismaClient,
} from "@prisma/client";
import { DATE_FIELD_LABELS, getProductionDayKey } from "@mes/shared";
import {
  distinctRawLineKeys,
  hasAmbiguousCanonicalLineIdentity,
  normalizeLineKey,
  pickCanonicalBoard,
  pickCanonicalPcrForLine,
} from "@/lib/assembly/shared-records";
import {
  DuplicateCanonicalLineError,
  toStandardAssemblyLineKey,
} from "@/lib/assembly/standard-assembly-lines";
import { db } from "@/lib/db";
import type { GuardedCreateDeps } from "@/lib/services/active-management-board.service";
import {
  lockFormRow,
  lockedTransactionOptions,
  withLockRetry,
} from "@/lib/services/assembly-record-lock";

type Client = PrismaClient | Prisma.TransactionClient;

export type GuardedCreateResult = {
  status: "created" | "exists";
  submissionId: string;
};

export class SharedRecordExistsError extends Error {
  constructor(
    readonly existingSubmissionId: string,
    message: string,
  ) {
    super(message);
    this.name = "SharedRecordExistsError";
  }
}

const DATE_LABELS: string[] = [...DATE_FIELD_LABELS];

const candidateSelect = {
  id: true,
  productionDayKey: true,
  productionLineKey: true,
  lifecycleStatus: true,
  createdAt: true,
  updatedAt: true,
  values: {
    where: { field: { label: { in: DATE_LABELS } } },
    select: { value: true, field: { select: { label: true } } },
  },
} as const;

/** Keyed rows for the day plus recent legacy rows (no day key), across all creators. */
async function loadCandidates(client: Client, formId: string, dayKey: string) {
  const [keyed, legacy] = await Promise.all([
    client.formSubmission.findMany({
      where: { productionDayKey: dayKey, formVersion: { formId } },
      select: candidateSelect,
    }),
    client.formSubmission.findMany({
      where: { productionDayKey: null, formVersion: { formId } },
      orderBy: { createdAt: "desc" },
      take: 40,
      select: candidateSelect,
    }),
  ]);
  return [...keyed, ...legacy];
}

type CreateInput = {
  formId: string;
  formVersionId: string;
  values: Array<{ fieldId: string; value: string }>;
  dayKey: string;
};

async function guardedCreate(
  client: PrismaClient,
  input: CreateInput,
  userId: string,
  findExisting: (tx: Client) => Promise<{ id: string } | null>,
  extraData: Pick<
    Prisma.FormSubmissionUncheckedCreateInput,
    "productionLineKey" | "lifecycleStatus"
  >,
  deps: GuardedCreateDeps,
): Promise<GuardedCreateResult> {
  const databaseUrl = deps.databaseUrl === undefined ? process.env.DATABASE_URL : deps.databaseUrl;
  const lock = deps.lockFormRow ?? lockFormRow;

  return withLockRetry(async () => {
    const fast = await findExisting(client);
    if (fast) return { status: "exists" as const, submissionId: fast.id };

    return client.$transaction(async (tx) => {
      await lock(tx, input.formId, databaseUrl);
      const again = await findExisting(tx);
      if (again) return { status: "exists" as const, submissionId: again.id };

      const created = await tx.formSubmission.create({
        data: {
          formVersionId: input.formVersionId,
          status: SubmissionStatus.PENDING,
          productionDayKey: input.dayKey,
          ...extraData,
          createdBy: userId,
          updatedBy: userId,
          values: { create: input.values },
        },
        select: { id: true },
      });
      return { status: "created" as const, submissionId: created.id };
    }, lockedTransactionOptions(databaseUrl));
  }, deps.retry);
}

/**
 * One PCR (Assembly) per (production day, assembly line), shared by all users.
 * Ambiguous historical PCRs (null / non-standard line) are never claimed.
 */
export async function createPcrGuarded(
  input: CreateInput & { sourceLineKey: string | null },
  userId: string,
  client: PrismaClient = db,
  deps: GuardedCreateDeps = {},
): Promise<GuardedCreateResult> {
  const lineKey =
    toStandardAssemblyLineKey(input.sourceLineKey) ?? normalizeLineKey(input.sourceLineKey);
  if (lineKey === null) {
    throw new Error("A standard assembly line is required to create a Production Control Record.");
  }
  return guardedCreate(
    client,
    input,
    userId,
    async (c) => {
      const candidates = await loadCandidates(c, input.formId, input.dayKey);
      if (hasAmbiguousCanonicalLineIdentity(candidates, input.dayKey, lineKey)) {
        const matching = candidates.filter(
          (row) =>
            row.productionDayKey === input.dayKey &&
            (toStandardAssemblyLineKey(row.productionLineKey) ??
              normalizeLineKey(row.productionLineKey)) ===
              (toStandardAssemblyLineKey(lineKey) ?? lineKey),
        );
        throw new DuplicateCanonicalLineError(
          toStandardAssemblyLineKey(lineKey) ?? lineKey,
          distinctRawLineKeys(matching),
          `Multiple Production Control Records map to Assembly Line ${toStandardAssemblyLineKey(lineKey) ?? lineKey}. Review them manually before continuing.`,
        );
      }
      return pickCanonicalPcrForLine(candidates, input.dayKey, lineKey);
    },
    { productionLineKey: toStandardAssemblyLineKey(lineKey) ?? lineKey },
    deps,
  );
}

/** Generic PMB create path (standalone fill page): one board per (day, line), keyed and shared. */
export async function createManagementBoardGuarded(
  input: CreateInput & { lineKey: string | null },
  userId: string,
  client: PrismaClient = db,
  deps: GuardedCreateDeps = {},
): Promise<GuardedCreateResult> {
  const lineKey = normalizeLineKey(input.lineKey);
  return guardedCreate(
    client,
    input,
    userId,
    async (c) =>
      pickCanonicalBoard(await loadCandidates(c, input.formId, input.dayKey), input.dayKey, lineKey),
    {
      productionLineKey: lineKey,
      lifecycleStatus:
        input.dayKey === getProductionDayKey() ? LifecycleStatus.ACTIVE : LifecycleStatus.ARCHIVED,
    },
    deps,
  );
}
