import { z } from "zod";

export const workspaceIdSchema = z.string();
export type WorkspaceId = z.infer<typeof workspaceIdSchema>;

export const workspaceSchema = z.object({
  id: workspaceIdSchema,
  name: z.string(),
  isDeleted: z.boolean().default(false),
});

export type Workspace = z.infer<typeof workspaceSchema>;
