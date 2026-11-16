import {
  Prisma,
  SubmissionStatus,
  UserRole,
  type PrismaClient,
} from "@prisma/client";
import { getProductionDayKey } from "@mes/shared";
import {
  canCancelCategoryReport,
  canEditCategoryReport,
  CATEGORY_DEFECT_REPORT_NAME,
  CATEGORY_DEFECTS,
  categoryDefectIdempotencyKey,
  categoryReportMetadata,
  categoryShiftRows,
  dlrOwnedHourMessage,
  parseCategoryQuantities,
  resolveHourCategoryReportId,
  sumCategoryQuantities,
  type CategoryDefectKey,
  type CategoryShiftRow,
} from "@/lib/assembly/category-defect-report";
import { reportOwnsDefectCells } from "@/lib/assembly/manual-defect-entry";
import {
  metadataFromBoardValues,
  missingRequiredMetadataMessage,
  type AssemblyMetadata,
} from "@/lib/assembly/pmb-metadata";
import { AuditAction } from "@/lib/constants/audit-actions";
import { isProductionSlot, normalizeLineKey } from "@/lib/assembly/shared-records";
import {
  createProjectionDeps,
  dlrOwnedSlotLabels,
  getDlrV2Context,
  recalculateSlotInTx,
  type ProjectionActor,
  type ProjectionDeps,
  type ProjectionOutcome,
} from "@/lib/services/pmb-defect-projection.service";
import {
  lockedTransactionOptions,
  withLockRetry,
} from "@/lib/services/assembly-record-lock";

type TxClient = Prisma.TransactionClient;
type DbClient = PrismaClient | TxClient;

const METADATA_ENTRIES = [
  { key: "partName" as const, label: "Part Name", required: true },
  { key: "partNo" as const, label: "Part No.", required: true },
  { key: "lineNo" as const, label: "Line No.", required: false },
  { key: "process" as const, label: "Process", required: false },
];

export class CategoryDefectRejectedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CategoryDefectRejectedError";
  }
}

export type CategoryDefectWriteResult = {
  status: "created" | "exists" | "updated" | "cancelled";
  id: string;
  productionDayKey: string;
  slotLabel: string;
  lineKey: string | null;
  projection: ProjectionOutcome;
};

export type CategoryDefectHourReport = {
  id: string;
  status: SubmissionStatus;
  createdBy: string;
  reporterName: string;
  createdAt: string;
  total: number;
  canEdit: boolean;
  canCancel: boolean;
};

export type CategoryDefectFormModel = {
  productionDayKey: string;
  lineKey: string | null;
  slotLabel: string;
  process: string;
  lineNo: string;
  partName: string;
  partNo: string;
  message: string | null;
  report: {
    id: string;
    status: SubmissionStatus;
    createdBy: string;
    quantities: Record<CategoryDefectKey, number>;
    canEdit: boolean;
    canCancel: boolean;
  } | null;
  hourReports: CategoryDefectHourReport[];
};

function isAdmin(actor: ProjectionActor): boolean {
  return actor.role === UserRole.ADMIN || actor.role === "ADMIN";
}

function isP2002(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

function requireReportToken(reportId: string): string {
  const id = reportId.trim();
  if (!id || id.length > 80 || !/^[\w-]+$/.test(id)) {
    throw new CategoryDefectRejectedError("This category defect report could not be identified.");
  }
  return id;
}

function requireDay(day: string, now: Date): string {
  const key = day.trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) {
    throw new CategoryDefectRejectedError("Select the production day for this category defect report.");
  }
  if (key > getProductionDayKey(now)) {
    throw new CategoryDefectRejectedError(
      "A category defect report cannot be filed for a future production day.",
    );
  }
  return key;
}

function requireSlot(slotLabel: string): string {
  const slot = slotLabel.trim();
  if (!isProductionSlot(slot)) {
    throw new CategoryDefectRejectedError("Select an hourly slot for this category defect report.");
  }
  return slot;
}

function requireQuantities(input: Record<string, unknown>) {
  const parsed = parseCategoryQuantities(input);
  if (!parsed.ok) throw new CategoryDefectRejectedError(parsed.message);
  return parsed.quantities;
}

async function readBoardMetadata(
  client: DbClient,
  boardId: string | undefined,
): Promise<AssemblyMetadata | null> {
  if (!boardId) return null;
  const row = await client.formSubmission.findUnique({
    where: { id: boardId },
    select: { values: { select: { value: true, field: { select: { label: true } } } } },
  });
  if (!row) return null;
  return metadataFromBoardValues(
    row.values.map((item) => ({ label: item.field.label, value: item.value })),
  );
}

function quantityRows(quantities: Record<CategoryDefectKey, number>) {
  return CATEGORY_DEFECTS.map((category) => ({
    categoryKey: category.key,
    quantity: quantities[category.key],
  }));
}

function quantityMap(
  rows: Array<{ categoryKey: string; quantity: number }>,
): Record<CategoryDefectKey, number> {
  const quantities = {} as Record<CategoryDefectKey, number>;
  for (const category of CATEGORY_DEFECTS) quantities[category.key] = 0;
  for (const row of rows) {
    if (row.categoryKey in quantities) {
      quantities[row.categoryKey as CategoryDefectKey] = row.quantity;
    }
  }
  return quantities;
}

async function writeAudit(
  tx: TxClient,
  action: string,
  actor: ProjectionActor,
  report: { id: string; slotLabel: string; productionDayKey: string; productionLineKey: string | null },
  details: Record<string, unknown>,
) {
  await tx.auditLog.create({
    data: {
      action,
      entityType: "CategoryDefectReport",
      entityId: report.id,
      entityName: `${CATEGORY_DEFECT_REPORT_NAME} · ${report.slotLabel}`,
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.role,
      details: {
        categoryDefectReportId: report.id,
        productionDayKey: report.productionDayKey,
        productionLineKey: report.productionLineKey,
        slotLabel: report.slotLabel,
        ...details,
      },
    },
  });
}

async function projectSlot(
  tx: TxClient,
  deps: ProjectionDeps,
  input: {
    board: { id: string; formVersionId: string } | null;
    dayKey: string;
    lineKey: string | null;
    slotLabel: string;
    dlrFormId: string;
    cutoverDayKey: string | null;
    actor: ProjectionActor;
    reason: string;
    reportId: string;
  },
): Promise<ProjectionOutcome> {
  if (!input.board) return "no-board";
  if (!reportOwnsDefectCells(input.dayKey, input.cutoverDayKey)) return "legacy";
  const result = await recalculateSlotInTx(tx, {
    board: input.board,
    dayKey: input.dayKey,
    lineKey: input.lineKey,
    slotLabel: input.slotLabel,
    dlrFormId: input.dlrFormId,
    actor: input.actor,
    reason: input.reason,
    sourceSubmissionId: input.reportId,
    now: deps.now(),
  });
  return result.changed ? "applied" : "unchanged";
}

const reportSelect = {
  id: true,
  productionDayKey: true,
  productionLineKey: true,
  slotLabel: true,
  status: true,
  idempotencyKey: true,
  partName: true,
  partNo: true,
  lineNo: true,
  createdBy: true,
  quantities: { select: { categoryKey: true, quantity: true } },
} as const;

export async function createCategoryDefectReport(
  input: {
    reportId: string;
    productionDayKey: string;
    lineKey: string | null;
    slotLabel: string;
    quantities: Record<string, unknown>;
  },
  actor: ProjectionActor,
  deps: ProjectionDeps = createProjectionDeps(),
): Promise<CategoryDefectWriteResult> {
  const reportToken = requireReportToken(input.reportId);
  const dayKey = requireDay(input.productionDayKey, deps.now());
  const slotLabel = requireSlot(input.slotLabel);
  const lineKey = normalizeLineKey(input.lineKey);
  const quantities = requireQuantities(input.quantities);
  const idempotencyKey = categoryDefectIdempotencyKey(reportToken);
  const context = await getDlrV2Context(deps.client);
  const cutoverDayKey = context?.cutoverDayKey ?? null;
  const dlrFormId = context?.formId ?? "";

  const exists = async (): Promise<CategoryDefectWriteResult | null> => {
    const row = await deps.client.categoryDefectReport.findUnique({
      where: { idempotencyKey },
      select: { id: true, productionDayKey: true, productionLineKey: true, slotLabel: true },
    });
    if (!row) return null;
    return {
      status: "exists",
      id: row.id,
      productionDayKey: row.productionDayKey,
      slotLabel: row.slotLabel,
      lineKey: row.productionLineKey,
      projection: "not-projected",
    };
  };

  try {
    return await withLockRetry(async () => {
      const board = await deps.findBoard(dayKey, lineKey);
      return deps.client.$transaction(async (tx) => {
        if (board) await deps.lockBoard(tx, board.id, deps.databaseUrl);
        const again = await tx.categoryDefectReport.findUnique({
          where: { idempotencyKey },
          select: { id: true, productionDayKey: true, productionLineKey: true, slotLabel: true },
        });
        if (again) {
          return {
            status: "exists" as const,
            id: again.id,
            productionDayKey: again.productionDayKey,
            slotLabel: again.slotLabel,
            lineKey: again.productionLineKey,
            projection: "not-projected" as const,
          };
        }

        if (context) {
          const owned = await dlrOwnedSlotLabels(tx, dlrFormId, dayKey, lineKey);
          if (owned.has(slotLabel)) throw new CategoryDefectRejectedError(dlrOwnedHourMessage(slotLabel));
        }

        const resolution = categoryReportMetadata({
          board: await readBoardMetadata(tx, board?.id),
          lineKey,
        });
        const metadataError = missingRequiredMetadataMessage(resolution, METADATA_ENTRIES);
        if (metadataError) throw new CategoryDefectRejectedError(metadataError);

        const created = await tx.categoryDefectReport.create({
          data: {
            productionDayKey: dayKey,
            productionLineKey: lineKey,
            slotLabel,
            status: SubmissionStatus.PENDING,
            idempotencyKey,
            partName: resolution.applied.partName,
            partNo: resolution.applied.partNo,
            lineNo: resolution.applied.lineNo,
            createdBy: actor.id,
            updatedBy: actor.id,
            quantities: { create: quantityRows(quantities) },
          },
          select: { id: true },
        });
        const report = {
          id: created.id,
          slotLabel,
          productionDayKey: dayKey,
          productionLineKey: lineKey,
        };
        await writeAudit(tx, AuditAction.SUBMISSION_CREATED, actor, report, {
          reportName: CATEGORY_DEFECT_REPORT_NAME,
        });
        const projection = await projectSlot(tx, deps, {
          board,
          dayKey,
          lineKey,
          slotLabel,
          dlrFormId,
          cutoverDayKey,
          actor,
          reason: "category-created",
          reportId: created.id,
        });
        return {
          status: "created" as const,
          id: created.id,
          productionDayKey: dayKey,
          slotLabel,
          lineKey,
          projection,
        };
      }, lockedTransactionOptions(deps.databaseUrl));
    }, deps.retry);
  } catch (error) {
    if (!isP2002(error)) throw error;
    const existing = await exists();
    if (!existing) throw error;
    return existing;
  }
}

async function loadReport(client: DbClient, id: string) {
  const report = await client.categoryDefectReport.findUnique({
    where: { id },
    select: reportSelect,
  });
  if (!report) throw new CategoryDefectRejectedError("Category defect report not found.");
  return report;
}

export async function updateCategoryDefectReport(
  input: { id: string; quantities: Record<string, unknown> },
  actor: ProjectionActor,
  deps: ProjectionDeps = createProjectionDeps(),
): Promise<CategoryDefectWriteResult> {
  const quantities = requireQuantities(input.quantities);
  const current = await loadReport(deps.client, input.id);
  if (!canEditCategoryReport(current.status, isAdmin(actor))) {
    throw new CategoryDefectRejectedError("You do not have permission to edit this category defect report.");
  }
  const context = await getDlrV2Context(deps.client);
  const lineKey = normalizeLineKey(current.productionLineKey);

  return withLockRetry(async () => {
    const board = await deps.findBoard(current.productionDayKey, lineKey);
    return deps.client.$transaction(async (tx) => {
      if (board) await deps.lockBoard(tx, board.id, deps.databaseUrl);
      const report = await loadReport(tx, input.id);
      if (!canEditCategoryReport(report.status, isAdmin(actor))) {
        throw new CategoryDefectRejectedError("You do not have permission to edit this category defect report.");
      }
      const resolution = categoryReportMetadata({
        board: await readBoardMetadata(tx, board?.id),
        snapshot: report,
        lineKey,
      });
      const metadataError = missingRequiredMetadataMessage(resolution, METADATA_ENTRIES);
      if (metadataError) throw new CategoryDefectRejectedError(metadataError);
      await tx.categoryDefectQuantity.deleteMany({ where: { reportId: report.id } });
      await tx.categoryDefectReport.update({
        where: { id: report.id },
        data: {
          updatedBy: actor.id,
          partName: resolution.applied.partName,
          partNo: resolution.applied.partNo,
          lineNo: resolution.applied.lineNo,
          quantities: { create: quantityRows(quantities) },
        },
      });
      await writeAudit(tx, AuditAction.SUBMISSION_UPDATED, actor, report, {
        reportName: CATEGORY_DEFECT_REPORT_NAME,
      });
      const projection = await projectSlot(tx, deps, {
        board,
        dayKey: report.productionDayKey,
        lineKey,
        slotLabel: report.slotLabel,
        dlrFormId: context?.formId ?? "",
        cutoverDayKey: context?.cutoverDayKey ?? null,
        actor,
        reason: "category-edited",
        reportId: report.id,
      });
      return {
        status: "updated" as const,
        id: report.id,
        productionDayKey: report.productionDayKey,
        slotLabel: report.slotLabel,
        lineKey,
        projection,
      };
    }, lockedTransactionOptions(deps.databaseUrl));
  }, deps.retry);
}

export async function cancelCategoryDefectReport(
  id: string,
  actor: ProjectionActor,
  deps: ProjectionDeps = createProjectionDeps(),
): Promise<CategoryDefectWriteResult> {
  const current = await loadReport(deps.client, id);
  if (!canCancelCategoryReport(current, actor.id, isAdmin(actor))) {
    throw new CategoryDefectRejectedError(
      current.status === SubmissionStatus.CANCELLED
        ? "This category defect report is already cancelled."
        : "You do not have permission to cancel this category defect report.",
    );
  }
  const context = await getDlrV2Context(deps.client);
  const lineKey = normalizeLineKey(current.productionLineKey);

  return withLockRetry(async () => {
    const board = await deps.findBoard(current.productionDayKey, lineKey);
    return deps.client.$transaction(async (tx) => {
      if (board) await deps.lockBoard(tx, board.id, deps.databaseUrl);
      const report = await loadReport(tx, id);
      if (!canCancelCategoryReport(report, actor.id, isAdmin(actor))) {
        throw new CategoryDefectRejectedError(
          report.status === SubmissionStatus.CANCELLED
            ? "This category defect report is already cancelled."
            : "You do not have permission to cancel this category defect report.",
        );
      }
      await tx.categoryDefectReport.update({
        where: { id: report.id },
        data: { status: SubmissionStatus.CANCELLED, updatedBy: actor.id },
      });
      await writeAudit(tx, AuditAction.SUBMISSION_STATUS_CHANGED, actor, report, {
        reportName: CATEGORY_DEFECT_REPORT_NAME,
        previousStatus: report.status,
        status: SubmissionStatus.CANCELLED,
      });
      const projection = await projectSlot(tx, deps, {
        board,
        dayKey: report.productionDayKey,
        lineKey,
        slotLabel: report.slotLabel,
        dlrFormId: context?.formId ?? "",
        cutoverDayKey: context?.cutoverDayKey ?? null,
        actor,
        reason: "category-cancelled",
        reportId: report.id,
      });
      return {
        status: "cancelled" as const,
        id: report.id,
        productionDayKey: report.productionDayKey,
        slotLabel: report.slotLabel,
        lineKey,
        projection,
      };
    }, lockedTransactionOptions(deps.databaseUrl));
  }, deps.retry);
}

export async function changeCategoryDefectStatus(
  input: { id: string; status: SubmissionStatus },
  actor: ProjectionActor,
  deps: ProjectionDeps = createProjectionDeps(),
): Promise<CategoryDefectWriteResult> {
  if (!isAdmin(actor)) {
    throw new CategoryDefectRejectedError(
      "You do not have permission to change this category defect report.",
    );
  }
  if (!Object.values(SubmissionStatus).includes(input.status)) {
    throw new CategoryDefectRejectedError("That status is not available for a category defect report.");
  }
  const current = await loadReport(deps.client, input.id);
  const context = await getDlrV2Context(deps.client);
  const lineKey = normalizeLineKey(current.productionLineKey);

  return withLockRetry(async () => {
    const board = await deps.findBoard(current.productionDayKey, lineKey);
    return deps.client.$transaction(async (tx) => {
      if (board) await deps.lockBoard(tx, board.id, deps.databaseUrl);
      const report = await loadReport(tx, input.id);
      if (report.status === input.status) {
        return {
          status: "updated" as const,
          id: report.id,
          productionDayKey: report.productionDayKey,
          slotLabel: report.slotLabel,
          lineKey,
          projection: "unchanged" as const,
        };
      }
      await tx.categoryDefectReport.update({
        where: { id: report.id },
        data: { status: input.status, updatedBy: actor.id },
      });
      await writeAudit(tx, AuditAction.SUBMISSION_STATUS_CHANGED, actor, report, {
        reportName: CATEGORY_DEFECT_REPORT_NAME,
        previousStatus: report.status,
        status: input.status,
      });
      const projection = await projectSlot(tx, deps, {
        board,
        dayKey: report.productionDayKey,
        lineKey,
        slotLabel: report.slotLabel,
        dlrFormId: context?.formId ?? "",
        cutoverDayKey: context?.cutoverDayKey ?? null,
        actor,
        reason: "category-status",
        reportId: report.id,
      });
      return {
        status: input.status === SubmissionStatus.CANCELLED ? ("cancelled" as const) : ("updated" as const),
        id: report.id,
        productionDayKey: report.productionDayKey,
        slotLabel: report.slotLabel,
        lineKey,
        projection,
      };
    }, lockedTransactionOptions(deps.databaseUrl));
  }, deps.retry);
}

export async function categoryDefectTable(
  productionDayKey: string,
  lineKey: string | null,
  deps: ProjectionDeps = createProjectionDeps(),
): Promise<CategoryShiftRow[]> {
  const dayKey = productionDayKey.trim().slice(0, 10);
  const line = normalizeLineKey(lineKey);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dayKey)) {
    return categoryShiftRows([], { dayKey, lineKey: line, dlrOwnedSlots: new Set() });
  }
  const context = await getDlrV2Context(deps.client);
  const [reports, owned] = await Promise.all([
    deps.client.categoryDefectReport.findMany({
      where: {
        productionDayKey: dayKey,
        productionLineKey: line,
        status: { not: SubmissionStatus.CANCELLED },
      },
      select: {
        productionDayKey: true,
        productionLineKey: true,
        slotLabel: true,
        status: true,
        quantities: { select: { categoryKey: true, quantity: true } },
      },
    }),
    context
      ? dlrOwnedSlotLabels(deps.client, context.formId, dayKey, line)
      : Promise.resolve(new Set<string>()),
  ]);
  return categoryShiftRows(reports, { dayKey, lineKey: line, dlrOwnedSlots: owned });
}

export async function loadCategoryDefectForm(
  input: {
    productionDayKey: string;
    lineKey: string | null;
    slotLabel: string;
    reportId?: string | null;
    viewerId: string;
    viewerIsAdmin: boolean;
  },
  deps: ProjectionDeps = createProjectionDeps(),
): Promise<CategoryDefectFormModel> {
  const dayKey = requireDay(input.productionDayKey, deps.now());
  const slotLabel = requireSlot(input.slotLabel);
  const lineKey = normalizeLineKey(input.lineKey);
  const board = await deps.findBoard(dayKey, lineKey);
  const rows = await deps.client.categoryDefectReport.findMany({
    where: { productionDayKey: dayKey, productionLineKey: lineKey, slotLabel },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      status: true,
      createdBy: true,
      createdAt: true,
      creator: { select: { fullName: true } },
      quantities: { select: { quantity: true } },
    },
  });
  const resolvedId = resolveHourCategoryReportId(rows, input.reportId);
  const report = resolvedId ? await loadReport(deps.client, resolvedId) : null;
  if (
    report &&
    (report.productionDayKey !== dayKey ||
      report.slotLabel !== slotLabel ||
      normalizeLineKey(report.productionLineKey) !== lineKey)
  ) {
    throw new CategoryDefectRejectedError("That category defect report is for a different hour.");
  }
  const resolution = categoryReportMetadata({
    board: await readBoardMetadata(deps.client, board?.id),
    snapshot: report,
    lineKey,
  });
  return {
    productionDayKey: dayKey,
    lineKey,
    slotLabel,
    process: resolution.applied.process,
    lineNo: resolution.applied.lineNo,
    partName: resolution.applied.partName,
    partNo: resolution.applied.partNo,
    message: resolution.message,
    report: report
      ? {
          id: report.id,
          status: report.status,
          createdBy: report.createdBy,
          quantities: quantityMap(report.quantities),
          canEdit: canEditCategoryReport(report.status, input.viewerIsAdmin),
          canCancel: canCancelCategoryReport(report, input.viewerId, input.viewerIsAdmin),
        }
      : null,
    hourReports: rows.map((row) => ({
      id: row.id,
      status: row.status,
      createdBy: row.createdBy,
      reporterName: row.creator?.fullName ?? "",
      createdAt: row.createdAt.toISOString(),
      total: sumCategoryQuantities(row.quantities),
      canEdit: canEditCategoryReport(row.status, input.viewerIsAdmin),
      canCancel: canCancelCategoryReport(row, input.viewerId, input.viewerIsAdmin),
    })),
  };
}
