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
