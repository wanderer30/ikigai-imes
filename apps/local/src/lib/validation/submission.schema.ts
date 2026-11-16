import { SubmissionStatus } from "@prisma/client";
import { z } from "zod";

export const submissionValueSchema = z.object({
  fieldId: z.string(),
  value: z.union([z.string(), z.number(), z.boolean(), z.null()]),
});

export const createSubmissionSchema = z.object({
  formVersionId: z.string(),
  values: z.array(submissionValueSchema),
});

export const updateSubmissionSchema = z.object({
  status: z.nativeEnum(SubmissionStatus),
  /** Status shown when the form was loaded; a save only changes status if it is still current. */
  baseStatus: z.nativeEnum(SubmissionStatus).optional(),
  values: z.array(submissionValueSchema),
  /** ISO timestamp of FormSubmission.updatedAt when the form was loaded. */
  expectedUpdatedAt: z.string().min(1).optional(),
  /** PMB: value of each submitted field when the form was loaded (per-field conflict check). */
  baseValues: z.array(z.object({ fieldId: z.string(), value: z.string() })).optional(),
  /** DLR hour correction. The server accepts only a shift-schedule slot label. */
  destinationSlot: z.string().optional(),
});

export const submissionQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  status: z.nativeEnum(SubmissionStatus).optional(),
  search: z.string().optional(),
  sortBy: z.enum(["createdAt", "updatedAt", "status"]).default("createdAt"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});

export const submissionFiltersSchema = submissionQuerySchema.extend({
  formId: z.string().optional(),
  dateFrom: z.coerce.date().optional(),
  dateTo: z.coerce.date().optional(),
  /** Filter by Management Board production-day key (YYYY-MM-DD). */
  productionDayKey: z.string().optional(),
  lifecycleStatus: z.enum(["ACTIVE", "ARCHIVED"]).optional(),
});

export type CreateSubmissionInput = z.infer<typeof createSubmissionSchema>;
export type UpdateSubmissionInput = z.infer<typeof updateSubmissionSchema>;
export type SubmissionQueryInput = z.infer<typeof submissionQuerySchema>;
export type SubmissionFiltersInput = z.infer<typeof submissionFiltersSchema>;
