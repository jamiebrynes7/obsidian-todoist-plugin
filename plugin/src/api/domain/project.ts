import { z } from "zod";

import { workspaceIdSchema } from "@/api/domain/workspace";

export const projectIdSchema = z.string();
export type ProjectId = z.infer<typeof projectIdSchema>;

export const projectSchema = z.object({
  id: projectIdSchema,
  parentId: projectIdSchema.nullable(),
  name: z.string(),
  childOrder: z.number(),
  inboxProject: z.boolean().default(false),
  color: z.string(),
  isDeleted: z.boolean(),
  isArchived: z.boolean(),
  shared: z.boolean().default(false),
  // Teams only: personal projects have none.
  workspaceId: workspaceIdSchema.nullable().default(null),
});

export type Project = z.infer<typeof projectSchema>;
