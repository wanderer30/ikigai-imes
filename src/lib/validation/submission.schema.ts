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
  values: z.array(submissionValueSchema),
});

export const submissionQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(10),
  status: z.nativeEnum(SubmissionStatus).optional(),
  search: z.string().optional(),
  sortBy: z.enum(["createdAt", "updatedAt", "status"]).default("createdAt"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});

export type CreateSubmissionInput = z.infer<typeof createSubmissionSchema>;
export type UpdateSubmissionInput = z.infer<typeof updateSubmissionSchema>;
export type SubmissionQueryInput = z.infer<typeof submissionQuerySchema>;
