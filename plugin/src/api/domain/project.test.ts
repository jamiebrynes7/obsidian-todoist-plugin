import { describe, expect, it } from "vitest";

import { projectSchema } from "@/api/domain/project";

const baseProject = {
  id: "p1",
  parentId: null,
  name: "Project",
  childOrder: 0,
  color: "grey",
  isDeleted: false,
  isArchived: false,
};

describe("projectSchema", () => {
  it("reads sharing and workspace", () => {
    expect(
      projectSchema.parse({ ...baseProject, shared: true, workspaceId: "ws-1" }),
    ).toMatchObject({
      shared: true,
      workspaceId: "ws-1",
    });
  });

  it("defaults sharing and workspace when missing", () => {
    expect(projectSchema.parse(baseProject)).toMatchObject({ shared: false, workspaceId: null });
  });

  it.each([{ shared: "yes" }, { workspaceId: 7 }])("rejects a malformed %o", (field) => {
    expect(() => projectSchema.parse({ ...baseProject, ...field })).toThrow();
  });
});
