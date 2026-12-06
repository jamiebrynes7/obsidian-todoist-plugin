import { z } from "zod";

import { userIdSchema } from "@/api/domain/user";

export const collaboratorSchema = z.object({
  id: userIdSchema,
  fullName: z.string(),
  email: z.string(),
  isDeleted: z.boolean().default(false),
});

export type Collaborator = z.infer<typeof collaboratorSchema>;
