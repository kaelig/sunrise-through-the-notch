import { defineConfig } from "vite-plus";

export default defineConfig({
  test: {
    // Agent worktrees live under .claude/ inside the repo; never collect them.
    // tests/a11y is the Playwright suite (npm run test:a11y), not Vitest's.
    exclude: [
      "**/node_modules/**",
      "**/.git/**",
      "**/.claude/**",
      "**/dist/**",
      "**/tests/a11y/**",
    ],
  },
  fmt: {},
  lint: {
    jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
    rules: { "vite-plus/prefer-vite-plus-imports": "error" },
    options: { typeAware: true, typeCheck: true },
  },
});
