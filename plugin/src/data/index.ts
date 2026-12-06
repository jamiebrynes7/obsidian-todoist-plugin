import type { TodoistApiClient } from "@/api";
import type { Collaborator } from "@/api/domain/collaborator";
import type { Label, LabelId } from "@/api/domain/label";
import type { Project, ProjectId } from "@/api/domain/project";
import type { Section, SectionId } from "@/api/domain/section";
import type { SyncToken } from "@/api/domain/sync";
import type { Task as ApiTask, CreateTaskParams, SyncItem, TaskId } from "@/api/domain/task";
import type { UserId, UserInfo } from "@/api/domain/user";
import type { Workspace, WorkspaceId } from "@/api/domain/workspace";
import { mapApiError } from "@/data/errors";
import { type HydrationData, hydrate } from "@/data/hydrate";
import {
  NamedRepository,
  type NamedRepositoryReader,
  Repository,
  type RepositoryReader,
} from "@/data/repository";
import {
  type OnSubscriptionChange,
  type Refresh,
  SubscriptionManager,
  type SubscriptionResult,
  type UnsubscribeCallback,
} from "@/data/subscriptions";
import type { Task } from "@/data/task";
import { Maybe } from "@/utils/maybe";

export { QueryErrorKind } from "@/data/errors";
export type { OnSubscriptionChange, Refresh, SubscriptionResult } from "@/data/subscriptions";

export type SyncState = { kind: "unsynced" } | { kind: "synced"; user: UserInfo };

export type DataAccessor = HydrationData & {
  tasks: RepositoryReader<TaskId, SyncItem>;
  collaborators: RepositoryReader<UserId, Collaborator>;
  workspaces: NamedRepositoryReader<WorkspaceId, Workspace>;
};

export class TodoistAdapter {
  public actions = {
    closeTask: async (id: TaskId) => await this.closeTask(id),
    createTask: async (content: string, params: CreateTaskParams): Promise<ApiTask> =>
      await this.api.withInner((api) => api.createTask(content, params)),
  };

  private readonly api: Maybe<TodoistApiClient> = Maybe.Empty();
  private readonly projects: NamedRepository<ProjectId, Project>;
  private readonly sections: NamedRepository<SectionId, Section>;
  private readonly labels: NamedRepository<LabelId, Label>;
  private readonly workspaces: NamedRepository<WorkspaceId, Workspace>;
  private readonly tasks: Repository<TaskId, SyncItem>;
  private readonly collaborators: Repository<UserId, Collaborator>;
  private readonly subscriptions: SubscriptionManager<Subscription>;

  private readonly tasksPendingClose: TaskId[];

  private state: SyncState = { kind: "unsynced" };
  private syncToken: SyncToken = "*";

  constructor() {
    this.projects = new NamedRepository<ProjectId, Project>();
    this.sections = new NamedRepository<SectionId, Section>();
    this.labels = new NamedRepository<LabelId, Label>();
    this.workspaces = new NamedRepository<WorkspaceId, Workspace>();
    // Completed tasks can never match a filter, so they are dropped like deleted ones.
    this.tasks = new Repository<TaskId, SyncItem>((item) => item.isDeleted || item.checked);
    this.collaborators = new Repository<UserId, Collaborator>();
    this.subscriptions = new SubscriptionManager<Subscription>();
    this.tasksPendingClose = [];
  }

  public isReady(): boolean {
    return this.api.hasValue() && this.state.kind === "synced";
  }

  public isPremium(): boolean {
    return this.state.kind === "synced" ? this.state.user.isPremium : true;
  }

  public syncState(): SyncState {
    return this.state;
  }

  public async initialize(api: TodoistApiClient) {
    this.api.insert(api);
    await this.sync();
  }

  public async sync(): Promise<void> {
    if (!this.api.hasValue()) {
      return;
    }

    await this.syncAccount();

    for (const subscription of this.subscriptions.list()) {
      await subscription.update();
    }
  }

  private async syncAccount(): Promise<void> {
    try {
      if (!this.api.hasValue()) {
        return;
      }

      const response = await this.api.withInner((api) => api.sync(this.syncToken));

      // Without a user the account can't be marked synced, so apply nothing rather than half of it.
      const user = response.user ?? (this.state.kind === "synced" ? this.state.user : undefined);
      if (user === undefined) {
        throw new Error("sync response has no user");
      }

      this.projects.applyDiff(response.projects);
      this.sections.applyDiff(response.sections);
      this.labels.applyDiff(response.labels);
      this.workspaces.applyDiff(response.workspaces);
      this.tasks.applyDiff(response.items);
      this.collaborators.applyDiff(response.collaborators);
      this.syncToken = response.syncToken;
      this.state = { kind: "synced", user };
    } catch (error) {
      console.error("Failed to sync account:", error);
    }
  }

  public data(): DataAccessor {
    return {
      projects: this.projects,
      sections: this.sections,
      labels: this.labels,
      tasks: this.tasks,
      collaborators: this.collaborators,
      workspaces: this.workspaces,
    };
  }

  public subscribe(query: string, callback: OnSubscriptionChange): [UnsubscribeCallback, Refresh] {
    const fetcher = this.buildQueryFetcher(query);
    const subscription = new Subscription(callback, fetcher, () => true);
    return [this.subscriptions.subscribe(subscription), subscription.update];
  }

  private buildQueryFetcher(query: string): SubscriptionFetcher {
    return async () => {
      if (!this.api.hasValue()) {
        return undefined;
      }
      const data = await this.api.withInner((api) => api.getTasks(query));
      const hydrated = data.map((t) => hydrate(t, this.data()));
      return hydrated;
    };
  }

  private async closeTask(id: TaskId): Promise<void> {
    this.tasksPendingClose.push(id);

    for (const subscription of this.subscriptions.list()) {
      subscription.callback();
    }

    try {
      await this.api.withInner((api) => api.closeTask(id));
      this.tasksPendingClose.remove(id);

      for (const subscription of this.subscriptions.list()) {
        subscription.remove(id);
      }
    } catch (error: unknown) {
      this.tasksPendingClose.remove(id);

      for (const subscription of this.subscriptions.list()) {
        subscription.callback();
      }

      throw error;
    }
  }
}

type SubscriptionFetcher = () => Promise<Task[] | undefined>;

class Subscription {
  private readonly userCallback: OnSubscriptionChange;
  private readonly fetch: SubscriptionFetcher;
  private readonly filter: () => boolean;

  private result: SubscriptionResult = { type: "success", tasks: [] };

  constructor(
    userCallback: OnSubscriptionChange,
    fetch: SubscriptionFetcher,
    filter: () => boolean,
  ) {
    this.userCallback = userCallback;
    this.fetch = fetch;
    this.filter = filter;
  }

  public update = async () => {
    try {
      const data = await this.fetch();
      if (data === undefined) {
        this.result = {
          type: "not-ready",
        };
      } else {
        this.result = {
          type: "success",
          tasks: data,
        };
      }
    } catch (error: unknown) {
      console.error(`Failed to refresh task query: ${error}`);

      this.result = {
        type: "error",
        kind: mapApiError(error),
      };
    }

    this.callback();
  };

  public callback = () => {
    // Apply filtering, without mutating the actual state of the result.
    const result = { ...this.result };
    if (result.type === "success") {
      result.tasks = result.tasks.filter(this.filter);
    }
    this.userCallback(result);
  };

  public remove(id: TaskId) {
    if (this.result.type !== "success") {
      return;
    }

    this.result.tasks = this.result.tasks.filter((task) => task.id !== id);
    this.callback();
  }
}
