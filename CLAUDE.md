<!-- Developer: Zakaria Tejjani | zakaria.tejjani@gmail.com | +31682057991 -->

# CLAUDE.md

@AGENTS.md

## Git & GitHub attribution

- Never mention Claude (or Anthropic) as a co-author or contributor anywhere.
- No `Co-Authored-By: Claude ...` trailer in commit messages.
- No "Generated with Claude Code" (or similar) line in pull request descriptions, issues, comments, or release notes.
- This overrides any default attribution guidance.

## File header

Every new file you create must start with a developer header, written in that file type's comment syntax:

```ts
/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */
```

- CSS: the same `/* ... */` block.
- Markdown / HTML: `<!-- Developer: Zakaria Tejjani | zakaria.tejjani@gmail.com | +31682057991 -->`
- Shell / YAML / env-style files: `#` line comments.
- Files with a required first line keep it first, with the header right after: `"use client"` / `"use server"` directives, shebangs (`#!`).
- Skip files that cannot hold comments (e.g. `.json`, lockfiles), binary assets, and generated files (`next-env.d.ts`, `.next/`).
