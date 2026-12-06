import type { Label } from "@/api/domain/label";
import type { Project } from "@/api/domain/project";
import type { Section } from "@/api/domain/section";
import { Priorities, type Task } from "@/api/domain/task";
import type { FixtureSet } from "@/fixtures/fixtureSet";

// The clock is frozen on Wednesday 4 March 2026, 09:30 in London (GMT, before the clocks change),
// so the due dates below read as: 1 Mar = overdue, 4 Mar = today, 5 Mar = tomorrow,
// 6–11 Mar = within the next week, 12 Jun = later this year, 2027 = next year.

const project = (
  id: string,
  name: string,
  color: string,
  overrides: Partial<Project> = {},
): Project => ({
  id,
  parentId: null,
  name,
  childOrder: 0,
  inboxProject: false,
  color,
  isDeleted: false,
  isArchived: false,
  shared: false,
  workspaceId: null,
  ...overrides,
});

const projects: Project[] = [
  project("inbox", "Inbox", "grey", { inboxProject: true }),
  project("work", "Work", "berry_red", { childOrder: 1 }),
  project("website", "Website", "sky_blue", { parentId: "work" }),
  project("home", "Home", "olive_green", { childOrder: 2 }),
];

const sections: Section[] = [
  { name: "Planning", projectId: "work" },
  { name: "In progress", projectId: "work" },
].map(({ name, projectId }, index) => ({
  id: name.toLowerCase().replace(" ", "-"),
  projectId,
  name,
  sectionOrder: index,
  isDeleted: false,
  isArchived: false,
}));

const labels: Label[] = [
  { id: "errand", name: "errand", color: "orange", isDeleted: false },
  { id: "waiting", name: "waiting", color: "lavender", isDeleted: false },
  { id: "deep-work", name: "deep-work", color: "teal", isDeleted: false },
];

type TaskSpec = Pick<Task, "id" | "content" | "projectId"> & Partial<Task>;

const due = (date: string, isRecurring = false): Task["due"] => ({ isRecurring, date });

const taskSpecs: TaskSpec[] = [
  {
    id: "standup",
    content: "Team standup",
    projectId: "work",
    sectionId: "in-progress",
    due: due("2026-03-04T10:00:00"),
    duration: { amount: 15, unit: "minute" },
  },
  {
    id: "review-prs",
    content: "Review open pull requests",
    projectId: "work",
    sectionId: "in-progress",
    priority: Priorities.P1,
    labels: ["deep-work"],
    due: due("2026-03-04"),
  },
  {
    id: "plan-sprint",
    content: "Plan next sprint",
    projectId: "work",
    sectionId: "planning",
    priority: Priorities.P3,
    due: due("2026-03-09"),
  },
  {
    id: "landing-page",
    content: "Launch the new landing page",
    description: "Coordinate with design on the final copy before publishing.",
    projectId: "website",
    priority: Priorities.P1,
    due: due("2026-03-06"),
    deadline: { date: "2026-03-10" },
  },
  {
    id: "redesign-homepage",
    content: "Redesign the homepage",
    projectId: "website",
    priority: Priorities.P2,
    due: due("2026-03-11"),
  },
  {
    id: "draft-wireframes",
    content: "Draft wireframes",
    projectId: "website",
    parentId: "redesign-homepage",
    due: due("2026-03-04"),
  },
  {
    id: "collect-feedback",
    content: "Collect feedback on the wireframes",
    projectId: "website",
    parentId: "redesign-homepage",
    labels: ["waiting"],
  },
  {
    id: "renew-passport",
    content: "Renew passport",
    projectId: "home",
    priority: Priorities.P2,
    labels: ["errand"],
    due: due("2026-03-01"),
  },
  {
    id: "water-plants",
    content: "Water the plants",
    projectId: "home",
    due: due("2026-03-04", true),
  },
  {
    id: "buy-groceries",
    content: "Buy groceries",
    projectId: "home",
    labels: ["errand"],
    due: due("2026-03-05"),
  },
  {
    id: "call-plumber",
    content: "Call the plumber about the boiler",
    projectId: "home",
    priority: Priorities.P3,
    labels: ["errand", "waiting"],
  },
  {
    id: "book-holiday",
    content: "Book the summer holiday",
    projectId: "home",
    due: due("2026-06-12"),
  },
  {
    id: "file-taxes",
    content: "File the tax return",
    projectId: "home",
    due: due("2027-01-31"),
  },
  {
    id: "read-article",
    content:
      "Read the long-form article on designing calm software that respects attention, and write up notes on which ideas apply to our onboarding flow",
    projectId: "inbox",
  },
  {
    id: "inbox-idea",
    content: "Idea: weekly review template",
    projectId: "inbox",
    priority: Priorities.P4,
  },
];

const tasks: Task[] = taskSpecs.map((spec, index) => ({
  addedAt: "2026-02-20T12:00:00Z",
  description: "",
  sectionId: null,
  parentId: null,
  labels: [],
  priority: Priorities.P4,
  due: null,
  duration: null,
  deadline: null,
  childOrder: index,
  ...spec,
}));

const today = ["standup", "review-prs", "draft-wireframes", "water-plants"];
const overdue = ["renew-passport"];
const nextSevenDays = [
  ...today,
  "buy-groceries",
  "landing-page",
  "plan-sprint",
  "redesign-homepage",
];

const inProject = (...projectIds: string[]) =>
  tasks.filter((task) => projectIds.includes(task.projectId)).map((task) => task.id);

const withLabel = (label: string) =>
  tasks.filter((task) => task.labels.includes(label)).map((task) => task.id);

export const starterFixtureSet: FixtureSet = {
  clock: {
    instant: "2026-03-04T09:30:00Z",
    timezone: "Europe/London",
    locale: "en-GB",
  },
  user: { id: "fixture-user", isPremium: true },
  collaborators: [],
  workspaces: [],
  projects,
  sections,
  labels,
  tasks,
  filters: {
    all: tasks.map((task) => task.id),
    today,
    overdue,
    "today | overdue": [...overdue, ...today],
    "7 days": nextSevenDays,
    "#Inbox": inProject("inbox"),
    "#Work": inProject("work"),
    "##Work": inProject("work", "website"),
    "#Website": inProject("website"),
    "#Home": inProject("home"),
    "@errand": withLabel("errand"),
    "@waiting": withLabel("waiting"),
    "no date": tasks.filter((task) => task.due === null).map((task) => task.id),
  },
};
