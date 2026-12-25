import type { OutputFormat } from "../config/types.js";

export type CliCommand = "generate" | "init" | "check";

export interface ParsedArgs {
  command: CliCommand;
  cwd?: string;
  config?: string;
  out?: string;
  include?: string[];
  exclude?: string[];
  format?: OutputFormat;
  dryRun: boolean;
  watch: boolean;
  includeInternal: boolean;
  json: boolean;
  help: boolean;
  version: boolean;
}

const VALID_COMMANDS = new Set<string>(["generate", "init", "check"]);

function splitPatterns(raw: string): string[] {
  return raw
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
}

export function parseArgs(argv: string[]): ParsedArgs {
  const result: ParsedArgs = {
    command: "generate",
    dryRun: false,
    watch: false,
    includeInternal: false,
    json: false,
    help: false,
    version: false,
  };

  let commandSet = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;

    if (arg === "-h" || arg === "--help") {
      result.help = true;
      continue;
    }
    if (arg === "-v" || arg === "--version") {
      result.version = true;
      continue;
    }
    if (arg === "--dry-run") {
      result.dryRun = true;
      continue;
    }
    if (arg === "--watch") {
      result.watch = true;
      continue;
    }
    if (arg === "--include-internal") {
      result.includeInternal = true;
      continue;
    }
    if (arg === "--json") {
      result.json = true;
      continue;
    }

    if (arg.startsWith("--")) {
      const eqIdx = arg.indexOf("=");
      const flagName = eqIdx !== -1 ? arg.slice(0, eqIdx) : arg;
      const inlineValue = eqIdx !== -1 ? arg.slice(eqIdx + 1) : undefined;

      const consumeValue = (): string => {
        if (inlineValue !== undefined) return inlineValue;
        const next = argv[i + 1];
        if (next === undefined || next.startsWith("-")) {
          throw new Error(`Missing value for option ${flagName}.`);
        }
        i += 1;
        return next;
      };

      switch (flagName) {
        case "--cwd":
          result.cwd = consumeValue();
          break;
        case "--config":
          result.config = consumeValue();
          break;
        case "--out":
          result.out = consumeValue();
          break;
        case "--include": {
          const patterns = splitPatterns(consumeValue());
          result.include = [...(result.include ?? []), ...patterns];
          break;
        }
        case "--exclude": {
          const patterns = splitPatterns(consumeValue());
          result.exclude = [...(result.exclude ?? []), ...patterns];
          break;
        }
        case "--format": {
          const value = consumeValue();
          if (value !== "markdown" && value !== "json") {
            throw new Error(
              `Invalid value for --format: "${value}". Expected "markdown" or "json".`,
            );
          }
          result.format = value;
          break;
        }
        default:
          throw new Error(`Unknown option: ${flagName}`);
      }
      continue;
    }

    if (arg.startsWith("-")) {
      throw new Error(`Unknown option: ${arg}`);
    }

    if (!commandSet) {
      if (!VALID_COMMANDS.has(arg)) {
        throw new Error(
          `Unknown command: "${arg}". Expected "generate", "init", or "check".`,
        );
      }
      result.command = arg as CliCommand;
      commandSet = true;
      continue;
    }

    throw new Error(`Unexpected argument: "${arg}".`);
  }

  return result;
}
