import type { MarkdownPostProcessorContext } from "obsidian";
import { MarkdownRenderChild } from "obsidian";
import type React from "react";
import { createRoot, type Root } from "react-dom/client";
import { create, type StoreApi, type UseBoundStore } from "zustand";

import type TodoistPlugin from "@/index";
import { debug } from "@/log";
import { parseQuery } from "@/query/parser";
import { applyReplacements } from "@/query/replacements";
import { taskQueryDefinition } from "@/query/schema/tasks";
import {
  type MarkdownEditButton,
  MarkdownEditButtonContext,
  PluginContext,
  RenderChildContext,
} from "@/ui/context";
import { QueryError } from "@/ui/query/QueryError";
import { QueryRoot } from "@/ui/query/QueryRoot";

export class QueryInjector {
  private readonly plugin: TodoistPlugin;
  constructor(plugin: TodoistPlugin) {
    this.plugin = plugin;
  }

  onNewBlock(source: string, el: HTMLElement, ctx: MarkdownPostProcessorContext) {
    let child: MarkdownRenderChild;

    try {
      const [query, warnings] = parseQuery(source, taskQueryDefinition);
      applyReplacements(query, ctx);

      debug({
        msg: "Parsed query",
        context: query,
      });

      child = new ReactRenderer(
        el,
        this.plugin,
        QueryRoot,
        {
          query,
          warnings,
        },
        true,
      );
    } catch (e) {
      console.error(e);
      child = new ReactRenderer(
        el,
        this.plugin,
        QueryError,
        {
          error: e,
        },
        false,
      );
    }

    ctx.addChild(child);
  }
}

class ReactRenderer<T extends {}> extends MarkdownRenderChild {
  private readonly plugin: TodoistPlugin;
  private readonly props: T;
  private readonly component: React.FC<T>;
  private readonly reactRoot: Root;

  private readonly observer: MutationObserver;

  private readonly store: UseBoundStore<StoreApi<MarkdownEditButton>>;

  constructor(
    container: HTMLElement,
    plugin: TodoistPlugin,
    component: React.FC<T>,
    props: T,
    interceptEditButton: boolean,
  ) {
    super(container);
    this.plugin = plugin;
    this.component = component;
    this.props = props;
    this.reactRoot = createRoot(this.containerEl);
    this.store = create(() => {
      return { click: () => {} };
    });

    this.observer = new MutationObserver((mutations) => {
      if (!interceptEditButton) {
        return;
      }

      for (const mutation of mutations) {
        // Our own React tree never contains the button.
        if (this.containerEl.contains(mutation.target)) {
          continue;
        }

        for (const addedNode of mutation.addedNodes) {
          if (!addedNode.instanceOf(HTMLElement)) {
            continue;
          }

          // Newer Obsidian versions nest the button inside an `.embed-actions` wrapper.
          const button = addedNode.matches(".edit-block-button")
            ? addedNode
            : addedNode.querySelector<HTMLElement>(".edit-block-button");
          if (button === null) {
            continue;
          }

          button.hide();
          this.store.setState({
            click: () => button.click(),
          });
          return;
        }
      }
    });
  }

  onload(): void {
    if (this.containerEl.parentElement !== null) {
      this.observer.observe(this.containerEl.parentElement, {
        childList: true,
        subtree: true,
      });
    }

    const Component = this.component;
    this.reactRoot.render(
      <MarkdownEditButtonContext.Provider value={this.store}>
        <RenderChildContext.Provider value={this}>
          <PluginContext.Provider value={this.plugin}>
            <Component {...this.props} />
          </PluginContext.Provider>
        </RenderChildContext.Provider>
      </MarkdownEditButtonContext.Provider>,
    );
  }

  onunload(): void {
    this.reactRoot.unmount();
    this.observer.disconnect();
  }
}
