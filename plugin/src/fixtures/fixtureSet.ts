import type { Label } from "@/api/domain/label";
import type { Project } from "@/api/domain/project";
import type { Section } from "@/api/domain/section";
import type { Task, TaskId } from "@/api/domain/task";
import type { UserInfo } from "@/api/domain/user";

export type FixtureClock = {
  // ISO-8601 instant, e.g. "2026-03-04T09:30:00Z".
  instant: string;
  // IANA timezone, e.g. "Europe/London".
  timezone: string;
  // BCP 47 language tag, e.g. "en-GB".
  locale: string;
};

export type FixtureSet = {
  clock: FixtureClock;
  user: UserInfo;
  projects: Project[];
  sections: Section[];
  labels: Label[];
  tasks: Task[];
  // Todoist evaluates filters server-side, so each exact filter string maps to the task ids it
  // returns, in result order.
  filters: Record<string, TaskId[]>;
};
