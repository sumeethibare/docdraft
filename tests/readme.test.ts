import { describe, expect, it } from "vitest";
import {
  buildDocumentationModel,
  extractExportsFromSource,
  mergeReadme,
  parseSourceText,
  README_END_MARKER,
  README_START_MARKER,
} from "../src/index.js";

function sampleModel() {
  const parsed = parseSourceText(
    "src/index.ts",
    "/** Greets someone. */\nexport function greet(name: string): string { return name; }\n",
  );
  return buildDocumentationModel({
    project: {
      title: "my-pkg",
      description: "My package description",
      style: "detailed",
      srcDir: "src",
      outDir: "docs",
    },
    modules: [
      {
        filePath: parsed.filePath,
        exports: extractExportsFromSource(parsed.sourceFile, {
          filePath: parsed.filePath,
        }),
      },
    ],
  });
}

describe("readme", () => {
  it("preserves manual sections outside autodocs start/end markers byte-for-byte", () => {
    const model = sampleModel();
    const header = "# Custom Title\n\nHand-written intro paragraph.\n\n";
    const footer = "\n\n## Manual Footer\n\nKeep every character here!\n";
    const existing = `${header}${README_START_MARKER}\nold generated text\n${README_END_MARKER}${footer}`;

    const merged = mergeReadme(existing, model);
    expect(merged.action).toBe("updated");
    expect(merged.content.startsWith(header + README_START_MARKER)).toBe(true);
    expect(merged.content.endsWith(README_END_MARKER + footer)).toBe(true);
    expect(merged.content).not.toContain("old generated text");
    expect(merged.content).toContain("src/index.ts");
  });

  it("appends marker block safely when existing README has no markers", () => {
    const model = sampleModel();
    const existing = "# Existing Manual README\n\nWritten by humans.\n";
    const merged = mergeReadme(existing, model);

    expect(merged.action).toBe("appended");
    expect(merged.content.startsWith(existing)).toBe(true);
    expect(merged.content).toContain(README_START_MARKER);
    expect(merged.content).toContain(README_END_MARKER);
  });

  it("creates a starter README with markers when none exists", () => {
    const model = sampleModel();
    const merged = mergeReadme(null, model);

    expect(merged.action).toBe("created");
    expect(merged.content).toContain("# my-pkg");
    expect(merged.content).toContain("My package description");
    expect(merged.content).toContain(README_START_MARKER);
    expect(merged.content).toContain(README_END_MARKER);
  });

  it("preserves CRLF line endings and manual sections on update and append", () => {
    const model = sampleModel();
    const header = "# CRLF Project\r\n\r\nManual intro.\r\n\r\n";
    const footer = "\r\n\r\n## Manual Footer\r\n\r\nKeep CRLF!\r\n";
    const existing = `${header}${README_START_MARKER}\r\nold line\r\n${README_END_MARKER}${footer}`;

    const updated = mergeReadme(existing, model);
    expect(updated.action).toBe("updated");
    expect(updated.content.startsWith(header + README_START_MARKER)).toBe(true);
    expect(updated.content.endsWith(README_END_MARKER + footer)).toBe(true);
    expect(updated.content).not.toContain("old line");
    // Verify no stray bare LF inside generated block
    expect(updated.content.replace(/\r\n/g, "")).not.toContain("\n");

    const withoutMarkers = "# CRLF Only\r\n\r\nHand-written.\r\n";
    const appended = mergeReadme(withoutMarkers, model);
    expect(appended.action).toBe("appended");
    expect(appended.content.startsWith(withoutMarkers)).toBe(true);
    expect(appended.content.replace(/\r\n/g, "")).not.toContain("\n");
  });

  it("leaves README untouched when markers are malformed, unclosed, or reversed", () => {
    const model = sampleModel();

    const onlyStart = `# Title\n\n${README_START_MARKER}\nManual notes to keep!\n`;
    const r1 = mergeReadme(onlyStart, model);
    expect(r1.action).toBe("skipped");
    expect(r1.warning).toBeTruthy();
    expect(r1.content).toBe(onlyStart);

    const onlyEnd = `# Title\n\nManual notes!\n${README_END_MARKER}\n`;
    const r2 = mergeReadme(onlyEnd, model);
    expect(r2.action).toBe("skipped");
    expect(r2.warning).toBeTruthy();
    expect(r2.content).toBe(onlyEnd);

    const reversed = `# Title\n${README_END_MARKER}\nkeep me\n${README_START_MARKER}\n`;
    const r3 = mergeReadme(reversed, model);
    expect(r3.action).toBe("skipped");
    expect(r3.warning).toBeTruthy();
    expect(r3.content).toBe(reversed);

    const duplicate = `${README_START_MARKER}\nA\n${README_END_MARKER}\nkeep\n${README_START_MARKER}\nB\n${README_END_MARKER}\n`;
    const r4 = mergeReadme(duplicate, model);
    expect(r4.action).toBe("skipped");
    expect(r4.warning).toBeTruthy();
    expect(r4.content).toBe(duplicate);
  });
});
