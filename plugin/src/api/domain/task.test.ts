import { describe, expect, it } from "vitest";

import { syncItemSchema } from "@/api/domain/task";
import { makeSyncItem } from "@/factories/data";

describe("syncItemSchema", () => {
  it("reads an empty user id as no user", () => {
    const item = syncItemSchema.parse(
      makeSyncItem({ responsibleUid: "", assignedByUid: "", addedByUid: "" }),
    );
    expect(item).toMatchObject({ responsibleUid: null, assignedByUid: null, addedByUid: null });
  });

  it("keeps the assigner of an assigned task", () => {
    const item = syncItemSchema.parse(makeSyncItem({ responsibleUid: "u1", assignedByUid: "u2" }));
    expect(item).toMatchObject({ responsibleUid: "u1", assignedByUid: "u2" });
  });

  it("drops the assigner Todoist fills in on an unassigned task", () => {
    const item = syncItemSchema.parse(makeSyncItem({ responsibleUid: null, assignedByUid: "u2" }));
    expect(item.assignedByUid).toBeNull();
  });
});
