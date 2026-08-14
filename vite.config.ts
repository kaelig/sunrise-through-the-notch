import { defineConfig } from "vite-plus";

export default defineConfig({
  build: {
    rollupOptions: {
      // Two-page build (U11): the homepage plus the owner's candidates page.
      input: {
        index: new URL("index.html", import.meta.url).pathname,
        candidates: new URL("candidates.html", import.meta.url).pathname,
      },
    },
  },
  test: {
    // Agent worktrees live under .claude/ inside the repo; never collect them.
    exclude: ["**/node_modules/**", "**/.git/**", "**/.claude/**", "**/dist/**"],
  },
  fmt: {},
  lint: {
    jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
    rules: { "vite-plus/prefer-vite-plus-imports": "error" },
    options: { typeAware: true, typeCheck: true },
  },
});
