import { z } from "zod";

import { collaboratorSchema } from "@/api/domain/collaborator";
import { labelSchema } from "@/api/domain/label";
import { projectSchema } from "@/api/domain/project";
import { sectionSchema } from "@/api/domain/section";
import { syncItemSchema } from "@/api/domain/task";
import { userInfoSchema } from "@/api/domain/user";
import { workspaceSchema } from "@/api/domain/workspace";

export const syncTokenSchema = z.string();
export type SyncToken = z.infer<typeof syncTokenSchema>;

export const syncResourceTypes = [
  "items",
  "projects",
  "sections",
  "labels",
  "user",
  "collaborators",
  "workspaces",
] as const;

export const syncResponseSchema = z.object({
  syncToken: syncTokenSchema,
  items: z.array(syncItemSchema).default([]),
  labels: z.array(labelSchema).default([]),
  projects: z.array(projectSchema).default([]),
  sections: z.array(sectionSchema).default([]),
  collaborators: z.array(collaboratorSchema).default([]),
  workspaces: z.array(workspaceSchema).default([]),
  user: userInfoSchema.optional(),
});

export type SyncResponse = z.infer<typeof syncResponseSchema>;
