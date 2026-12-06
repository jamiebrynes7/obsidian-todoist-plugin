import { describe, expect, it } from "vitest";

import { NamedRepository, type NamedRepositoryItem, Repository } from "@/data/repository";

const makeItem = (
  id: string,
  name: string,
  extra?: { isDeleted?: boolean; isArchived?: boolean },
): NamedRepositoryItem<string> => ({
  id,
  name,
  isDeleted: false,
  ...extra,
});

describe("Repository", () => {
  describe("applyDiff", () => {
    it("should add new items", () => {
      const repo = new NamedRepository<string, NamedRepositoryItem<string>>();
      repo.applyDiff([makeItem("1", "Alpha"), makeItem("2", "Beta")]);

      expect(repo.byId("1")).toEqual(makeItem("1", "Alpha"));
      expect(repo.byId("2")).toEqual(makeItem("2", "Beta"));
    });

    it("should update existing items", () => {
      const repo = new NamedRepository<string, NamedRepositoryItem<string>>();
      repo.applyDiff([makeItem("1", "Alpha")]);
      repo.applyDiff([makeItem("1", "Alpha Updated")]);

      expect(repo.byId("1")).toEqual(makeItem("1", "Alpha Updated"));
    });

    it("should delete items marked as deleted", () => {
      const repo = new NamedRepository<string, NamedRepositoryItem<string>>();
      repo.applyDiff([makeItem("1", "Alpha"), makeItem("2", "Beta")]);
      repo.applyDiff([makeItem("1", "Alpha", { isDeleted: true })]);

      expect(repo.byId("1")).toBeUndefined();
      expect(repo.byId("2")).toEqual(makeItem("2", "Beta"));
    });

    it("should handle a mix of add, update, and delete in a single call", () => {
      const repo = new NamedRepository<string, NamedRepositoryItem<string>>();
      repo.applyDiff([makeItem("1", "Alpha"), makeItem("2", "Beta")]);
      repo.applyDiff([
        makeItem("1", "Alpha", { isDeleted: true }),
        makeItem("2", "Beta Updated"),
        makeItem("3", "Gamma"),
      ]);

      expect(repo.byId("1")).toBeUndefined();
      expect(repo.byId("2")).toEqual(makeItem("2", "Beta Updated"));
      expect(repo.byId("3")).toEqual(makeItem("3", "Gamma"));
    });

    it("should not throw when deleting an item that does not exist", () => {
      const repo = new NamedRepository<string, NamedRepositoryItem<string>>();
      repo.applyDiff([makeItem("1", "Alpha", { isDeleted: true })]);

      expect(repo.byId("1")).toBeUndefined();
      expect([...repo.iter()]).toHaveLength(0);
    });
  });

  describe("byId", () => {
    it("should return the item when it exists", () => {
      const repo = new NamedRepository<string, NamedRepositoryItem<string>>();
      repo.applyDiff([makeItem("1", "Alpha")]);

      expect(repo.byId("1")).toEqual(makeItem("1", "Alpha"));
    });

    it("should return undefined when the item does not exist", () => {
      const repo = new NamedRepository<string, NamedRepositoryItem<string>>();

      expect(repo.byId("nonexistent")).toBeUndefined();
    });
  });

  describe("byName", () => {
    it("should return the item when it exists", () => {
      const repo = new NamedRepository<string, NamedRepositoryItem<string>>();
      repo.applyDiff([makeItem("1", "Alpha"), makeItem("2", "Beta")]);

      expect(repo.byName("Beta")).toEqual(makeItem("2", "Beta"));
    });

    it("should return undefined when no item matches", () => {
      const repo = new NamedRepository<string, NamedRepositoryItem<string>>();
      repo.applyDiff([makeItem("1", "Alpha")]);

      expect(repo.byName("Nonexistent")).toBeUndefined();
    });

    it("should return the first match when multiple items share the same name", () => {
      const repo = new NamedRepository<string, NamedRepositoryItem<string>>();
      repo.applyDiff([makeItem("1", "Same"), makeItem("2", "Same")]);

      const found = repo.byName("Same");
      expect(found).toBeDefined();
      expect(found?.id).toBe("1");
    });
  });

  describe("iter", () => {
    it("should return all items including archived", () => {
      const repo = new NamedRepository<string, NamedRepositoryItem<string>>();
      repo.applyDiff([makeItem("1", "Alpha"), makeItem("2", "Beta", { isArchived: true })]);

      const items = [...repo.iter()];
      expect(items).toEqual([makeItem("1", "Alpha"), makeItem("2", "Beta", { isArchived: true })]);
    });
  });

  describe("iterActive", () => {
    it("should filter out archived items", () => {
      const repo = new NamedRepository<string, NamedRepositoryItem<string>>();
      repo.applyDiff([
        makeItem("1", "Alpha"),
        makeItem("2", "Beta", { isArchived: true }),
        makeItem("3", "Gamma"),
      ]);

      const items = [...repo.iterActive()];
      expect(items).toHaveLength(2);
      expect(items.map((i) => i.id)).toEqual(["1", "3"]);
    });

    it("should return only active items", () => {
      const repo = new NamedRepository<string, NamedRepositoryItem<string>>();
      repo.applyDiff([
        makeItem("1", "Alpha"),
        makeItem("2", "Beta", { isArchived: true }),
        makeItem("3", "Gamma", { isArchived: false }),
      ]);

      const items = [...repo.iterActive()];
      expect(items).toEqual([
        makeItem("1", "Alpha"),
        makeItem("3", "Gamma", { isArchived: false }),
      ]);
    });

    it("should treat isArchived undefined as active", () => {
      const repo = new NamedRepository<string, NamedRepositoryItem<string>>();
      repo.applyDiff([makeItem("1", "Alpha"), makeItem("2", "Beta", { isArchived: undefined })]);

      const items = [...repo.iterActive()];
      expect(items).toHaveLength(2);
      expect(items.map((i) => i.id)).toEqual(["1", "2"]);
    });
  });

  describe("removal rule", () => {
    type Item = { id: string; isDeleted: boolean; checked: boolean };

    it("drops items matching a custom rule as well as replacing changed ones", () => {
      const repo = new Repository<string, Item>((item) => item.isDeleted || item.checked);
      repo.applyDiff([
        { id: "1", isDeleted: false, checked: false },
        { id: "2", isDeleted: false, checked: false },
      ]);

      repo.applyDiff([{ id: "1", isDeleted: false, checked: true }]);

      expect([...repo.iter()].map((item) => item.id)).toEqual(["2"]);
    });
  });
});
