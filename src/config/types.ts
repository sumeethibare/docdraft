export type DocStyle = "minimal" | "detailed";
export type OutputFormat = "markdown" | "json";

export interface AutodocsConfig {
  include?: string[];
  exclude?: string[];
  srcDir?: string;
  outDir?: string;
  title?: string;
  description?: string;
  style?: DocStyle;
  includeInternal?: boolean;
  generateReadme?: boolean;
  format?: OutputFormat;
  undocumentedPlaceholder?: string;
}

export interface ResolvedConfig {
  cwd: string;
  configPath: string | null;
  include: string[];
  exclude: string[];
  srcDir: string;
  outDir: string;
  title: string;
  description: string;
  style: DocStyle;
  includeInternal: boolean;
  generateReadme: boolean;
  format: OutputFormat;
  undocumentedPlaceholder: string;
}

export const DEFAULT_INCLUDE: readonly string[] = [
  "**/*.ts",
  "**/*.tsx",
  "**/*.js",
  "**/*.jsx",
  "**/*.mjs",
  "**/*.cjs",
];

export const DEFAULT_EXCLUDE: readonly string[] = [
  "node_modules",
  "dist",
  "build",
  "coverage",
  ".git",
  "**/*.test.*",
  "**/*.spec.*",
  "**/__tests__/**",
  "**/__fixtures__/**",
  "**/*.d.ts",
];

export const DEFAULT_UNDOCUMENTED_PLACEHOLDER = "No description provided.";

export const DEFAULT_CONFIG: Omit<ResolvedConfig, "cwd" | "configPath"> = {
  include: [...DEFAULT_INCLUDE],
  exclude: [...DEFAULT_EXCLUDE],
  srcDir: ".",
  outDir: "docs",
  title: "Project Documentation",
  description: "",
  style: "detailed",
  includeInternal: false,
  generateReadme: false,
  format: "markdown",
  undocumentedPlaceholder: DEFAULT_UNDOCUMENTED_PLACEHOLDER,
};
