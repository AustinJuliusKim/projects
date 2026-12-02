# genai-for-beginners — 2026-12-02

## Summary

Recent commits highlight infrastructure and consistency patterns that affect hands-on learning:

- **Python 3.15 compatibility**: Managing dependencies (NumPy, pandas, matplotlib) across Python versions requires environment markers in `requirements.txt`. Learning when and how to use `python_version>=3.15` constraints is now necessary.
- **Configuration consistency**: Multiple projects had mismatches between environment variable names in code vs. `.env-sample` files, causing silent failures at runtime.
- **Sample code reliability**: TypeScript build errors and missing dependency installation order (NumPy before import) prevented learners from running working examples without debugging infrastructure.
- **Link maintenance**: External resource URLs in curriculum (OpenAI embeddings docs, Paul Graham essay) moved, breaking learning paths mid-assignment.

These reflect recurring pain points for learners setting up hands-on projects: version compatibility, environment setup, and verifying samples actually run before delivering them.

---

## Proposed lessons

_30 new item(s)._
