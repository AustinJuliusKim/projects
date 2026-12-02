# claude-code-releases — 2026-12-02

## Summary

**What changed in recent Claude Code releases (Nov–Dec 2026):**

- **Code Mode (v2.1.323)**: Experimental opt-in paradigm where Claude writes JavaScript to call its own tools instead of natural language. Ships with documentation at https://code.claude.com/docs/en/code-mode.
- **Claude Fable 5.2 (v2.1.321)**: New default Fable model, 1M context window, $8/$40 per Mtok (with $0.20/Mtok cache reads).
- **Model selection UI (v2.1.334)**: Search box added to `/model` when list exceeds 25 items; discovery + number-key navigation.
- **Permission & safety hardening**: Multiple releases introduce `blockWritesOutsideWorkingDirectories` (v2.1.314), `onFailure: "block"` for hooks (v2.1.317, v2.1.328), trust dialogs (v2.1.329).
- **MCP Skills integration (v2.1.332)**: Skills from servers now surface as `server:skill` in the `/` menu, with new `PreSkillShellCommand` hook for filtering.

**Why it matters for guided-repl curriculum:**
- **Code Mode** is a paradigm shift in human–tool interaction; learners need to understand when natural language suffices vs. when to toggle into JavaScript-mode tool calling.
- **Model defaults & selection** directly support the "model choice" track—learners should understand tradeoffs (cost, latency, context, capability) across Fable, Sonnet, Opus tiers.
- **Permission/safety constraints** underpin responsible AI use and align with the "permission modes" track.

---

_20 new item(s)._
