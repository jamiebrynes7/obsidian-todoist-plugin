import type { AddTaskAction } from "@/settings";

export type FileInfo = {
  name: string;
  path: string;
  vaultName: string;
};

// `encodeURIComponent` leaves parentheses alone, but an unescaped `)` ends a
// Markdown link's URL early.
const encodeForMarkdownUrl = (value: string): string =>
  encodeURIComponent(value).replace(/\(/g, "%28").replace(/\)/g, "%29");

const FileInfo = {
  mdFileUri: (file: FileInfo): string => {
    const vault = encodeForMarkdownUrl(file.vaultName);
    const filepath = encodeForMarkdownUrl(file.path);

    return `[${file.name}](obsidian://open?vault=${vault}&file=${filepath})`;
  },
  obsidianBacklink: (file: FileInfo): string => {
    // Strip the final trailing extension (often .md) before creating the backlink
    const withoutExtension = file.name.replace(/\.[^.]+$/, "");
    return `[[${file.path}|${withoutExtension}]]`;
  },
} as const;

export type TaskInfo = {
  id: string;
  projectId: string;
};

export type BuildTaskContentOptions = {
  appendLink: boolean;
  wrapInParens: boolean;
};

/**
 * Builds task content, optionally appending an Obsidian file link.
 */
export const buildTaskContent = (
  content: string,
  file: FileInfo | undefined,
  options: BuildTaskContentOptions,
): string => {
  if (!options.appendLink || file === undefined) {
    return content;
  }

  const link = FileInfo.mdFileUri(file);
  if (options.wrapInParens) {
    return `${content} (${link})`;
  }
  return `${content} ${link}`;
};

export type BuildClipboardMarkdownOptions = {
  appendLink: boolean;
  variant: Exclude<AddTaskAction, "add">;
};

/**
 * Builds a markdown link for copying a task to the clipboard.
 */
export const buildClipboardMarkdown = (
  content: string,
  task: TaskInfo,
  options: BuildClipboardMarkdownOptions,
  fileInfo: FileInfo | undefined,
): string => {
  let url: string;
  switch (options.variant) {
    case "add-copy-app":
      url = `todoist://task?id=${task.id}`;
      break;
    case "add-copy-web":
      url = `https://todoist.com/app/project/${task.projectId}/task/${task.id}`;
      break;
    default: {
      const _: never = options.variant;
      throw new Error(`Unknown variant: ${options.variant}`);
    }
  }

  const taskParts = [content];
  if (options.appendLink && fileInfo) {
    const fileIn = FileInfo.obsidianBacklink(fileInfo);
    taskParts.push(fileIn);
  }

  taskParts.push(`[Todoist](${url})`);
  return taskParts.join(" ");
};
