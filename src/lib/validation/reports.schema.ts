import { SubmissionStatus } from "@prisma/client";
import { z } from "zod";

export const REPORT_TYPES = [
  "submissions-summary",
  "form-activity",
  "user-activity",
  "workflow-case",
] as const;

export type ReportType = (typeof REPORT_TYPES)[number];

export const reportFiltersSchema = z.object({
  dateFrom: z.coerce.date().optional(),
  dateTo: z.coerce.date().optional(),
  formId: z.string().optional(),
  userId: z.string().optional(),
  status: z.nativeEnum(SubmissionStatus).optional(),
});

export type ReportFiltersInput = z.infer<typeof reportFiltersSchema>;
