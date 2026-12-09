// The TypeScript head mapping: each function that ESLint reports, by its head, with its `Where`.
import ts from "typescript";
import { z } from "zod";

// The ESLint node types of a function; a class field initializer or static block is no function.
const FUNCTION_NODES = new Set([
  "FunctionDeclaration",
  "FunctionExpression",
  "ArrowFunctionExpression",
]);

export type Fn = {
  name?: string;
  where: string;
  line: number;
  column: number;
  start: number;
  end: number;
  complexity: number;
};

// The JSON output of ESLint, as `tool-runs.ts` reads it.
export const EslintOutput = z.array(
  z.object({
    filePath: z.string(),
    messages: z.array(
      z.object({
        ruleId: z.string().nullable(),
        line: z.number(),
        column: z.number(),
        nodeType: z.string().nullable().optional(),
        message: z.string(),
      }),
    ),
  }),
);
type EslintMessage = z.infer<typeof EslintOutput>[number]["messages"][number];

// The position where ESLint's `complexity` message puts the head of `node`.
const headOf = (node: ts.FunctionLikeDeclaration, source: ts.SourceFile) => {
  const parent = node.parent;
  if (ts.isPropertyAssignment(parent) || ts.isPropertyDeclaration(parent))
    return parent.getStart(source);
  if (ts.isArrowFunction(node))
    return node.equalsGreaterThanToken.getStart(source);
  if (!ts.isFunctionDeclaration(node) && !ts.isFunctionExpression(node))
    return node.getStart(source);
  // ESTree puts `export` and `default` on the export statement, not on the function.
  const modifiers = node.modifiers ?? [];
  const kept = modifiers.filter(
    (modifier) =>
      modifier.kind !== ts.SyntaxKind.ExportKeyword &&
      modifier.kind !== ts.SyntaxKind.DefaultKeyword,
  );
  if (kept.length) return kept[0].getStart(source);
  const last = modifiers.at(-1);
  return last
    ? last.end + source.text.slice(last.end).search(/\S/)
    : node.getStart(source);
};

const nameOf = (node: ts.FunctionLikeDeclaration) => {
  if (ts.isConstructorDeclaration(node)) return "constructor";
  if (node.name && !ts.isComputedPropertyName(node.name)) return node.name.text;
  const parent = node.parent;
  const named =
    ts.isVariableDeclaration(parent) ||
    ts.isPropertyAssignment(parent) ||
    ts.isPropertyDeclaration(parent);
  if (named && !ts.isComputedPropertyName(parent.name))
    return ts.isIdentifier(parent.name) ? parent.name.text : undefined;
  return undefined;
};

type Head = {
  name?: string;
  line: number;
  column: number;
  start: number;
  end: number;
};

// Each function of `text` that has a body, by the line and column of its head.
const functionHeads = (path: string, text: string) => {
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
  const heads = new Map<string, Head>();
  const lineOf = (position: number) =>
    source.getLineAndCharacterOfPosition(position);
  const visit = (node: ts.Node) => {
    if (ts.isFunctionLike(node) && "body" in node && node.body) {
      const head = lineOf(headOf(node, source));
      heads.set(`${head.line + 1}:${head.character + 1}`, {
        name: nameOf(node),
        line: head.line + 1,
        column: head.character + 1,
        start: lineOf(node.getStart(source)).line + 1,
        end: lineOf(node.getEnd()).line + 1,
      });
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return heads;
};

// Name each function `<path>:<name>`, or `<path>:<line>` when it has no name of its own in the
// file, or `<path>:<line>:<column>` when another such function starts on its line.
const withWhere = (path: string, functions: Omit<Fn, "where">[]): Fn[] => {
  const names = new Map<string, number>();
  for (const { name } of functions)
    if (name) names.set(name, (names.get(name) ?? 0) + 1);
  const named = (fn: Omit<Fn, "where">) =>
    fn.name !== undefined && names.get(fn.name) === 1;
  const lines = new Map<number, number>();
  for (const fn of functions.filter((fn) => !named(fn)))
    lines.set(fn.line, (lines.get(fn.line) ?? 0) + 1);
  return functions.map((fn) => {
    if (named(fn)) return { ...fn, where: `${path}:${fn.name}` };
    const column = lines.get(fn.line) === 1 ? "" : `:${fn.column}`;
    return { ...fn, where: `${path}:${fn.line}${column}` };
  });
};

export const functionsOf = (
  path: string,
  text: string,
  messages: EslintMessage[],
) => {
  const heads = functionHeads(path, text);
  const found: Omit<Fn, "where">[] = [];
  for (const message of messages) {
    const complexity = message.message.match(/complexity of (\d+)/)?.[1];
    const head = heads.get(`${message.line}:${message.column}`);
    if (
      message.ruleId === "complexity" &&
      FUNCTION_NODES.has(message.nodeType ?? "") &&
      complexity &&
      head
    )
      found.push({ ...head, complexity: Number(complexity) });
  }
  return withWhere(path, found);
};
