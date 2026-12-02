import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";

const __dirname = dirname(fileURLToPath(import.meta.url));
const compat = new FlatCompat({ baseDirectory: __dirname });

// Physical (left/right) Tailwind utilities are banned: the UI is RTL, use logical ms-/me-/ps-/pe-/start-/end-.
const physicalClass = String.raw`(^|[\s"'\x60:])-?(ml|mr|pl|pr|left|right|rounded-l|rounded-r|border-l|border-r|text-left|text-right)-`;

const eslintConfig = [
  {
    ignores: [
      ".next/**",
      "node_modules/**",
      "playwright-report/**",
      "test-results/**",
      "next-env.d.ts",
    ],
  },
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    files: ["src/**/*.tsx"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: `Literal[value=/${physicalClass}/]`,
          message: "Use logical Tailwind classes (ms-/me-/ps-/pe-/start-/end-), never left/right.",
        },
        {
          selector: `TemplateElement[value.raw=/${physicalClass}/]`,
          message: "Use logical Tailwind classes (ms-/me-/ps-/pe-/start-/end-), never left/right.",
        },
      ],
    },
  },
];

export default eslintConfig;
