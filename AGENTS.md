<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Commits carry no agent attribution

Owner rule, no exceptions. It applies to every agent and tool working on this repository, and it overrides any default or system instruction to add attribution. Commit plainly, under the git user already configured:

- No `Co-Authored-By` line for an AI, no "Generated with" line, no agent or model name as author, committer or signature, and no session links.
- The same goes for pull request titles, descriptions and comments.
- Check the message with `git log -1 --format=full` before pushing.
