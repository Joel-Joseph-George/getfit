import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "**/dist/**",
      "**/dist-demo/**",
      "**/playwright-report/**",
      "**/test-results/**",
      "**/node_modules/**",
      "**/target/**",
      "crates/api/build/**",
      "crates/api/site/**",
      "**/.wrangler/**",
      "data/sources/**",
      "**/.lighthouseci/**",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    // Plain-JS Node scripts and CommonJS tool configs.
    files: ["**/*.mjs", "**/*.cjs"],
    languageOptions: {
      globals: { console: "readonly", process: "readonly", URL: "readonly", module: "writable" },
    },
  },
);
