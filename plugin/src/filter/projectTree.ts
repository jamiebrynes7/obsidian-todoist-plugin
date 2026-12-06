import type { Project, ProjectId } from "@/api/domain/project";
import type { RepositoryReader } from "@/data/repository";

// The project, then its parent, and so on to the root. Stops at a parent missing
// from the repository, and at a cycle, which synced data could otherwise loop on.
export function* projectAncestry(
  projectId: ProjectId,
  projects: RepositoryReader<ProjectId, Project>,
): Generator<Project> {
  const visited = new Set<ProjectId>();
  let current = projects.byId(projectId);
  while (current !== undefined && !visited.has(current.id)) {
    yield current;
    visited.add(current.id);
    current = current.parentId === null ? undefined : projects.byId(current.parentId);
  }
}
