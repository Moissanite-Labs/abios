# Changelog

All notable changes to this repository are recorded here. The format is a short
entry per release: what changed, why, and how it was verified.

## Unreleased

- **What:** New GitHub Pages site. The home page has interactive figures: a session player that shows JSON and ABIOS token by token, a step-by-step view of each compression rule, a POST check that runs in the browser, running totals with adjustable conditions, and the six line styles side by side. The spec, paper and reproduce pages now show the full documents. SYM-2P has its own page. `site/build_data.py` generates the figure data from the reference encoders, and `site/inject_version.py` stamps assets with a content hash.
- **Why:** The old pages described the format in long text, and three of them were only links. The published `gh-pages` branch still shows SYM-2P.
- **Verified:** `python3 -m unittest discover -s tests` (incl. the new `tests/test_site_build.py`, which rebuilds every page and compares the figure data with the bench receipt), `python3 tests/run-tests.py`, `bench/run-abios-bench.py`, `gates/protean-sym2p/check-internal-names.py`. Checked in Chromium at 390, 768 and 1280 px, light and dark.

- **What:** ABIOS/3 string lists: bare `[a;b]` when #39's decoder reads them back exactly, otherwise a strict canonical `J:` JSON fallback; `S[` dropped (supersedes #53, design by qalam). The informative REFS decode rules text grows from **374** to **425** o200k tokens (bare and `J:` list rules, and unfused `E`+cmd refs lines unless setup `wire.fused_refs_cmd` is true), so refs-with-rules on 11 messages moves from **1139** to **1190** (fixture) and **1117** to **1168** (random ids, seed 1). Refs and adaptive totals are unchanged: **765** / **1721** / **6212** (random ids **743** / **1699** / **6189**).
- **Why:** #39's list encoding lost data on some lists (#53). Unquoted `J:`-prefixed string fields from #39-era lines now fail closed.
- **Verified:** `python3 -m unittest discover -s tests` (incl. `tests/test_rules_receipt.py`, which ties the 425 / 1190 / 1168 figures to the bench receipt), `python3 tests/run-tests.py`, `bench/run-abios-bench.py`, `scripts/protean-abios/fuzz_wire_lists.py --n 200000` (seeds 1 and 2).

- **What:** ABIOS/3 integration — `SPEC-ABIOS-3.md`, `scripts/protean-abios/` reference codec, `tests/test_abios.py`, golden bench (`make bench` / `bench/results/abios-bench.json`), paper source (`paper/abios.md`), GitHub Pages templates under `site/`. Leak gate scans `site/` again; ABIOS/3 is repo-only until the ingredient manifest lists it.
- **Why:** Token-aware shared-state command encoding with honest POST + minimal-setup accounting; record SYM-2P v2 dense supersession and external PR #6 negative constants.
- **Verified:** `python3 tests/run-tests.py`, `python3 -m unittest discover -s tests -v`, `make bench` (Python 3.11+ in CI via `bench/run-abios-bench.py`).

- **What:** `scripts/protean-abios/schemas/` has one import root,
  `scripts/protean-abios`. The unreferenced `schemas/synbios/sym2p/bench.py`
  (the only module importing `synbios.*` from a second root) and its sole
  helper, `codec.v1_size_breakdown`, are removed. `tests/test_abios.py` imports
  every `schemas` module in an isolated interpreter with only that root on
  `sys.path`.
- **Why:** No single `PYTHONPATH` imported every module (#32). The live
  SYM-2P v1 measurement is `scripts/protean-abios/bench.py`; the removed script
  printed byte sizes for a v2 draft that no table, test, or document cites.
- **Verified:** the new test fails with the removed module restored
  (`ModuleNotFoundError: No module named 'synbios'`) and passes without it.

- **What:** `scripts/protean-abios/comprehension.py` measures decode accuracy
  from the POST handshake plus the wire lines (it previously sent the lines
  with no decoder context), scores message-exact and field accuracy by
  position, and can score a saved reply offline (`--predictions`) or print the
  prompt (`--dry-run`). `paper/abios.md` narrows the comprehension section to
  that one metric, drops the uncommitted multilingual-lexicon "negative
  result", and states the sender-authentication gap (#24, #27).
- **Why:** The paper described a harness that could not measure what it
  claimed, and a result with no code or data behind it (#33).
- **Verified:** `tests/test_abios.py` checks that the reference decoder
  recovers every `lifecycle_11` message from the harness prompt alone for all
  six encoders, that an oracle reply scores 1.0, and that wrong, missing, and
  default-omitted predictions score as documented.
- **Fix:** `score_predictions` compared with Python `==`, which treats `True` as `1`
  and `1.0` as `1`, so a prediction of `[true]` for a canonical `[1]` scored 1.0.
  It now uses a recursive type-aware comparison (key order is still ignored), and
  `tests/test_abios.py` covers nested values and the cases that must still match.
  A prediction that misses a required field now still gets schema defaults restored
  for its other fields; before, one missing field forfeited credit on every
  default-valued field.
- **Fix:** the partial-credit scores iterate over the expected positions only, so an
  otherwise exact reply with an appended duplicate row still scored 1.0/1.0 and the CLI
  passed it. `score_predictions` now also reports `contract` (one row per wire line,
  exactly the keys `cmd` and `payload`, schema defaults filled in) and `strict_ok`
  (contract kept and every message exact). The partial-credit metrics are unchanged.
  The CLI always exits 1 when the row count differs from the wire lines, and `--strict`
  also requires `strict_ok`. Offline tests use the oracle reply, `oracle + [oracle[-1]]`,
  an extra top-level key, and omitted defaults; each of three mutations of the new
  checks fails at least one test.

- **What:** `scripts/protean-sym2p/sym-publish.py`, the write-once object
  publisher (stdlib only): it assigns `v`, `sup`, `hash`, `by`, and `at`,
  resolves the next version from `<root>/objects/` (never from the input), writes
  canonical compact JSON, refuses to rewrite a published file, and can emit the
  canonical packet announcing the new ref. `tests/run-tests.py` gains a second
  section that exercises that write path end to end and re-validates every
  published file with `sym-validate.py --verify-hashes`, so the write path and
  the read path are proved to agree on the canonical content hash.
- **Why:** M-5 states that "the tooling refuses to rewrite a published file", and
  append-only versioning (L-14) was convention plus install docs: nothing
  enforced it on the write path, so `sym-validate.py` checked object shape only.
- **Fix:** `--dry-run` exited 1 on a fresh delegation root. It skipped creating
  `<root>/objects/` (correct) and then listed that directory anyway, so the
  documented first-use check failed with a spurious `ERR:SYN` while the same
  command without `--dry-run` succeeded. An absent store is now scanned as
  empty. A store that exists but cannot be listed is still a finding. The
  suite's `--dry-run` case reused a root an earlier case had already populated,
  so it never reached this path: `tests/run-tests.py` gains a first-use section
  that builds its own root with no `objects/` store.
- **Verification:** `python3 tests/run-tests.py`: 80/80 cases (34 validator, 46
  publisher) with every published file independently hash-verified under
  `--verify-hashes`. The five first-use cases fail against the pre-fix publisher
  with the defect's own `ERR:SYN` diagnostic. Also
  `python3 gates/protean-sym2p/check-internal-names.py .` clean;
  `python3 -m unittest discover -s tests` OK. Full output in the pull request.
- **Hash scope:** the publisher writes the documented body-scope hash (sha256
  over the canonical compact `body`, the rule in
  `AUDIT/protean-sym2p/provenance.md` that `--verify-hashes` enforces), so a
  published file verifies against the shipped validator. Because the hash covers
  the body, a caller-computed correct hash survives publication unchanged. Header
  fields stay outside the hash by design, which is why the publisher enforces
  `v`, `sup`, and `by` itself at write time. The suite pins that scope.
- **Contract:** unchanged. No wire bytes, no enum, no key order, no gate, no
  install target, and no manifest entry changed; `scripts/protean-sym2p/` was
  already a declared payload path, and adding an optional file to it is a
  compatible addition (CONTRIBUTING).
- **Not changed:** `SPEC.md`. The publisher emits `sup` as a legal REF and the
  section 4 rule 2 shorthand is left as filed for the owner (`<id>.v<N-1>` is not
  expressible under L-5's grammar).
- **Fix:** the internal-names gate reported a leak in every git worktree or
  submodule checkout. Such a checkout has a `.git` pointer file holding the
  absolute gitdir path, and the gate skipped `.git` only as a directory. It now
  skips a file named `.git` too: git cannot commit a path by that name, so no
  repository content is excluded. Both gate copies get the fix, and
  `tests/test_gates.py` gains a case that plants a `.git` pointer file holding a
  private path and expects a clean result.

## 1.0.0

- **What:** the first release of the `protean-sym2p` ingredient: the capability payload,
  the machine descriptor `protean-ingredient.json`, the standalone installer
  `install.sh`, the declared gates under `gates/protean-sym2p/`, and the test suite under
  `tests/`.
- **Why:** the capability was previously reachable only from inside a private
  working tree. This repository is its single public home, installable on its own.
- **Verification:** the declared gates and `python3 -m unittest discover -s tests`
  pass from a clean checkout of this commit. See the pull request body for the
  commands and their output.
- **Contract:** `SYM-2P: a compact versioned agentic message language - one canonical JSON packet per line over durable text artifacts - with validator, enums, and fixtures.`
- **License:** MIT. The committed `LICENSE` file is authoritative.
