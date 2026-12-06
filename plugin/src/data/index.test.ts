import { beforeEach, describe, expect, it, vi } from "vitest";

import type { TodoistApiClient } from "@/api";
import type { SyncResponse } from "@/api/domain/sync";
import { type OnSubscriptionChange, type SubscriptionResult, TodoistAdapter } from "@/data/index";
import { makeApiTask, makeSyncItem, makeUserInfo } from "@/factories/data";

const makeSyncResponse = (overrides?: Partial<SyncResponse>): SyncResponse => ({
  syncToken: "token-1",
  items: [],
  projects: [],
  sections: [],
  labels: [],
  collaborators: [],
  workspaces: [],
  user: makeUserInfo(),
  ...overrides,
});

const makeMockApi = (): TodoistApiClient => {
  return {
    getTasks: vi.fn().mockResolvedValue([]),
    createTask: vi.fn(),
    closeTask: vi.fn(),
    checkToken: vi.fn(),
    sync: vi.fn().mockResolvedValue(makeSyncResponse()),
  } as unknown as TodoistApiClient;
};

const subscribeAndRefresh = async (
  adapter: TodoistAdapter,
  query = "#test",
): Promise<{ result: SubscriptionResult; callback: OnSubscriptionChange }> => {
  let captured: SubscriptionResult = { type: "not-ready" };
  const callback: OnSubscriptionChange = (r) => {
    captured = r;
  };

  const [, refresh] = adapter.subscribe(query, callback);
  await refresh();

  return { result: captured, callback };
};

describe("TodoistAdapter", () => {
  let adapter: TodoistAdapter;
  let mockApi: TodoistApiClient;

  beforeEach(() => {
    adapter = new TodoistAdapter();
    mockApi = makeMockApi();
  });

  describe("Subscription", () => {
    it("should deliver success result with tasks", async () => {
      const apiTask = makeApiTask();
      vi.mocked(mockApi.getTasks).mockResolvedValue([apiTask]);

      await adapter.initialize(mockApi);
      const { result } = await subscribeAndRefresh(adapter);

      expect(result.type).toBe("success");
      if (result.type !== "success") {
        return;
      }

      expect(result.tasks).toHaveLength(1);
      expect(result.tasks[0].id).toBe("task-1");
    });

    it("should deliver not-ready result when API is not initialized", async () => {
      let captured: SubscriptionResult = { type: "success", tasks: [] };
      const callback: OnSubscriptionChange = (r) => {
        captured = r;
      };

      const [, refresh] = adapter.subscribe("#test", callback);
      await refresh();

      expect(captured.type).toBe("not-ready");
    });

    it("should remove a task by ID and notify callback", async () => {
      const tasks = [makeApiTask({ id: "task-1" }), makeApiTask({ id: "task-2" })];
      vi.mocked(mockApi.getTasks).mockResolvedValue(tasks);

      await adapter.initialize(mockApi);

      let captured: SubscriptionResult = { type: "not-ready" };
      const callback: OnSubscriptionChange = (r) => {
        captured = r;
      };

      const [, refresh] = adapter.subscribe("#test", callback);
      await refresh();

      const result1 = captured as SubscriptionResult;
      expect(result1.type).toBe("success");
      if (result1.type !== "success") {
        return;
      }
      expect(result1.tasks).toHaveLength(2);

      // Close task-1 to trigger remove
      vi.mocked(mockApi.closeTask).mockResolvedValue(undefined);
      await adapter.actions.closeTask("task-1");

      const result2 = captured as SubscriptionResult;
      expect(result2.type).toBe("success");
      if (result2.type !== "success") {
        return;
      }
      expect(result2.tasks).toHaveLength(1);
      expect(result2.tasks[0].id).toBe("task-2");
    });
  });

  describe("account sync", () => {
    const taskIds = (adapter: TodoistAdapter) =>
      Array.from(adapter.data().tasks.iter()).map((task) => task.id);

    it("is unsynced until a sync succeeds", async () => {
      vi.mocked(mockApi.sync).mockRejectedValueOnce(new Error("offline"));

      expect(adapter.syncState()).toEqual({ kind: "unsynced" });
      await adapter.initialize(mockApi);

      expect(adapter.syncState()).toEqual({ kind: "unsynced" });
      expect(adapter.isReady()).toBe(false);
    });

    it("applies nothing from a first sync that has no user", async () => {
      vi.mocked(mockApi.sync).mockResolvedValue(
        makeSyncResponse({ user: undefined, items: [makeSyncItem({ id: "a" })] }),
      );

      await adapter.initialize(mockApi);

      expect(adapter.syncState()).toEqual({ kind: "unsynced" });
      expect(taskIds(adapter)).toEqual([]);
    });

    it("exposes every active item after a full sync", async () => {
      vi.mocked(mockApi.sync).mockResolvedValue(
        makeSyncResponse({ items: [makeSyncItem({ id: "a" }), makeSyncItem({ id: "b" })] }),
      );

      await adapter.initialize(mockApi);

      expect(taskIds(adapter)).toEqual(["a", "b"]);
    });

    it("drops completed and deleted items and replaces changed ones on incremental sync", async () => {
      vi.mocked(mockApi.sync)
        .mockResolvedValueOnce(
          makeSyncResponse({
            syncToken: "token-1",
            items: [
              makeSyncItem({ id: "a" }),
              makeSyncItem({ id: "b" }),
              makeSyncItem({ id: "c", content: "before" }),
            ],
          }),
        )
        .mockResolvedValueOnce(
          makeSyncResponse({
            syncToken: "token-2",
            items: [
              makeSyncItem({ id: "a", checked: true }),
              makeSyncItem({ id: "b", isDeleted: true }),
              makeSyncItem({ id: "c", content: "after" }),
            ],
          }),
        );

      await adapter.initialize(mockApi);
      await adapter.sync();

      expect(taskIds(adapter)).toEqual(["c"]);
      expect(adapter.data().tasks.byId("c")?.content).toBe("after");
      expect(vi.mocked(mockApi.sync).mock.calls.map(([token]) => token)).toEqual(["*", "token-1"]);
    });

    it("reads the user from sync and keeps it when an incremental sync omits it", async () => {
      vi.mocked(mockApi.sync)
        .mockResolvedValueOnce(
          makeSyncResponse({
            user: makeUserInfo({ isPremium: false, tzInfo: { timezone: "Asia/Tokyo" } }),
          }),
        )
        .mockResolvedValueOnce(makeSyncResponse({ user: undefined }));

      await adapter.initialize(mockApi);
      await adapter.sync();

      expect(adapter.isPremium()).toBe(false);
      const state = adapter.syncState();
      expect(state.kind === "synced" && state.user.tzInfo.timezone).toBe("Asia/Tokyo");
      expect(mockApi.checkToken).not.toHaveBeenCalled();
    });

    it("tracks collaborators and workspaces, dropping deleted ones", async () => {
      const ada = { id: "u-2", fullName: "Ada", email: "ada@example.com", isDeleted: false };
      vi.mocked(mockApi.sync)
        .mockResolvedValueOnce(
          makeSyncResponse({
            collaborators: [ada],
            workspaces: [{ id: "ws-1", name: "Team", isDeleted: false }],
          }),
        )
        .mockResolvedValueOnce(
          makeSyncResponse({
            collaborators: [{ ...ada, isDeleted: true }],
            workspaces: [{ id: "ws-1", name: "Team", isDeleted: true }],
          }),
        );

      await adapter.initialize(mockApi);
      expect(adapter.data().collaborators.byId("u-2")?.fullName).toBe("Ada");
      expect(adapter.data().workspaces.byName("Team")?.id).toBe("ws-1");

      await adapter.sync();
      expect(adapter.data().collaborators.byId("u-2")).toBeUndefined();
      expect(adapter.data().workspaces.byName("Team")).toBeUndefined();
    });
  });
});
