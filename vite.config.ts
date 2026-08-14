import { defineConfig } from "vite-plus";

export default defineConfig({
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
