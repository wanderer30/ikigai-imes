import {
  FormStatus,
  LifecycleStatus,
  SubmissionStatus,
} from "@prisma/client";
import {
  getProductionDayKey,
  getSubmissionDateFromValues,
  isSubmissionForProductionDay,
} from "@mes/shared";
import {
  HEADER_FIELD_LABELS,
  MANAGEMENT_BOARD_FORM_NAME,
} from "@/lib/constants/management-board";
import { db } from "@/lib/db";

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
  productionLineKey: string | null;
  lifecycleStatus: LifecycleStatus;
  updatedAt: Date;
  createdAt: Date;
  status: SubmissionStatus;
  formVersionId: string;
  formId: string;
  values: Array<{ value: string | null; field: { id: string; label: string } }>;
};

function normalizeLineKey(lineCode?: string | null): string | null {
  if (lineCode == null) return null;
  const trimmed = lineCode.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function lineKeysMatch(
  a: string | null | undefined,
  b: string | null | undefined,
): boolean {
  return normalizeLineKey(a) === normalizeLineKey(b);
}

async function getPublishedManagementBoardForm() {
  return db.form.findFirst({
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

/**
 * Archive ACTIVE Management Boards for this user that are not for the given day
 * (and line). Does not change review status. Idempotent.
 */
export async function archiveStaleActiveManagementBoards(
  userId: string,
  currentDayKey: string,
  lineCode?: string | null,
): Promise<number> {
  const lineKey = normalizeLineKey(lineCode);
  const mgmtForm = await db.form.findFirst({
    where: { name: MANAGEMENT_BOARD_FORM_NAME, status: FormStatus.PUBLISHED },
    select: { id: true },
  });
  if (!mgmtForm) return 0;

  const actives = await db.formSubmission.findMany({
    where: {
      createdBy: userId,
      lifecycleStatus: LifecycleStatus.ACTIVE,
      formVersion: { formId: mgmtForm.id },
    },
    select: { id: true, productionDayKey: true, productionLineKey: true },
  });

  const toArchive = actives.filter(
    (row) =>
      lineKeysMatch(row.productionLineKey, lineKey) &&
      row.productionDayKey !== currentDayKey,
  );

  if (toArchive.length === 0) return 0;

  await db.formSubmission.updateMany({
    where: { id: { in: toArchive.map((r) => r.id) } },
    data: { lifecycleStatus: LifecycleStatus.ARCHIVED },
  });

  return toArchive.length;
}

async function findCanonicalBoardForDay(
  userId: string,
  formId: string,
  dayKey: string,
  lineKey: string | null,
) {
  const byKey = await db.formSubmission.findMany({
    where: {
      createdBy: userId,
      productionDayKey: dayKey,
      formVersion: { formId },
    },
    orderBy: { createdAt: "desc" },
    include: {
      values: { select: { value: true, field: { select: { id: true, label: true } } } },
      formVersion: { select: { id: true, formId: true } },
    },
  });

  const lineMatches = byKey.filter((s) =>
    lineKeysMatch(s.productionLineKey, lineKey),
  );
  if (lineMatches.length > 0) return lineMatches[0]!;

  // Legacy rows without productionDayKey yet: match via Date / createdAt.
  const legacy = await db.formSubmission.findMany({
    where: {
      createdBy: userId,
      formVersion: { formId },
      OR: [{ productionDayKey: null }, { productionDayKey: dayKey }],
    },
    orderBy: { createdAt: "desc" },
    take: 40,
    include: {
      values: { select: { value: true, field: { select: { id: true, label: true } } } },
      formVersion: { select: { id: true, formId: true } },
    },
  });

  return (
    legacy.find(
      (s) =>
        lineKeysMatch(s.productionLineKey, lineKey) &&
        isSubmissionForProductionDay(s.values, s.createdAt, dayKey),
    ) ?? null
  );
}

async function createMinimalActiveBoard(
  userId: string,
  formVersionId: string,
  fields: Array<{ id: string; label: string }>,
  dayKey: string,
  lineKey: string | null,
) {
  const fieldId = (label: string) => fields.find((f) => f.label === label)?.id;

  const valueCreates: Array<{
    value: string;
    field: { connect: { id: string } };
  }> = [];
  const dateFieldId = fieldId(HEADER_FIELD_LABELS.date);
  if (dateFieldId) {
    valueCreates.push({
      value: dayKey,
      field: { connect: { id: dateFieldId } },
    });
  }
  if (lineKey) {
    const lineFieldId = fieldId(HEADER_FIELD_LABELS.lineNo);
    if (lineFieldId) {
      valueCreates.push({
        value: lineKey,
        field: { connect: { id: lineFieldId } },
      });
    }
  }

  return db.formSubmission.create({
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
    include: {
      values: { select: { value: true, field: { select: { id: true, label: true } } } },
      formVersion: { select: { id: true, formId: true } },
    },
  });
}

/**
 * Ensure exactly one ACTIVE Management Board for this user + production day (+ optional line).
 * Archives stale ACTIVE boards for other days. Does not alter review status.
 * Idempotent — safe after downtime / late first access / Pi first event.
 */
export async function ensureActiveManagementBoard(
  userId: string,
  options: EnsureActiveBoardOptions = {},
): Promise<ActiveManagementBoard> {
  const dayKey = getProductionDayKey(options.referenceDate ?? new Date());
  const lineKey = normalizeLineKey(options.lineCode);

  const form = await getPublishedManagementBoardForm();
  if (!form?.versions[0]) {
    throw new Error(
      `Published form "${MANAGEMENT_BOARD_FORM_NAME}" not found. Run db:seed.`,
    );
  }
  const version = form.versions[0];

  await archiveStaleActiveManagementBoards(userId, dayKey, lineKey);

  let board = await findCanonicalBoardForDay(userId, form.id, dayKey, lineKey);

  if (!board) {
    board = await createMinimalActiveBoard(
      userId,
      version.id,
      version.fields,
      dayKey,
      lineKey,
    );
  } else {
    const needsMetaUpdate =
      board.productionDayKey !== dayKey ||
      board.lifecycleStatus !== LifecycleStatus.ACTIVE ||
      !lineKeysMatch(board.productionLineKey, lineKey);

    if (needsMetaUpdate) {
      board = await db.formSubmission.update({
        where: { id: board.id },
        data: {
          productionDayKey: dayKey,
          lifecycleStatus: LifecycleStatus.ACTIVE,
          productionLineKey: lineKey,
          // Do not touch review status
        },
        include: {
          values: {
            select: { value: true, field: { select: { id: true, label: true } } },
          },
          formVersion: { select: { id: true, formId: true } },
        },
      });
    }

    // Demote other same-day duplicates for this line to ARCHIVED (keep data).
    await db.formSubmission.updateMany({
      where: {
        createdBy: userId,
        formVersion: { formId: form.id },
        productionDayKey: dayKey,
        id: { not: board.id },
        lifecycleStatus: LifecycleStatus.ACTIVE,
      },
      data: { lifecycleStatus: LifecycleStatus.ARCHIVED },
    });
  }

  return {
    id: board.id,
    productionDayKey: board.productionDayKey ?? dayKey,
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
 * Resolve the ACTIVE board for Pi counting. Never returns ARCHIVED.
 * Prefer ensureActiveManagementBoard for writes; this is a read helper.
 */
export async function findActiveManagementBoard(
  userId: string,
  options: EnsureActiveBoardOptions = {},
): Promise<ActiveManagementBoard | null> {
  const dayKey = getProductionDayKey(options.referenceDate ?? new Date());
  const lineKey = normalizeLineKey(options.lineCode);

  const form = await db.form.findFirst({
    where: { name: MANAGEMENT_BOARD_FORM_NAME, status: FormStatus.PUBLISHED },
    select: { id: true },
  });
  if (!form) return null;

  const board = await db.formSubmission.findFirst({
    where: {
      createdBy: userId,
      productionDayKey: dayKey,
      lifecycleStatus: LifecycleStatus.ACTIVE,
      formVersion: { formId: form.id },
      ...(lineKey
        ? { productionLineKey: lineKey }
        : { OR: [{ productionLineKey: null }, { productionLineKey: "" }] }),
    },
    orderBy: { createdAt: "desc" },
    include: {
      values: { select: { value: true, field: { select: { id: true, label: true } } } },
      formVersion: { select: { id: true, formId: true } },
    },
  });

  if (!board) return null;

  return {
    id: board.id,
    productionDayKey: board.productionDayKey ?? dayKey,
    productionLineKey: board.productionLineKey ?? null,
    lifecycleStatus: LifecycleStatus.ACTIVE,
    updatedAt: board.updatedAt,
    createdAt: board.createdAt,
    status: board.status,
    formVersionId: board.formVersionId,
    formId: board.formVersion.formId,
    values: board.values,
  };
}

/** Prefer ensureActiveManagementBoard / findActiveManagementBoard for new code. */
export async function findLatestSameDayManagementBoardSubmission(
  userId: string,
  productionDayKey: string = getProductionDayKey(),
  take = 20,
): Promise<SameDaySubmission | null> {
  if (productionDayKey === getProductionDayKey()) {
    const ensured = await ensureActiveManagementBoard(userId);
    return {
      id: ensured.id,
      createdAt: ensured.createdAt,
      values: ensured.values.map((v) => ({
        value: v.value,
        field: { label: v.field.label },
      })),
    };
  }

  const mgmtForm = await db.form.findFirst({
    where: { name: MANAGEMENT_BOARD_FORM_NAME, status: FormStatus.PUBLISHED },
    select: { id: true },
  });
  if (!mgmtForm) return null;

  const submissions = await db.formSubmission.findMany({
    where: {
      createdBy: userId,
      formVersion: { formId: mgmtForm.id },
      OR: [{ productionDayKey }, { productionDayKey: null }],
    },
    orderBy: { createdAt: "desc" },
    take,
    select: {
      id: true,
      createdAt: true,
      productionDayKey: true,
      lifecycleStatus: true,
      values: {
        select: {
          value: true,
          field: { select: { label: true } },
        },
      },
    },
  });

  const active = submissions.find(
    (s) =>
      s.lifecycleStatus === LifecycleStatus.ACTIVE &&
      (s.productionDayKey === productionDayKey ||
        isSubmissionForProductionDay(s.values, s.createdAt, productionDayKey)),
  );
  if (active) {
    return { id: active.id, createdAt: active.createdAt, values: active.values };
  }

  const match =
    submissions.find(
      (s) =>
        s.productionDayKey === productionDayKey ||
        isSubmissionForProductionDay(s.values, s.createdAt, productionDayKey),
    ) ?? null;

  return match
    ? { id: match.id, createdAt: match.createdAt, values: match.values }
    : null;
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
