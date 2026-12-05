import replace from "@rollup/plugin-replace";
import react from "@vitejs/plugin-react";
import { loadEnv, type PluginOption } from "vite";
import { analyzer } from "vite-bundle-analyzer";
import { configDefaults, defineConfig } from "vitest/config";

import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path, { resolve } from "node:path";

const { version } = require("./package.json");

function getOutDir(): string | undefined {
  const env = loadEnv("prod", process.cwd());
  if (env?.VITE_ENV !== "dev") {
    return undefined;
  }

  const vaultDir = env?.VITE_OBSIDIAN_VAULT;
  if (vaultDir === undefined) {
    return vaultDir;
  }

  return path.join(vaultDir, ".obsidian", "plugins", "todoist-sync-plugin");
}

function getBuildStamp(): string {
  const commitSha = execSync("git rev-parse --short HEAD").toString().trim();
  const timestamp = new Date().toISOString().slice(2, 16).replace(/[-:]/g, "");
  return `v${version}-${commitSha}-${timestamp}`;
}

function getFixtureMode(): boolean {
  const env = loadEnv("prod", process.cwd());
  return env?.VITE_ENV === "dev" && env?.VITE_TODOIST_FIXTURES === "1";
}

function getShouldMinify(): boolean {
  const env = loadEnv("prod", process.cwd());
  return env?.VITE_ENV !== "dev";
}

function bundleAnalyzerPlugin(): PluginOption {
  const mode = process.env.VITE_BUNDLE_ANALYZER_MODE;
  if (mode === "server" || mode === "static" || mode === "json") {
    return analyzer({ analyzerMode: mode });
  }

  if (mode !== undefined) {
    throw new Error(`Invalid VITE_BUNDLE_ANALYZER_MODE: ${mode}`);
  }

  return undefined;
}

function copyManifestPlugin(): PluginOption {
  return {
    name: "copy-manifest",
    generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: "manifest.json",
        source: readFileSync(resolve(import.meta.dirname, "../manifest.json")),
      });
    },
  };
}

// React 19 can inject <script src> tags into <head> (ReactDOM.preinit and hoisted
// <script async> elements). We use neither, but the code trips Obsidian's
// plugin scorecard, so remove the capability: these paths now throw instead.
function stripReactScriptInjectionPlugin(): PluginOption {
  const target = "react-dom/cjs/react-dom-client.production.js";
  const pattern = /\b(\w+)\.createElement\("script"\)/g;
  const expectedMatches = 3;
  let patched = false;

  return {
    name: "strip-react-script-injection",
    apply: "build",
    transform(code, id) {
      if (!id.replaceAll("\\", "/").endsWith(target)) {
        return null;
      }

      const matches = code.match(pattern)?.length ?? 0;
      if (matches !== expectedMatches) {
        this.error(
          `Expected ${expectedMatches} script element sites in ${target}, found ${matches}. React has changed; update this plugin.`,
        );
      }

      patched = true;
      return {
        code: code.replace(
          pattern,
          '(() => { throw new Error("Script resources are disabled in this build"); })()',
        ),
        map: null,
      };
    },
    buildEnd() {
      if (!patched) {
        this.error(`${target} was never loaded; the script injection patch did not apply.`);
      }
    },
  };
}

export default defineConfig({
  plugins: [
    react(),
    stripReactScriptInjectionPlugin(),
    copyManifestPlugin(),
    replace({
      preventAssignment: true,
      "process.env.NODE_ENV": JSON.stringify(process.env.NODE_ENV),
      SYNC_WITH_TODOIST_BUILD_STAMP: getBuildStamp(),
      SYNC_WITH_TODOIST_FIXTURE_MODE: JSON.stringify(getFixtureMode()),
    }),
    bundleAnalyzerPlugin(),
  ],
  resolve: {
    tsconfigPaths: true,
    dedupe: ["react", "react-dom"],
  },
  build: {
    // We aren't building a website, so we build in library mode
    // and bundle the output using our index.ts as the entrypoint.
    minify: getShouldMinify(),
    lib: {
      entry: resolve(import.meta.dirname, "src/index.ts"),
      fileName: "main",
      formats: ["cjs"],
    },
    rollupOptions: {
      external: ["obsidian"],
      output: {
        assetFileNames: (assetInfo) => {
          if (assetInfo.name === "main.css") {
            return "styles.css";
          }

          return assetInfo.name as string;
        },
      },
    },
    outDir: getOutDir(),
  },
  test: {
    watch: false,
    exclude: [...configDefaults.exclude, ".direnv/**/*"],
    globals: true,
    environment: "jsdom",
    alias: {
      obsidian: resolve(import.meta.dirname, "src/mocks/obsidian.ts"),
    },
    setupFiles: ["./vitest-setup.ts"],
  },
});
