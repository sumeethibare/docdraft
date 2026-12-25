import type { DocumentationModel } from "../model/documentation-model.js";
import type { GeneratedFile } from "./api-reference.js";

export function generateJson(model: DocumentationModel): string {
  return `${JSON.stringify(model, null, 2)}\n`;
}

export function generateJsonFiles(model: DocumentationModel): GeneratedFile[] {
  return [
    {
      relativePath: "documentation.json",
      content: generateJson(model),
      managed: true,
    },
  ];
}
