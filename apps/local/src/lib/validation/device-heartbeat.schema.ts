import { z } from "zod";

export const deviceHeartbeatBodySchema = z.object({
  deviceCode: z.string().trim().min(1, "deviceCode is required").max(64),
});

export type DeviceHeartbeatBody = z.infer<typeof deviceHeartbeatBodySchema>;
