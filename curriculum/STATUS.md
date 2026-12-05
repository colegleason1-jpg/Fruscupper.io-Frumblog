# THETA-0 foundational curriculum

The frozen research baseline lives in [v1.1/corpus.json](v1.1/corpus.json). It contains 113 lessons, 36 multi-stage inquiries, 18 three-stage study branches in nine disciplines and 84 cited sources. All 149 records form one component with 365 distinct explained connections. Lessons alone form one component with 220 pairs among 113 concepts, including 147 cross-discipline pairs.

Every inquiry records its situation, reasoning, changed evidence, revised judgment, limits, source IDs and a connected set of case-specific bridges. Each of the 36 inquiries has more distinct relationships in its own worked case than total nodes in that case. [Per-inquiry results and counting convention](v1.1/coverage.json) · [Subfield sequences](v1.1/branches.json) · [50 open evaluation questions kept outside the corpus](v1.1/evaluation.jsonl)

The [v1.2 subject expansion candidate](v1.2/README.md) gives all nine disciplines a nested subject catalog, with new worked lessons and explained cross-disciplinary links. Its three-layer navigation distinguishes subfields, subjects and individual lesson topics within each discipline. The existing study paths and inquiries stay available in the candidate.

To build v1.2 from these source tables, run `python build.py` followed by `python reader.py`. Outputs include an offline reader, SQLite with full-text search, JSONL, and retrieval-ready documents in `release/`. The [December 5 checkpoint](recovery-2026-12-05/README.md) links the frozen v1.1 sources and the independently reproduced population trial. The 1.0 checkpoint remains in [v1](v1/).
