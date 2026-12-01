@AGENTS.md

## Claude Code

- `.claude/skills` is a symlink to `.agents/skills`; edit skills in `.agents/skills/` so Codex and Claude share one copy.
- Invoke a project skill with `/<skill-name>` or let Claude load it from its description. `agents/openai.yaml` files are Codex metadata; Claude ignores them.
