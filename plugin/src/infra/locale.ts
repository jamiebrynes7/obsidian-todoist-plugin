let pinned: string | undefined;

export const pinLocale = (tag: string | undefined): void => {
  pinned = tag;
};

export const locale = (): string => {
  return pinned ?? new Intl.DateTimeFormat(undefined).resolvedOptions().locale;
};
