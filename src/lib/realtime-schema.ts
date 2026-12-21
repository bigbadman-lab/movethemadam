import z from "zod/v4";

import { ACTIVITY_MAX_ORIGINS } from "@/lib/constants";

export const realtimeSchema = {
  activity: {
    tick: z.object({
      t: z.number().int().nonnegative(),
      d: z.number().int().nonnegative(),
      s: z.number().int().nonnegative(),
      at: z.number().int().positive(),
      o: z.array(z.string()).max(ACTIVITY_MAX_ORIGINS),
      oc: z.number().int().nonnegative(),
      n: z.number().int().nonnegative(),
      r: z.number().int().nonnegative().optional(),
    }),
  },
};

export type RealtimeEvents = typeof realtimeSchema;
export type ActivityTick = z.infer<typeof realtimeSchema.activity.tick>;
