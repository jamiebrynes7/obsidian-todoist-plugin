import { z } from "zod";

export const userIdSchema = z.string();
export type UserId = z.infer<typeof userIdSchema>;

const isoMonday = 1;
const isoSunday = 7;
// ISO weekday: 1 is Monday, 7 is Sunday.
const weekdaySchema = z.number().int().min(isoMonday).max(isoSunday);
export type IsoWeekday = z.infer<typeof weekdaySchema>;

export const userInfoSchema = z.object({
  id: userIdSchema,
  isPremium: z.boolean(),
  tzInfo: z.object({
    // An IANA name, or a fixed offset such as "GMT +10:00".
    timezone: z.string(),
  }),
  // These only tune date filters, so a missing or unexpected value falls back to
  // a default rather than failing the whole sync.
  nextWeek: weekdaySchema.default(isoMonday).catch(isoMonday),
  dateFormat: z
    .union([z.literal(0), z.literal(1)])
    .default(0)
    .catch(0)
    .transform((format) => (format === 0 ? "dmy" : "mdy")),
});

export type UserInfo = z.infer<typeof userInfoSchema>;
