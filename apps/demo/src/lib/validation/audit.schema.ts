import { z } from "zod";
import { getActionsForCategory } from "@/lib/constants/audit-actions";

export const auditLogFiltersSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
  search: z.string().optional(),
  action: z.string().optional(),
  category: z.string().optional(),
  entityType: z.string().optional(),
  actorId: z.string().optional(),
  dateFrom: z.coerce.date().optional(),
  dateTo: z.coerce.date().optional(),
});

export type AuditLogFiltersInput = z.infer<typeof auditLogFiltersSchema>;
