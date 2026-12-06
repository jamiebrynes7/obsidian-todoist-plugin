---
# obsidian-todoist-plugin-o795
title: Fixture data for assignment, sharing and workspace scenarios
status: todo
type: task
created_at: 2026-12-06T17:50:59Z
updated_at: 2026-12-06T17:50:59Z
parent: obsidian-todoist-plugin-v4ai
---

Spawned by obsidian-todoist-plugin-xhd5.

The fixture fetcher (`plugin/src/fixtures/fetcher.ts`) fills in `responsibleUid: null` and `assignedByUid: null` for every item and makes up `addedByUid`, and every starter-set project has `shared: false` and `workspaceId: null`. Once filters render through query blocks (gb1q), no fixture scenario can show `assigned`, `assigned to:`, `shared` or `workspace:` results.

## Acceptance criteria

- [ ] Fixture tasks can declare `responsibleUid`, `assignedByUid` and `addedByUid`, which the fake `/sync` serves instead of the made-up values.
- [ ] The starter set includes a shared project with collaborators and a workspace project, and tasks assigned to the fixture user and to another collaborator.
- [ ] Fetcher tests cover the declared fields being served.
