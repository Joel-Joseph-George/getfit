import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "**/dist/**",
      "**/node_modules/**",
      "**/target/**",
      "crates/api/build/**",
      "data/sources/**",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
);
