import ts from "typescript";
import type {
  DocComment,
  EnumMemberDoc,
  ExportDoc,
  MemberDoc,
  ParameterDoc,
} from "../model/documentation-model.js";
import { extractJsDoc, isInternalDoc } from "./extract-comments.js";

export interface ExtractExportsOptions {
  filePath: string;
  includeInternal?: boolean;
}

function getLine(node: ts.Node, sourceFile: ts.SourceFile): number {
  return sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;
}

function hasModifier(
  node: ts.Node,
  kind: ts.SyntaxKind,
): boolean {
  if (!ts.canHaveModifiers(node)) return false;
  const modifiers = ts.getModifiers(node);
  return Boolean(modifiers?.some((m) => m.kind === kind));
}

function isExported(node: ts.Node): boolean {
  return hasModifier(node, ts.SyntaxKind.ExportKeyword);
}

function isDefaultExport(node: ts.Node): boolean {
  return hasModifier(node, ts.SyntaxKind.DefaultKeyword);
}

function isPrivateOrProtected(node: ts.Node): boolean {
  return (
    hasModifier(node, ts.SyntaxKind.PrivateKeyword) ||
    hasModifier(node, ts.SyntaxKind.ProtectedKeyword)
  );
}

function isPrivateIdentifierName(name: ts.PropertyName | undefined): boolean {
  return Boolean(name && ts.isPrivateIdentifier(name));
}

function normalizeWhitespace(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function formatTypeParameters(
  typeParams: ts.NodeArray<ts.TypeParameterDeclaration> | undefined,
  sourceFile: ts.SourceFile,
): string[] {
  if (!typeParams || typeParams.length === 0) return [];
  return typeParams.map((tp) => normalizeWhitespace(tp.getText(sourceFile)));
}

function formatTypeParamsBracket(typeParams: string[]): string {
  return typeParams.length > 0 ? `<${typeParams.join(", ")}>` : "";
}

function extractParameters(
  params: ts.NodeArray<ts.ParameterDeclaration>,
  sourceFile: ts.SourceFile,
  doc?: DocComment,
): ParameterDoc[] {
  return params.map((param) => {
    const name = normalizeWhitespace(param.name.getText(sourceFile));
    const type = param.type
      ? normalizeWhitespace(param.type.getText(sourceFile))
      : "unknown";
    const optional = Boolean(param.questionToken || param.initializer);
    const rest = Boolean(param.dotDotDotToken);
    const defaultValue = param.initializer
      ? normalizeWhitespace(param.initializer.getText(sourceFile))
      : undefined;

    const paramDoc = doc?.params.find((p) => p.name === name);
    const result: ParameterDoc = {
      name,
      type,
      optional,
      rest,
    };
    if (defaultValue !== undefined) {
      result.defaultValue = defaultValue;
    }
    if (paramDoc?.description) {
      result.description = paramDoc.description;
    }
    return result;
  });
}

function formatParametersList(params: ParameterDoc[]): string {
  return params
    .map((p) => {
      const prefix = p.rest ? "..." : "";
      const opt = !p.rest && p.optional && p.defaultValue === undefined ? "?" : "";
      const def = p.defaultValue !== undefined ? ` = ${p.defaultValue}` : "";
      return `${prefix}${p.name}${opt}: ${p.type}${def}`;
    })
    .join(", ");
}

function formatFunctionSignature(
  name: string,
  options: {
    isAsync: boolean;
    isDefault: boolean;
    typeParameters: string[];
    parameters: ParameterDoc[];
    returnType?: string;
  },
): string {
  const exportPrefix = options.isDefault ? "export default " : "export ";
  const asyncPrefix = options.isAsync ? "async " : "";
  const generics = formatTypeParamsBracket(options.typeParameters);
  const params = formatParametersList(options.parameters);
  const ret = options.returnType ? `: ${options.returnType}` : "";
  return `${exportPrefix}${asyncPrefix}function ${name}${generics}(${params})${ret}`;
}

function extractHeritage(
  clauses: ts.NodeArray<ts.HeritageClause> | undefined,
  sourceFile: ts.SourceFile,
): string[] {
  if (!clauses || clauses.length === 0) return [];
  return clauses.map((clause) => normalizeWhitespace(clause.getText(sourceFile)));
}

function extractClassMembers(
  node: ts.ClassDeclaration,
  sourceFile: ts.SourceFile,
  includeInternal: boolean,
): MemberDoc[] {
  const members: MemberDoc[] = [];

  for (const member of node.members) {
    if (isPrivateOrProtected(member)) continue;

    if (
      ts.isConstructorDeclaration(member)
    ) {
      const doc = extractJsDoc(member, sourceFile);
      if (!includeInternal && isInternalDoc(doc)) continue;
      const parameters = extractParameters(member.parameters, sourceFile, doc);
      members.push({
        name: "constructor",
        kind: "constructor",
        signature: `constructor(${formatParametersList(parameters)})`,
        parameters,
        line: getLine(member, sourceFile),
        doc,
      });
      continue;
    }

    if (isPrivateIdentifierName(member.name)) continue;

    const doc = extractJsDoc(member, sourceFile);
    if (!includeInternal && isInternalDoc(doc)) continue;

    const isStatic = hasModifier(member, ts.SyntaxKind.StaticKeyword);
    const isAsync = hasModifier(member, ts.SyntaxKind.AsyncKeyword);
    const isReadonly = hasModifier(member, ts.SyntaxKind.ReadonlyKeyword);
    const isAbstract = hasModifier(member, ts.SyntaxKind.AbstractKeyword);

    if (ts.isMethodDeclaration(member)) {
      const name = member.name.getText(sourceFile);
      const typeParameters = formatTypeParameters(member.typeParameters, sourceFile);
      const parameters = extractParameters(member.parameters, sourceFile, doc);
      const returnType = member.type
        ? normalizeWhitespace(member.type.getText(sourceFile))
        : undefined;
      const isOptional = Boolean(member.questionToken);
      const prefixes = [
        isStatic ? "static" : "",
        isAbstract ? "abstract" : "",
        isAsync ? "async" : "",
      ]
        .filter(Boolean)
        .join(" ");
      const prefixStr = prefixes ? `${prefixes} ` : "";
      const signature = `${prefixStr}${name}${isOptional ? "?" : ""}${formatTypeParamsBracket(typeParameters)}(${formatParametersList(parameters)})${returnType ? `: ${returnType}` : ""}`;

      members.push({
        name,
        kind: "method",
        signature,
        isStatic: isStatic || undefined,
        isAsync: isAsync || undefined,
        isAbstract: isAbstract || undefined,
        isOptional: isOptional || undefined,
        typeParameters: typeParameters.length > 0 ? typeParameters : undefined,
        parameters,
        returnType,
        line: getLine(member, sourceFile),
        doc,
      });
      continue;
    }

    if (ts.isPropertyDeclaration(member)) {
      const name = member.name.getText(sourceFile);
      const isOptional = Boolean(member.questionToken);
      const type = member.type
        ? normalizeWhitespace(member.type.getText(sourceFile))
        : undefined;
      const prefixes = [
        isStatic ? "static" : "",
        isAbstract ? "abstract" : "",
        isReadonly ? "readonly" : "",
      ]
        .filter(Boolean)
        .join(" ");
      const prefixStr = prefixes ? `${prefixes} ` : "";
      const signature = `${prefixStr}${name}${isOptional ? "?" : ""}${type ? `: ${type}` : ""}`;

      members.push({
        name,
        kind: "property",
        signature,
        isStatic: isStatic || undefined,
        isAbstract: isAbstract || undefined,
        isReadonly: isReadonly || undefined,
        isOptional: isOptional || undefined,
        type,
        line: getLine(member, sourceFile),
        doc,
      });
      continue;
    }

    if (ts.isGetAccessorDeclaration(member)) {
      const name = member.name.getText(sourceFile);
      const returnType = member.type
        ? normalizeWhitespace(member.type.getText(sourceFile))
        : undefined;
      const staticPrefix = isStatic ? "static " : "";
      members.push({
        name,
        kind: "getter",
        signature: `${staticPrefix}get ${name}()${returnType ? `: ${returnType}` : ""}`,
        isStatic: isStatic || undefined,
        returnType,
        line: getLine(member, sourceFile),
        doc,
      });
      continue;
    }

    if (ts.isSetAccessorDeclaration(member)) {
      const name = member.name.getText(sourceFile);
      const parameters = extractParameters(member.parameters, sourceFile, doc);
      const staticPrefix = isStatic ? "static " : "";
      members.push({
        name,
        kind: "setter",
        signature: `${staticPrefix}set ${name}(${formatParametersList(parameters)})`,
        isStatic: isStatic || undefined,
        parameters,
        line: getLine(member, sourceFile),
        doc,
      });
    }
  }

  return members;
}

function extractInterfaceMembers(
  node: ts.InterfaceDeclaration,
  sourceFile: ts.SourceFile,
  includeInternal: boolean,
): MemberDoc[] {
  const members: MemberDoc[] = [];

  for (const member of node.members) {
    const doc = extractJsDoc(member, sourceFile);
    if (!includeInternal && isInternalDoc(doc)) continue;

    if (ts.isPropertySignature(member)) {
      const name = member.name.getText(sourceFile);
      const isReadonly = hasModifier(member, ts.SyntaxKind.ReadonlyKeyword);
      const isOptional = Boolean(member.questionToken);
      const type = member.type
        ? normalizeWhitespace(member.type.getText(sourceFile))
        : "unknown";
      const roPrefix = isReadonly ? "readonly " : "";
      members.push({
        name,
        kind: "property",
        signature: `${roPrefix}${name}${isOptional ? "?" : ""}: ${type}`,
        isReadonly: isReadonly || undefined,
        isOptional: isOptional || undefined,
        type,
        line: getLine(member, sourceFile),
        doc,
      });
      continue;
    }

    if (ts.isMethodSignature(member)) {
      const name = member.name.getText(sourceFile);
      const isOptional = Boolean(member.questionToken);
      const typeParameters = formatTypeParameters(member.typeParameters, sourceFile);
      const parameters = extractParameters(member.parameters, sourceFile, doc);
      const returnType = member.type
        ? normalizeWhitespace(member.type.getText(sourceFile))
        : undefined;
      members.push({
        name,
        kind: "method",
        signature: `${name}${isOptional ? "?" : ""}${formatTypeParamsBracket(typeParameters)}(${formatParametersList(parameters)})${returnType ? `: ${returnType}` : ""}`,
        isOptional: isOptional || undefined,
        typeParameters: typeParameters.length > 0 ? typeParameters : undefined,
        parameters,
        returnType,
        line: getLine(member, sourceFile),
        doc,
      });
      continue;
    }

    if (ts.isIndexSignatureDeclaration(member)) {
      const text = normalizeWhitespace(member.getText(sourceFile)).replace(/;$/, "");
      members.push({
        name: "[index]",
        kind: "index",
        signature: text,
        line: getLine(member, sourceFile),
        doc,
      });
    }
  }

  return members;
}

function truncateText(text: string, maxLength = 120): string {
  const normalized = normalizeWhitespace(text);
  if (normalized.length <= maxLength) return normalized;
  return `${normalized.slice(0, maxLength - 3)}...`;
}

function buildFunctionExportDoc(
  node: ts.FunctionDeclaration,
  sourceFile: ts.SourceFile,
  filePath: string,
  overrideName?: string,
  overrideDefault?: boolean,
): ExportDoc {
  const doc = extractJsDoc(node, sourceFile);
  const isDefault = overrideDefault ?? isDefaultExport(node);
  const localName = node.name?.text;
  const name = overrideName ?? localName ?? "default";
  const isAsync = hasModifier(node, ts.SyntaxKind.AsyncKeyword);
  const typeParameters = formatTypeParameters(node.typeParameters, sourceFile);
  const parameters = extractParameters(node.parameters, sourceFile, doc);
  const returnType = node.type
    ? normalizeWhitespace(node.type.getText(sourceFile))
    : undefined;
  const signature = formatFunctionSignature(name, {
    isAsync,
    isDefault,
    typeParameters,
    parameters,
    returnType,
  });

  const exportDoc: ExportDoc = {
    name,
    kind: "function",
    filePath,
    line: getLine(node, sourceFile),
    signature,
    isDefault,
    isInternal: isInternalDoc(doc),
    isAsync: isAsync || undefined,
    localName: localName && localName !== name ? localName : undefined,
    typeParameters: typeParameters.length > 0 ? typeParameters : undefined,
    parameters,
    returnType,
    doc,
  };
  return exportDoc;
}

function buildClassExportDoc(
  node: ts.ClassDeclaration,
  sourceFile: ts.SourceFile,
  filePath: string,
  includeInternal: boolean,
  overrideName?: string,
  overrideDefault?: boolean,
): ExportDoc {
  const doc = extractJsDoc(node, sourceFile);
  const isDefault = overrideDefault ?? isDefaultExport(node);
  const localName = node.name?.text;
  const name = overrideName ?? localName ?? "default";
  const isAbstract = hasModifier(node, ts.SyntaxKind.AbstractKeyword);
  const typeParameters = formatTypeParameters(node.typeParameters, sourceFile);
  const heritage = extractHeritage(node.heritageClauses, sourceFile);
  const members = extractClassMembers(node, sourceFile, includeInternal);

  const exportPrefix = isDefault ? "export default " : "export ";
  const abstractPrefix = isAbstract ? "abstract " : "";
  const heritageSuffix = heritage.length > 0 ? ` ${heritage.join(" ")}` : "";
  const signature = `${exportPrefix}${abstractPrefix}class ${name}${formatTypeParamsBracket(typeParameters)}${heritageSuffix}`;

  return {
    name,
    kind: "class",
    filePath,
    line: getLine(node, sourceFile),
    signature,
    isDefault,
    isInternal: isInternalDoc(doc),
    localName: localName && localName !== name ? localName : undefined,
    typeParameters: typeParameters.length > 0 ? typeParameters : undefined,
    heritage: heritage.length > 0 ? heritage : undefined,
    members,
    doc,
  };
}

function buildInterfaceExportDoc(
  node: ts.InterfaceDeclaration,
  sourceFile: ts.SourceFile,
  filePath: string,
  includeInternal: boolean,
  overrideName?: string,
): ExportDoc {
  const doc = extractJsDoc(node, sourceFile);
  const localName = node.name.text;
  const name = overrideName ?? localName;
  const typeParameters = formatTypeParameters(node.typeParameters, sourceFile);
  const heritage = extractHeritage(node.heritageClauses, sourceFile);
  const members = extractInterfaceMembers(node, sourceFile, includeInternal);
  const heritageSuffix = heritage.length > 0 ? ` ${heritage.join(" ")}` : "";
  const signature = `export interface ${name}${formatTypeParamsBracket(typeParameters)}${heritageSuffix}`;

  return {
    name,
    kind: "interface",
    filePath,
    line: getLine(node, sourceFile),
    signature,
    isDefault: false,
    isInternal: isInternalDoc(doc),
    localName: localName !== name ? localName : undefined,
    typeParameters: typeParameters.length > 0 ? typeParameters : undefined,
    heritage: heritage.length > 0 ? heritage : undefined,
    members,
    doc,
  };
}

function buildTypeExportDoc(
  node: ts.TypeAliasDeclaration,
  sourceFile: ts.SourceFile,
  filePath: string,
  overrideName?: string,
): ExportDoc {
  const doc = extractJsDoc(node, sourceFile);
  const localName = node.name.text;
  const name = overrideName ?? localName;
  const typeParameters = formatTypeParameters(node.typeParameters, sourceFile);
  const typeText = normalizeWhitespace(node.type.getText(sourceFile));
  const signature = `export type ${name}${formatTypeParamsBracket(typeParameters)} = ${typeText}`;

  return {
    name,
    kind: "type",
    filePath,
    line: getLine(node, sourceFile),
    signature,
    isDefault: false,
    isInternal: isInternalDoc(doc),
    localName: localName !== name ? localName : undefined,
    typeParameters: typeParameters.length > 0 ? typeParameters : undefined,
    typeText,
    doc,
  };
}

function buildEnumExportDoc(
  node: ts.EnumDeclaration,
  sourceFile: ts.SourceFile,
  filePath: string,
  includeInternal: boolean,
  overrideName?: string,
): ExportDoc {
  const doc = extractJsDoc(node, sourceFile);
  const localName = node.name.text;
  const name = overrideName ?? localName;
  const isConst = hasModifier(node, ts.SyntaxKind.ConstKeyword);
  const enumMembers: EnumMemberDoc[] = [];

  for (const member of node.members) {
    const memberDoc = extractJsDoc(member, sourceFile);
    if (!includeInternal && isInternalDoc(memberDoc)) continue;
    enumMembers.push({
      name: member.name.getText(sourceFile),
      value: member.initializer
        ? normalizeWhitespace(member.initializer.getText(sourceFile))
        : undefined,
      line: getLine(member, sourceFile),
      doc: memberDoc,
    });
  }

  const signature = `export ${isConst ? "const " : ""}enum ${name}`;

  return {
    name,
    kind: "enum",
    filePath,
    line: getLine(node, sourceFile),
    signature,
    isDefault: false,
    isInternal: isInternalDoc(doc),
    localName: localName !== name ? localName : undefined,
    enumMembers,
    doc,
  };
}

function buildVariableExportDocs(
  statement: ts.VariableStatement,
  sourceFile: ts.SourceFile,
  filePath: string,
  onlyName?: string,
  aliasName?: string,
): ExportDoc[] {
  const stmtDoc = extractJsDoc(statement, sourceFile);
  const flags = statement.declarationList.flags;
  const variableKind: "const" | "let" | "var" =
    (flags & ts.NodeFlags.Const) !== 0
      ? "const"
      : (flags & ts.NodeFlags.Let) !== 0
        ? "let"
        : "var";

  const results: ExportDoc[] = [];

  for (const decl of statement.declarationList.declarations) {
    if (!ts.isIdentifier(decl.name)) continue;
    const localName = decl.name.text;
    if (onlyName && localName !== onlyName) continue;
    const name = aliasName ?? localName;
    const declDoc = extractJsDoc(decl, sourceFile) ?? stmtDoc;
    const typeText = decl.type
      ? normalizeWhitespace(decl.type.getText(sourceFile))
      : undefined;

    if (
      !typeText &&
      decl.initializer &&
      (ts.isArrowFunction(decl.initializer) ||
        ts.isFunctionExpression(decl.initializer))
    ) {
      const fnInit = decl.initializer;
      const isAsync = hasModifier(fnInit, ts.SyntaxKind.AsyncKeyword);
      const typeParameters = formatTypeParameters(
        fnInit.typeParameters,
        sourceFile,
      );
      const parameters = extractParameters(
        fnInit.parameters,
        sourceFile,
        declDoc,
      );
      const returnType = fnInit.type
        ? normalizeWhitespace(fnInit.type.getText(sourceFile))
        : undefined;
      const asyncPrefix = isAsync ? "async " : "";
      const generics = formatTypeParamsBracket(typeParameters);
      const paramsStr = formatParametersList(parameters);
      const retStr = returnType ? `: ${returnType}` : "";
      const signature = ts.isArrowFunction(fnInit)
        ? `export ${variableKind} ${name} = ${asyncPrefix}${generics}(${paramsStr})${retStr} => ...`
        : `export ${variableKind} ${name} = ${asyncPrefix}function${fnInit.name ? ` ${fnInit.name.text}` : ""}${generics}(${paramsStr})${retStr}`;

      results.push({
        name,
        kind: "constant",
        filePath,
        line: getLine(decl, sourceFile),
        signature,
        isDefault: false,
        isInternal: isInternalDoc(declDoc),
        isAsync: isAsync || undefined,
        localName: localName !== name ? localName : undefined,
        variableKind,
        typeParameters: typeParameters.length > 0 ? typeParameters : undefined,
        parameters,
        returnType,
        doc: declDoc,
      });
      continue;
    }

    const initializer = decl.initializer
      ? truncateText(decl.initializer.getText(sourceFile))
      : undefined;

    const sigParts = [`export ${variableKind} ${name}`];
    if (typeText) {
      sigParts.push(`: ${typeText}`);
    } else if (initializer) {
      sigParts.push(` = ${initializer}`);
    }

    results.push({
      name,
      kind: "constant",
      filePath,
      line: getLine(decl, sourceFile),
      signature: sigParts.join(""),
      isDefault: false,
      isInternal: isInternalDoc(declDoc),
      localName: localName !== name ? localName : undefined,
      variableKind,
      typeText,
      initializer,
      doc: declDoc,
    });
  }

  return results;
}

export function extractExportsFromSource(
  sourceFile: ts.SourceFile,
  options: ExtractExportsOptions,
): ExportDoc[] {
  const filePath = options.filePath.replace(/\\/g, "/");
  const includeInternal = options.includeInternal ?? false;

  const exports: ExportDoc[] = [];
  // Track local declarations so `export { foo }` and `export default foo` resolve details
  const localDeclarations = new Map<string, ts.Statement[]>();
  // Track exported function declarations for overload grouping
  const exportedFunctions = new Map<
    string,
    {
      overloads: ExportDoc[];
      implementation?: ExportDoc;
    }
  >();

  function recordLocal(name: string, stmt: ts.Statement): void {
    const existing = localDeclarations.get(name);
    if (existing) {
      existing.push(stmt);
    } else {
      localDeclarations.set(name, [stmt]);
    }
  }

  function addFunctionEntry(key: string, doc: ExportDoc, isOverload: boolean): void {
    let bucket = exportedFunctions.get(key);
    if (!bucket) {
      bucket = { overloads: [] };
      exportedFunctions.set(key, bucket);
    }
    if (isOverload) {
      bucket.overloads.push(doc);
    } else {
      bucket.implementation = doc;
    }
  }

  // First pass: index local declarations
  for (const stmt of sourceFile.statements) {
    if (ts.isFunctionDeclaration(stmt) && stmt.name) {
      recordLocal(stmt.name.text, stmt);
    } else if (ts.isClassDeclaration(stmt) && stmt.name) {
      recordLocal(stmt.name.text, stmt);
    } else if (ts.isInterfaceDeclaration(stmt)) {
      recordLocal(stmt.name.text, stmt);
    } else if (ts.isTypeAliasDeclaration(stmt)) {
      recordLocal(stmt.name.text, stmt);
    } else if (ts.isEnumDeclaration(stmt)) {
      recordLocal(stmt.name.text, stmt);
    } else if (ts.isVariableStatement(stmt)) {
      for (const decl of stmt.declarationList.declarations) {
        if (ts.isIdentifier(decl.name)) {
          recordLocal(decl.name.text, stmt);
        }
      }
    }
  }

  function emitFromLocalStatements(
    stmts: ts.Statement[],
    localName: string,
    exportedName: string,
    isDefault: boolean,
    fallbackDoc?: DocComment,
  ): boolean {
    let emitted = false;
    for (const stmt of stmts) {
      if (ts.isFunctionDeclaration(stmt)) {
        const doc = buildFunctionExportDoc(
          stmt,
          sourceFile,
          filePath,
          exportedName,
          isDefault,
        );
        if (!doc.doc && fallbackDoc) doc.doc = fallbackDoc;
        if (!doc.isInternal && fallbackDoc && isInternalDoc(fallbackDoc)) {
          doc.isInternal = true;
        }
        const key = `${isDefault ? "default:" : ""}${exportedName}`;
        addFunctionEntry(key, doc, !stmt.body);
        emitted = true;
      } else if (ts.isClassDeclaration(stmt)) {
        const doc = buildClassExportDoc(
          stmt,
          sourceFile,
          filePath,
          includeInternal,
          exportedName,
          isDefault,
        );
        if (!doc.doc && fallbackDoc) doc.doc = fallbackDoc;
        if (!doc.isInternal && fallbackDoc && isInternalDoc(fallbackDoc)) {
          doc.isInternal = true;
        }
        exports.push(doc);
        emitted = true;
      } else if (ts.isInterfaceDeclaration(stmt)) {
        const doc = buildInterfaceExportDoc(
          stmt,
          sourceFile,
          filePath,
          includeInternal,
          exportedName,
        );
        if (!doc.doc && fallbackDoc) doc.doc = fallbackDoc;
        doc.isDefault = isDefault;
        exports.push(doc);
        emitted = true;
      } else if (ts.isTypeAliasDeclaration(stmt)) {
        const doc = buildTypeExportDoc(
          stmt,
          sourceFile,
          filePath,
          exportedName,
        );
        if (!doc.doc && fallbackDoc) doc.doc = fallbackDoc;
        doc.isDefault = isDefault;
        exports.push(doc);
        emitted = true;
      } else if (ts.isEnumDeclaration(stmt)) {
        const doc = buildEnumExportDoc(
          stmt,
          sourceFile,
          filePath,
          includeInternal,
          exportedName,
        );
        if (!doc.doc && fallbackDoc) doc.doc = fallbackDoc;
        doc.isDefault = isDefault;
        exports.push(doc);
        emitted = true;
      } else if (ts.isVariableStatement(stmt)) {
        const docs = buildVariableExportDocs(
          stmt,
          sourceFile,
          filePath,
          localName,
          exportedName,
        );
        for (const d of docs) {
          if (!d.doc && fallbackDoc) d.doc = fallbackDoc;
          if (!d.isInternal && fallbackDoc && isInternalDoc(fallbackDoc)) {
            d.isInternal = true;
          }
          d.isDefault = isDefault;
          exports.push(d);
          emitted = true;
        }
      }
    }
    return emitted;
  }

  // Second pass: extract exports
  for (const stmt of sourceFile.statements) {
    if (ts.isFunctionDeclaration(stmt) && isExported(stmt)) {
      const defaultFlag = isDefaultExport(stmt);
      const doc = buildFunctionExportDoc(stmt, sourceFile, filePath);
      const key = `${defaultFlag ? "default:" : ""}${doc.name}`;
      addFunctionEntry(key, doc, !stmt.body);
      continue;
    }

    if (ts.isClassDeclaration(stmt) && isExported(stmt)) {
      exports.push(
        buildClassExportDoc(stmt, sourceFile, filePath, includeInternal),
      );
      continue;
    }

    if (ts.isInterfaceDeclaration(stmt) && isExported(stmt)) {
      exports.push(
        buildInterfaceExportDoc(stmt, sourceFile, filePath, includeInternal),
      );
      continue;
    }

    if (ts.isTypeAliasDeclaration(stmt) && isExported(stmt)) {
      exports.push(buildTypeExportDoc(stmt, sourceFile, filePath));
      continue;
    }

    if (ts.isEnumDeclaration(stmt) && isExported(stmt)) {
      exports.push(
        buildEnumExportDoc(stmt, sourceFile, filePath, includeInternal),
      );
      continue;
    }

    if (ts.isVariableStatement(stmt) && isExported(stmt)) {
      exports.push(...buildVariableExportDocs(stmt, sourceFile, filePath));
      continue;
    }

    // `export default expr;`
    if (ts.isExportAssignment(stmt) && !stmt.isExportEquals) {
      const doc = extractJsDoc(stmt, sourceFile);
      if (ts.isIdentifier(stmt.expression)) {
        const localName = stmt.expression.text;
        const stmts = localDeclarations.get(localName);
        if (
          stmts &&
          emitFromLocalStatements(stmts, localName, localName, true, doc)
        ) {
          continue;
        }
        exports.push({
          name: "default",
          kind: "default",
          filePath,
          line: getLine(stmt, sourceFile),
          signature: `export default ${localName}`,
          isDefault: true,
          isInternal: isInternalDoc(doc),
          localName,
          doc,
        });
      } else if (
        ts.isArrowFunction(stmt.expression) ||
        ts.isFunctionExpression(stmt.expression)
      ) {
        const fnExpr = stmt.expression;
        const isAsync = hasModifier(fnExpr, ts.SyntaxKind.AsyncKeyword);
        const typeParameters = formatTypeParameters(
          fnExpr.typeParameters,
          sourceFile,
        );
        const parameters = extractParameters(
          fnExpr.parameters,
          sourceFile,
          doc,
        );
        const returnType = fnExpr.type
          ? normalizeWhitespace(fnExpr.type.getText(sourceFile))
          : undefined;
        const asyncPrefix = isAsync ? "async " : "";
        const generics = formatTypeParamsBracket(typeParameters);
        const paramsStr = formatParametersList(parameters);
        const retStr = returnType ? `: ${returnType}` : "";
        const signature = ts.isArrowFunction(fnExpr)
          ? `export default ${asyncPrefix}${generics}(${paramsStr})${retStr} => ...`
          : `export default ${asyncPrefix}function${fnExpr.name ? ` ${fnExpr.name.text}` : ""}${generics}(${paramsStr})${retStr}`;
        exports.push({
          name: "default",
          kind: "default",
          filePath,
          line: getLine(stmt, sourceFile),
          signature,
          isDefault: true,
          isInternal: isInternalDoc(doc),
          isAsync: isAsync || undefined,
          typeParameters: typeParameters.length > 0 ? typeParameters : undefined,
          parameters,
          returnType,
          doc,
        });
      } else {
        const exprText = truncateText(stmt.expression.getText(sourceFile));
        exports.push({
          name: "default",
          kind: "default",
          filePath,
          line: getLine(stmt, sourceFile),
          signature: `export default ${exprText}`,
          isDefault: true,
          isInternal: isInternalDoc(doc),
          initializer: exprText,
          doc,
        });
      }
      continue;
    }

    // `export { ... } from "./mod"`, `export { ... }`, `export * from "./mod"`, `export * as ns from "./mod"`
    if (ts.isExportDeclaration(stmt)) {
      const stmtDoc = extractJsDoc(stmt, sourceFile);
      const moduleSpecifier =
        stmt.moduleSpecifier && ts.isStringLiteral(stmt.moduleSpecifier)
          ? stmt.moduleSpecifier.text
          : undefined;
      const isTypeOnlyStmt = Boolean(stmt.isTypeOnly);

      if (!stmt.exportClause && moduleSpecifier) {
        // export * from "./mod"
        exports.push({
          name: "*",
          kind: "re-export",
          filePath,
          line: getLine(stmt, sourceFile),
          signature: `export ${isTypeOnlyStmt ? "type " : ""}* from "${moduleSpecifier}"`,
          isDefault: false,
          isInternal: isInternalDoc(stmtDoc),
          isTypeOnly: isTypeOnlyStmt || undefined,
          isWildcard: true,
          source: moduleSpecifier,
          doc: stmtDoc,
        });
        continue;
      }

      if (stmt.exportClause && ts.isNamespaceExport(stmt.exportClause) && moduleSpecifier) {
        const nsName = stmt.exportClause.name.text;
        exports.push({
          name: nsName,
          kind: "re-export",
          filePath,
          line: getLine(stmt, sourceFile),
          signature: `export ${isTypeOnlyStmt ? "type " : ""}* as ${nsName} from "${moduleSpecifier}"`,
          isDefault: false,
          isInternal: isInternalDoc(stmtDoc),
          isTypeOnly: isTypeOnlyStmt || undefined,
          isWildcard: true,
          source: moduleSpecifier,
          doc: stmtDoc,
        });
        continue;
      }

      if (stmt.exportClause && ts.isNamedExports(stmt.exportClause)) {
        for (const el of stmt.exportClause.elements) {
          const exportedName = el.name.text;
          const localName = el.propertyName ? el.propertyName.text : exportedName;
          const isTypeOnly = isTypeOnlyStmt || Boolean(el.isTypeOnly);

          if (moduleSpecifier) {
            const aliasPart =
              localName !== exportedName
                ? `${localName} as ${exportedName}`
                : exportedName;
            exports.push({
              name: exportedName,
              kind: "re-export",
              filePath,
              line: getLine(el, sourceFile),
              signature: `export ${isTypeOnly ? "type " : ""}{ ${aliasPart} } from "${moduleSpecifier}"`,
              isDefault: exportedName === "default",
              isInternal: isInternalDoc(stmtDoc),
              isTypeOnly: isTypeOnly || undefined,
              localName: localName !== exportedName ? localName : undefined,
              source: moduleSpecifier,
              doc: stmtDoc,
            });
          } else {
            const stmts = localDeclarations.get(localName);
            if (
              stmts &&
              emitFromLocalStatements(
                stmts,
                localName,
                exportedName,
                exportedName === "default",
                stmtDoc,
              )
            ) {
              continue;
            }
            exports.push({
              name: exportedName,
              kind: "re-export",
              filePath,
              line: getLine(el, sourceFile),
              signature: `export ${isTypeOnly ? "type " : ""}{ ${localName !== exportedName ? `${localName} as ${exportedName}` : exportedName} }`,
              isDefault: exportedName === "default",
              isInternal: isInternalDoc(stmtDoc),
              isTypeOnly: isTypeOnly || undefined,
              localName: localName !== exportedName ? localName : undefined,
              doc: stmtDoc,
            });
          }
        }
      }
    }
  }

  // Merge grouped function overloads
  for (const bucket of exportedFunctions.values()) {
    if (bucket.overloads.length > 0) {
      const primary = bucket.overloads[0]!;
      const impl = bucket.implementation;
      const doc =
        bucket.overloads.find((o) => o.doc)?.doc ?? impl?.doc;
      const overloadSigs = bucket.overloads.map((o) => o.signature);
      const isInternal =
        isInternalDoc(doc) ||
        primary.isInternal ||
        Boolean(impl?.isInternal);

      exports.push({
        ...primary,
        doc,
        isInternal,
        overloads: overloadSigs,
        signature: overloadSigs.join("\n"),
        isAsync: primary.isAsync ?? impl?.isAsync,
        parameters: primary.parameters,
        returnType: primary.returnType ?? impl?.returnType,
      });
    } else if (bucket.implementation) {
      exports.push(bucket.implementation);
    }
  }

  return exports.filter((exp) => includeInternal || !exp.isInternal);
}
