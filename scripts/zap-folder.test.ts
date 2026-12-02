import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  absolutePaths,
  listZaps,
  readZapFolder,
  renderValues,
  unsetSettings,
} from "./zap-folder.ts";

describe("renderValues", () => {
  const files = {
    "config.ts": 'export const CHANNEL = "REPLACE_CHANNEL"; // The channel.\n',
    "workflow.ts": 'const EMAILS = ["REPLACE_EMAIL"];\n',
  };

  it("replaces a placeholder with the value as a string literal", () => {
    expect(renderValues(files, { CHANNEL: "C123" })["config.ts"]).toBe(
      'export const CHANNEL = "C123"; // The channel.\n',
    );
  });

  it("escapes quotes in a value so the source stays valid", () => {
    expect(
      renderValues(files, { CHANNEL: 'subject:"[test]"' })["config.ts"],
    ).toContain('"subject:\\"[test]\\""');
  });

  it("expands a list of values into array entries", () => {
    expect(
      renderValues(files, { EMAIL: ["a@example.com", "b@example.com"] })[
        "workflow.ts"
      ],
    ).toBe('const EMAILS = ["a@example.com", "b@example.com"];\n');
  });

  it("leaves a placeholder alone when no value is given", () => {
    expect(renderValues(files, {})).toEqual(files);
  });
});

describe("unsetSettings", () => {
  it("returns only the settings that have no value", () => {
    const settings = [
      { name: "A", hint: "", files: [] },
      { name: "B", hint: "", files: [] },
    ];
    expect(unsetSettings(settings, { A: "x" })).toEqual([settings[1]]);
  });
});

describe("absolutePaths", () => {
  it("prefixes each file name with a slash", () => {
    expect(absolutePaths({ "workflow.ts": "a", "lib/x.ts": "b" })).toEqual({
      "/workflow.ts": "a",
      "/lib/x.ts": "b",
    });
  });
});

describe("zap folders on disk", () => {
  let root = "";

  const write = (path: string, text: string) => {
    mkdirSync(join(root, path, ".."), { recursive: true });
    writeFileSync(join(root, path), text);
  };

  const settingsOf = (files: Record<string, string>) => {
    write("zap/workflow.ts", "export default 1;\n");
    for (const [path, text] of Object.entries(files))
      write(`zap/${path}`, text);
    return readZapFolder(join(root, "zap")).settings;
  };

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "zap-folder-"));
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it("reads the name and the same-line comment of a config value", () => {
    expect(
      settingsOf({
        "config.ts":
          'export const SLACK_CHANNEL = "REPLACE_SLACK_CHANNEL"; // Ask the user which channel gets the posts.\n',
      }),
    ).toEqual([
      {
        name: "SLACK_CHANNEL",
        hint: "Ask the user which channel gets the posts.",
        files: ["config.ts"],
      },
    ]);
  });

  it("joins the comment lines above a value when it has no same-line comment", () => {
    const settings = settingsOf({
      "triggers/search.ts":
        'export default {\n  params: {\n    // Ask the user which emails to forward,\n    // then write them as a Gmail search.\n    query: "REPLACE_GMAIL_SEARCH",\n  },\n};\n',
    });
    expect(settings[0]?.hint).toBe(
      "Ask the user which emails to forward, then write them as a Gmail search.",
    );
  });

  it("gives every value in an array the comment above the array", () => {
    const settings = settingsOf({
      "triggers/fired.ts":
        'export default {\n  params: {\n    // Look these up for the fields.\n    fields: [\n      "REPLACE_NAME_CHOICE",\n      "REPLACE_EMAIL_CHOICE",\n    ],\n  },\n};\n',
    });
    expect(settings.map(({ hint }) => hint)).toEqual([
      "Look these up for the fields.",
      "Look these up for the fields.",
    ]);
  });

  it("gives a value in a map the comment above the map constant", () => {
    const settings = settingsOf({
      "workflow.ts":
        '// Rotation names mapped to emails.\n// One line per rotation.\nconst ROSTER: Record<string, string> = {\n  "REPLACE_ROTATION": "REPLACE_EMAIL",\n};\n',
    });
    expect(settings.map(({ hint }) => hint)).toEqual([
      "Rotation names mapped to emails. One line per rotation.",
      "Rotation names mapped to emails. One line per rotation.",
    ]);
  });

  it("reads the comment above a map constant whose declaration wraps", () => {
    const settings = settingsOf({
      "workflow.ts":
        '// One entry per branch.\nconst LEADERS: Record<string, number> =\n  {\n    ["REPLACE_BRANCH"]: {\n      limit: 5,\n    },\n  };\n',
    });
    expect(settings[0]?.hint).toBe("One entry per branch.");
  });

  it("reads the comment just inside an object entry when nothing else explains it", () => {
    const settings = settingsOf({
      "workflow.ts":
        'const GROUPS = {\n  ["REPLACE_DIVISION"]: {\n    // Ask which division gets groups.\n    local: 1,\n  },\n};\n',
    });
    expect(settings[0]?.hint).toBe("Ask which division gets groups.");
  });

  it("reads a value that sits on its own line after the name", () => {
    expect(
      settingsOf({
        "config.ts":
          'export const LONG_NAME =\n  "REPLACE_LONG_NAME"; // Look up the field.\n',
      }),
    ).toMatchObject([{ name: "LONG_NAME", hint: "Look up the field." }]);
  });

  it("finds a value inside an array", () => {
    expect(
      settingsOf({
        "workflow.ts":
          'const MANAGER_EMAILS = ["REPLACE_MANAGER_EMAIL"]; // One entry per manager.\n',
      }),
    ).toMatchObject([{ name: "MANAGER_EMAIL", files: ["workflow.ts"] }]);
  });

  it("lists a name used in two files once, with both files", () => {
    expect(
      settingsOf({
        "config.ts": 'export const BOARD = "REPLACE_BOARD"; // The board.\n',
        "triggers/new.ts": '    board_id: "REPLACE_BOARD",\n',
      }),
    ).toEqual([
      {
        name: "BOARD",
        hint: "The board.",
        files: ["config.ts", "triggers/new.ts"],
      },
    ]);
  });

  it("ignores a token that only appears in a comment", () => {
    expect(
      settingsOf({
        "config.ts": '// Each "REPLACE_EXAMPLE" value is set per person.\n',
      }),
    ).toEqual([]);
  });

  it("reports a placeholder used as a map key", () => {
    write("zap/workflow.ts", "export default 1;\n");
    write(
      "zap/config.ts",
      'const ROSTER = {\n  REPLACE_ROTATION: "REPLACE_EMAIL",\n};\n',
    );
    expect(readZapFolder(join(root, "zap")).stray).toEqual([
      "config.ts:2 REPLACE_ROTATION",
    ]);
  });

  it("reports a placeholder inside a longer string", () => {
    write("zap/workflow.ts", "export default 1;\n");
    write(
      "zap/config.ts",
      'export const M = "<!subteam^REPLACE_GROUP_ID> ";\n',
    );
    expect(readZapFolder(join(root, "zap")).stray).toEqual([
      "config.ts:1 REPLACE_GROUP_ID",
    ]);
  });

  it("does not report quoted placeholders or placeholders in comments", () => {
    write("zap/workflow.ts", "export default 1;\n");
    write(
      "zap/config.ts",
      '// REPLACE_NOTE is explained here\nexport const A = "REPLACE_A"; // Set REPLACE_A first.\n',
    );
    expect(readZapFolder(join(root, "zap")).stray).toEqual([]);
  });

  it("returns no settings for a folder with no placeholders", () => {
    expect(settingsOf({ "config.ts": "export const LIMIT = 3;\n" })).toEqual(
      [],
    );
  });

  it("reads the code files in order and leaves triggers and docs out of them", () => {
    write("my-zap/workflow.ts", "export default 1;\n");
    write("my-zap/config.ts", "export const A = 1;\n");
    write("my-zap/lib/helper.ts", "export const h = 1;\n");
    write("my-zap/triggers/hook.ts", "export default {};\n");
    write("my-zap/SKILL.md", "not code\n");
    expect(Object.keys(readZapFolder(join(root, "my-zap")).files)).toEqual([
      "config.ts",
      "workflow.ts",
      "lib/helper.ts",
    ]);
  });

  it("rejects a folder with no workflow.ts", () => {
    write("not-a-zap/config.ts", "");
    expect(() => readZapFolder(join(root, "not-a-zap"))).toThrow(
      "not-a-zap has no workflow.ts",
    );
  });

  it("lists zap folders in order with their apps and skips other folders", () => {
    write("b-zap/workflow.ts", "");
    write("b-zap/SKILL.md", '---\nmetadata:\n  apps: "Slack"\n---\n');
    write("a-zap/workflow.ts", "");
    write("a-zap/SKILL.md", '---\nmetadata:\n  apps: "Gmail, Slack"\n---\n');
    write("notes/readme.md", "");
    expect(listZaps(root)).toEqual([
      { name: "a-zap", apps: ["Gmail", "Slack"] },
      { name: "b-zap", apps: ["Slack"] },
    ]);
  });

  it("lists no apps for a zap whose frontmatter has none", () => {
    write("c-zap/workflow.ts", "");
    write("c-zap/SKILL.md", "---\nname: c-zap\n---\n");
    expect(listZaps(root)).toEqual([{ name: "c-zap", apps: [] }]);
  });
});
