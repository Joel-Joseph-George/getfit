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
      "data/sources/**",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
);
