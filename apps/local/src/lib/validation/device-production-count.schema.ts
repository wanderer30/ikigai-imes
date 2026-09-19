import { z } from "zod";

export const productionCountBodySchema = z.object({
  deviceCode: z.string().trim().min(1, "deviceCode is required").max(64),
  quantity: z
    .number()
    .int("quantity must be an integer")
    .positive("quantity must be a positive integer")
    .max(1000, "quantity exceeds maximum allowed per event"),
  eventId: z.string().trim().min(1, "eventId is required").max(128),
  timestamp: z.string().trim().min(1, "timestamp is required"),
});

export type ProductionCountBody = z.infer<typeof productionCountBodySchema>;
