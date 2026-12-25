export {
  DEFAULT_CONFIG,
  DEFAULT_EXCLUDE,
  DEFAULT_INCLUDE,
  DEFAULT_UNDOCUMENTED_PLACEHOLDER,
  type AutodocsConfig,
  type DocStyle,
  type OutputFormat,
  type ResolvedConfig,
} from "./config/types.js";

export {
  createStarterConfig,
  DEFAULT_CONFIG_FILENAME,
  loadConfig,
  type LoadConfigOptions,
} from "./config/load-config.js";

export {
  discoverFiles,
  type DiscoverFilesOptions,
} from "./scanner/discover-files.js";

export {
  getScriptKindForFile,
  parseSourceFile,
  parseSourceText,
  type ParsedSource,
} from "./scanner/parse-source.js";

export {
  extractJsDoc,
  isInternalDoc,
  parseJsDocComment,
} from "./scanner/extract-comments.js";

export {
  extractExportsFromSource,
  type ExtractExportsOptions,
} from "./scanner/extract-exports.js";

export {
  buildDocumentationModel,
  compareStrings,
  isExportDocumented,
  type BuildModelInput,
  type DocComment,
  type DocumentationModel,
  type EnumMemberDoc,
  type ExportDoc,
  type ExportKind,
  type MemberDoc,
  type ModuleDoc,
  type ParameterDoc,
  type ParamTag,
  type ProjectStats,
  type TypedTag,
} from "./model/documentation-model.js";

export {
  generateApiReference,
  MANAGED_MARKER,
  type GeneratedFile,
} from "./generators/api-reference.js";

export { generateMarkdownDocs } from "./generators/markdown.js";

export {
  generateReadmeSection,
  mergeReadme,
  README_END_MARKER,
  README_START_MARKER,
  type MergeReadmeResult,
} from "./generators/readme.js";

export { generateJson, generateJsonFiles } from "./generators/json.js";

export {
  compareModelWithDocs,
  isManagedFile,
  type ComparisonReport,
  type ExportIssue,
  type SignatureChange,
} from "./sync/compare.js";

export {
  applySyncPlan,
  buildSyncPlan,
  createUnifiedDiff,
  type ApplySyncPlanOptions,
  type BuildSyncPlanOptions,
  type PatchOperation,
  type PatchOperationType,
  type SyncPlan,
} from "./sync/patch.js";
