import { Priorities } from "@/api/domain/task";
import type { FixtureSet } from "@/fixtures/fixtureSet";

export const starterFixtureSet: FixtureSet = {
  clock: {
    instant: "2026-03-04T09:30:00Z",
    timezone: "Europe/London",
    locale: "en-GB",
  },
  user: { isPremium: true },
  projects: [
    {
      id: "inbox",
      parentId: null,
      name: "Inbox",
      childOrder: 0,
      inboxProject: true,
      color: "grey",
      isDeleted: false,
      isArchived: false,
    },
  ],
  sections: [],
  labels: [],
  tasks: [
    {
      id: "inbox-task",
      addedAt: "2026-03-01T10:00:00Z",
      content: "Fixture task",
      description: "",
      projectId: "inbox",
      sectionId: null,
      parentId: null,
      labels: [],
      priority: Priorities.P4,
      due: null,
      duration: null,
      deadline: null,
      childOrder: 0,
    },
  ],
  filters: {
    all: ["inbox-task"],
  },
};
