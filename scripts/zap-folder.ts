import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";

type Setting = { name: string; hint: string; files: string[] };
export type SettingValues = Record<string, string | string[]>;
type ZapFolder = {
  name: string;
  files: Record<string, string>;
  settings: Setting[];
  stray: string[];
};

const TOKEN = /"REPLACE_([A-Z0-9_]+)"/g;
const QUOTED_TOKEN = /"REPLACE_[A-Z0-9_]+"/g;
const BARE_TOKEN = /REPLACE_[A-Z0-9_]+/g;
const TRAILING_COMMENT = /\s\/\/\s?(.*)$/;
const COMMENT_LINE = /^\s*\/\/\s?/;
const CONTINUATION = /(?:[[{(=]|^\s*"[^"]*",?)\s*$/;
const OPENER = /[[{]\s*$/;
const SOURCE_FILES = ["config.ts", "workflow.ts"];

const trailingHint = (line: string, end: number): string =>
  TRAILING_COMMENT.exec(line.slice(end))?.[1]?.trim() ?? "";

const leadingHint = (lines: string[], index: number): string => {
  let top = index;
  while (CONTINUATION.test(lines[top - 1] ?? "")) top--;
  const above: string[] = [];
  for (let i = top - 1; COMMENT_LINE.test(lines[i] ?? ""); i--)
    above.unshift((lines[i] ?? "").replace(COMMENT_LINE, ""));
  return above.join(" ");
};

const followingHint = (lines: string[], index: number): string => {
  if (!OPENER.test(lines[index] ?? "")) return "";
  const below: string[] = [];
  for (let i = index + 1; COMMENT_LINE.test(lines[i] ?? ""); i++)
    below.push((lines[i] ?? "").replace(COMMENT_LINE, ""));
  return below.join(" ");
};

const hintFor = (lines: string[], index: number, end: number): string =>
  trailingHint(lines[index] ?? "", end) ||
  leadingHint(lines, index) ||
  followingHint(lines, index);

const settingsInFile = (file: string, text: string): Setting[] => {
  const lines = text.split("\n");
  return lines.flatMap((line, index) =>
    COMMENT_LINE.test(line)
      ? []
      : [...line.matchAll(TOKEN)].map((match) => ({
          name: match[1] ?? "",
          hint: hintFor(lines, index, (match.index ?? 0) + match[0].length),
          files: [file],
        })),
  );
};

const merge = (known: Setting, found: Setting, file: string): Setting => ({
  name: known.name,
  hint: known.hint || found.hint,
  files: [...new Set([...known.files, file])],
});

const findSettings = (files: Record<string, string>): Setting[] => {
  const byName = new Map<string, Setting>();
  for (const [file, text] of Object.entries(files)) {
    for (const found of settingsInFile(file, text)) {
      const known = byName.get(found.name);
      byName.set(found.name, known ? merge(known, found, file) : found);
    }
  }
  return [...byName.values()];
};

const strayInFile = (file: string, text: string): string[] =>
  text
    .split("\n")
    .flatMap((line, index) =>
      COMMENT_LINE.test(line)
        ? []
        : [
            ...line
              .replace(QUOTED_TOKEN, "")
              .replace(TRAILING_COMMENT, "")
              .matchAll(BARE_TOKEN),
          ].map((match) => `${file}:${index + 1} ${match[0]}`),
    );

const strayPlaceholders = (files: Record<string, string>): string[] =>
  Object.entries(files).flatMap(([file, text]) => strayInFile(file, text));

const literal = (value: string | string[]): string =>
  [value]
    .flat()
    .map((item) => JSON.stringify(item))
    .join(", ");

export const renderValues = (
  files: Record<string, string>,
  values: SettingValues,
): Record<string, string> =>
  Object.fromEntries(
    Object.entries(files).map(([file, text]) => [
      file,
      text.replace(TOKEN, (token, name: string) => {
        const value = values[name];
        return value === undefined ? token : literal(value);
      }),
    ]),
  );

export const unsetSettings = (
  settings: Setting[],
  values: SettingValues,
): Setting[] => settings.filter(({ name }) => !(name in values));

export const absolutePaths = (
  files: Record<string, string>,
): Record<string, string> =>
  Object.fromEntries(
    Object.entries(files).map(([file, text]) => [`/${file}`, text]),
  );

const appsFromSkill = (skill: string): string[] =>
  /^\s+apps:\s*"([^"]*)"/m
    .exec(skill)?.[1]
    ?.split(",")
    .map((app) => app.trim()) ?? [];

const tsFilesIn = (root: string, folder: string): string[] =>
  existsSync(join(root, folder))
    ? readdirSync(join(root, folder), { recursive: true, encoding: "utf8" })
        .filter((name) => name.endsWith(".ts"))
        .map((name) => join(folder, name))
    : [];

const readFiles = (root: string, names: string[]): Record<string, string> =>
  Object.fromEntries(
    names.map((name) => [name, readFileSync(join(root, name), "utf8")]),
  );

export const readZapFolder = (root: string): ZapFolder => {
  const name = basename(root);
  if (!existsSync(join(root, "workflow.ts")))
    throw new Error(`${name} has no workflow.ts`);
  const present = [...SOURCE_FILES, ...tsFilesIn(root, "lib")].filter((file) =>
    existsSync(join(root, file)),
  );
  const files = readFiles(root, present);
  const all = { ...files, ...readFiles(root, tsFilesIn(root, "triggers")) };
  return {
    name,
    files,
    settings: findSettings(all),
    stray: strayPlaceholders(all),
  };
};

export const listZaps = (zapsDir: string): { name: string; apps: string[] }[] =>
  readdirSync(zapsDir)
    .filter((name) => existsSync(join(zapsDir, name, "workflow.ts")))
    .sort()
    .map((name) => ({
      name,
      apps: appsFromSkill(
        readFileSync(join(zapsDir, name, "SKILL.md"), "utf8"),
      ),
    }));
