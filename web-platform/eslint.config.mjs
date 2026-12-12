import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["**/*.{js,jsx,mjs,ts,tsx,mts,cts}"],
    rules: {
      // Cho phép dấu nháy đơn trong JSX text (Don't, can't, ...),
      // vẫn cấm các ký tự dễ gây nhầm lẫn cú pháp.
      "react/no-unescaped-entities": [
        "error",
        { forbid: ['"', ">", "}"] },
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "public/stockfish/**",
  ]),
]);

export default eslintConfig;