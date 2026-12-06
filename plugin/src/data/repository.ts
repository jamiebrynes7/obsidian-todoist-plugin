export interface RepositoryItem<Id> {
  id: Id;
  isDeleted: boolean;
  isArchived?: boolean;
}

export interface NamedRepositoryItem<Id> extends RepositoryItem<Id> {
  name: string;
}

export interface RepositoryReader<T, U> {
  byId(id: T): U | undefined;
  iter(): IterableIterator<U>;

  iterActive(): IterableIterator<U>;
}

export interface NamedRepositoryReader<T, U> extends RepositoryReader<T, U> {
  byName(name: string): U | undefined;
}

export interface RepositoryWriter<U> {
  applyDiff(changed: U[]): void;
}

export type RemovalRule<U> = (item: U) => boolean;

export class Repository<T, U extends RepositoryItem<T>>
  implements RepositoryReader<T, U>, RepositoryWriter<U>
{
  private readonly data: Map<T, U> = new Map();
  private readonly isRemoved: RemovalRule<U>;

  constructor(isRemoved: RemovalRule<U> = (item) => item.isDeleted) {
    this.isRemoved = isRemoved;
  }

  public applyDiff(changed: U[]): void {
    for (const item of changed) {
      if (this.isRemoved(item)) {
        this.data.delete(item.id);
        continue;
      }
      this.data.set(item.id, item);
    }
  }

  public byId(id: T): U | undefined {
    return this.data.get(id);
  }

  public iter(): IterableIterator<U> {
    return this.data.values();
  }

  public *iterActive(): IterableIterator<U> {
    for (const item of this.iter()) {
      if (item.isDeleted) {
        continue;
      }

      if (item.isArchived ?? false) {
        continue;
      }

      yield item;
    }
  }
}

export class NamedRepository<T, U extends NamedRepositoryItem<T>>
  extends Repository<T, U>
  implements NamedRepositoryReader<T, U>
{
  public byName(name: string): U | undefined {
    for (const item of this.iter()) {
      if (item.name === name) {
        return item;
      }
    }

    return undefined;
  }
}
