# Contributing

## Commands

The command table lives in [AGENTS.md](./AGENTS.md#commands), along with the rules for working here. Run `pnpm check` before you push.

## Quality bar

CI and the pre-commit hook fail on any type error, lint warning, formatting difference, failing test, dead code, duplication, or a fallow health score below 100. There are no baselines, so nothing is grandfathered in: fix the finding rather than suppressing it.

## Who contributes

Zapier writes and maintains every zap here, and the repo doesn't accept zaps or pull requests from outside contributors.

Before each push, review the change for secrets, tokens, customers' data and other personal data, and for code copied from elsewhere under a license that conflicts with MIT. Agents write most of the zaps, so this review is the check that what ships is ours to share.

## Structure

This is a pnpm workspace. Packages live in `packages/*`, and each one defines `types` and `test` scripts so the root commands can run them. A new package must also be added to the `references` list in the root `tsconfig.json`.

## Adding a zap

A zap is a self-contained folder of plain files that an agent builds with Zapier MCP by following its `SKILL.md`. The zaps in `zaps/` are examples to start from; the rules for each file are under Workflows and Documentation in [AGENTS.md](./AGENTS.md).

1. Add a folder under `zaps/` named after the zap in kebab-case. The folder name is also the `defineDurable` name, which is the workflow's name on Zapier and stays the same once the workflow is deployed.
2. Add `workflow.ts`, plus `config.ts` for its settings, one `connections/<alias>.ts` per account and `triggers/<event>.ts` for what starts it, and `lib/` for any pure helpers it imports. `workflow.ts` imports its settings from `./config.ts` and names each account by its alias. Each value a person sets is a `"REPLACE_…"` value with a comment saying how to get it.
3. Add `SKILL.md` (frontmatter `name` matching the folder, `license: MIT`, plus `metadata.summary` and `metadata.apps`, and optionally up to five comma-separated `metadata.keywords` that zapier.sh's search finds the zap by) and a `README.md`.
4. Name apps by slug (`google-sheets`, `slack`), never by implementation key, and name every connection alias in `SKILL.md`.
5. Run `pnpm check`. `scripts/catalog.test.ts` checks the zap folder.
6. If the zap has side effects, test it with the steps in [docs/WALKTHROUGH.md](./docs/WALKTHROUGH.md), against a test target and never production data.

## Adding a demo

A zap's README can show a short demo GIF. Keep it out of git: every clone downloads every file ever committed, so a GIF stays in the repo's size even after it's deleted.

1. Record it with sample data only, such as a made-up workspace, people and messages. The demo is public, so it gets the same review as the rest of the change.
2. Host it in a secret gist. The gist web page won't take binary files, so create the gist with a one-line text file, clone it, add the GIF, then commit and push.
3. Copy the GIF's raw URL with the gist's commit hash in it: `https://gist.githubusercontent.com/<user>/<gist-id>/raw/<commit>/<zap>.gif`. The hash pins the file, so a later push to the gist can't change what the README shows.
4. Add it to the zap's `README.md` on its own line after **Apps:**, with alt text that says what the demo shows.
5. Open the README on GitHub and check that the GIF plays.

A secret gist is unlisted, not private: anyone with the link can open it.
