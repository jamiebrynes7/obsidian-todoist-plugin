import { z } from "zod";

export const userIdSchema = z.string();
export type UserId = z.infer<typeof userIdSchema>;

export const userInfoSchema = z.object({
  id: userIdSchema,
  isPremium: z.boolean(),
  tzInfo: z.object({
    // An IANA name, or a fixed offset such as "GMT +10:00".
    timezone: z.string(),
  }),
});

export type UserInfo = z.infer<typeof userInfoSchema>;
