#!/usr/bin/env python3
"""Generate site/abios-data.js from the reference encoders and the bench receipt.

Everything the interactive figures show comes from here: real wire lines, real
o200k_base token boundaries, and running totals counted the way
scripts/protean-abios/bench.py counts them. The script stops if a transcript
does not decode back to the original messages, or if any total disagrees with
bench/results/abios-bench.json.

Needs requirements-bench.txt (tiktoken). Run from anywhere:

    python3 site/build_data.py
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

SITE = Path(__file__).resolve().parent
ROOT = SITE.parent
sys.path.insert(0, str(ROOT / "scripts" / "protean-abios"))

import tiktoken  # noqa: E402

from canonical import canonical_payload  # noqa: E402
from decode_rules import REFS_DECODE_RULES  # noqa: E402
from decoder_context import (  # noqa: E402
    infer_hex_candidates,
    parse_decoder_context,
    plan_refs_wire,
    setup_sizes,
)
from encoders import (  # noqa: E402
    _QUOTED,
    _scan_bracket_token,
    _scan_wire_list_token,
    all_encoders,
    decode_transcript,
    encode_transcript,
    fresh_session,
)
from english import render_english_lossless  # noqa: E402
from lexicon import load_lexicon  # noqa: E402
from post import render_post_handshake  # noqa: E402
from schema import POSITIONAL_ORDER  # noqa: E402
from schemas.synbios.fixtures import (  # noqa: E402
    lifecycle_11,
    lifecycle_40,
    lifecycle_40_random,
    lifecycle_200,
    lifecycle_200_random,
    lifecycle_session_ids,
)

OUT = SITE / "abios-data.js"
RECEIPT = ROOT / "bench" / "results" / "abios-bench.json"
ENC = tiktoken.get_encoding("o200k_base")
LEX = load_lexicon()
ENCODERS = all_encoders(LEX)

# Token classes: k field names and punctuation, i ids and hashes,
# t written text, v commands and short values.
HEX = set("0123456789abcdef")


def count(text: str) -> int:
    return len(ENC.encode(text))


def value_class(value) -> str:
    if isinstance(value, str):
        if len(value) >= 32 and set(value) <= HEX:
            return "i"
        if " " in value or value.startswith("http"):
            return "t"
    return "v"


def paint_value(value, raw: str) -> str:
    """One class letter per character of a serialized value."""
    if isinstance(value, list):
        joined = "t" if any(" " in str(x) for x in value) else "v"
        return "".join("k" if ch in '[]";,' else joined for ch in raw)
    cls = value_class(value)
    return "".join("k" if ch == '"' else cls for ch in raw)


def json_spans(action: str, payload: dict):
    """(text, class per char, field per char) for the compact JSON line."""
    text, cls, fields = "{", "k", [""]
    for i, (key, value) in enumerate(sorted({"action": action, **payload}.items())):
        lead = ("," if i else "") + json.dumps(key) + ":"
        raw = json.dumps(value, sort_keys=True, separators=(",", ":"))
        text += lead + raw
        cls += "k" * len(lead) + paint_value(value, raw)
        fields += [key] * (len(lead) + len(raw))
    return text + "}", cls + "k", fields + [""]


def wire_spans(action: str, payload: dict, line: str):
    """The same three things for a positional or refs line."""
    full = canonical_payload(action, payload)
    head, _, _ = line.partition(" ")
    cls, fields, pos = "v" * len(head), ["action"] * len(head), len(head)
    for key in POSITIONAL_ORDER[action]:
        pos += 1  # the separating space belongs to the token after it
        if line[pos] == '"':
            end = _QUOTED.match(line, pos).end()
        elif line[pos] == "[":
            end = _scan_wire_list_token(line, pos)
        elif line[pos] == "{":
            end = _scan_bracket_token(line, pos, "{", "}")
        else:
            end = line.find(" ", pos)
            end = len(line) if end < 0 else end
        raw = line[pos:end]
        cls += " " + paint_value(full[key], raw)
        fields += [key] * (1 + len(raw))
        pos = end
    if pos != len(line):
        raise SystemExit(f"could not map every token of {line!r}")
    return line, cls, fields


def tokens(spans) -> dict:
    """Token lengths, a class letter per token, and a field index per token."""
    text, cls, fields = spans
    lengths, classes, where, keys, pos = [], "", [], [], 0
    for tok in ENC.encode(text):
        size = len(ENC.decode([tok]))
        chunk = [c for c in cls[pos:pos + size] if c != " "] or ["k"]
        solid = [c for c in chunk if c != "k"]
        classes += solid[0] if len(solid) * 2 >= len(chunk) else "k"
        names = [f for f in fields[pos:pos + size] if f]
        name = max(names, key=names.count) if names else ""
        if name and name not in keys:
            keys.append(name)
        where.append(keys.index(name) if name else -1)
        lengths.append(size)
        pos += size
    if pos != len(text):
        raise SystemExit(f"token boundaries do not cover {text!r}")
    return {"t": text, "n": lengths, "c": classes, "f": where, "k": keys}


def compact_json(action: str, payload: dict) -> str:
    return json.dumps({"action": action, **payload}, sort_keys=True, separators=(",", ":"))


def running(lines: list[str], setup: int = 0) -> list[int]:
    return [setup + count("\n".join(lines[: i + 1])) for i in range(len(lines))]


def refs_session(messages, ids):
    lines = encode_transcript(ENCODERS["refs"], messages, session_ids=ids)
    sizes = setup_sizes(messages, lines, LEX, session_ids=ids)
    setup = parse_decoder_context(sizes["minimal_text"])
    decoded = decode_transcript(ENCODERS["refs"], lines, setup)
    if decoded != [(a, canonical_payload(a, p)) for a, p in messages]:
        raise SystemExit("refs lines did not decode back to the original messages")
    return lines, sizes


def ladder(messages, ids, index: int) -> list[dict]:
    """The same message as each technique is switched on, with 40-message totals."""
    hexes = infer_hex_candidates(messages)
    fused = plan_refs_wire(messages, ids, hexes, LEX).fused_refs_cmd
    action, payload = messages[index]
    json_lines = [compact_json(a, p) for a, p in messages]
    steps = [{"id": "json", "total": count("\n".join(json_lines)),
              "line": tokens(json_spans(action, payload))}]
    for name, encoder, step_ids, step_hex in (
        ("positions", "positional", {}, {}),
        ("ids", "positional", ids, {}),
        ("hashes", "positional", ids, hexes),
        ("refs", "refs", ids, hexes),
    ):
        session = fresh_session(step_ids, step_hex, fused_refs_cmd=fused)
        lines = encode_transcript(ENCODERS[encoder], messages, session)
        steps.append({"id": name, "total": count("\n".join(lines)),
                      "line": tokens(wire_spans(action, payload, lines[index]))})
    return steps


def main() -> None:
    receipt = json.loads(RECEIPT.read_text(encoding="utf-8"))
    bench = {}
    for block in receipt["results"]:
        bench[block["transcript"]] = [
            {"label": r["label"], "setup": r["setup_min"]["o200k_base"],
             "messages": r["messages"]["o200k_base"], "total": r["total_primary"]["o200k_base"]}
            for r in block["rows"]
        ]

    ids, rand = lifecycle_session_ids(), lifecycle_session_ids(1)
    curves = {}
    for name, messages, sid in (
        ("lifecycle_40", lifecycle_40(), ids),
        ("lifecycle_200", lifecycle_200(), ids),
        ("lifecycle_40_random", lifecycle_40_random(), rand),
        ("lifecycle_200_random", lifecycle_200_random(), rand),
    ):
        lines, sizes = refs_session(messages, sid)
        curves[name] = {
            "setup": sizes["post_minimal"],
            "json": running([compact_json(a, p) for a, p in messages]),
            "english": running([render_english_lossless(a, p) for a, p in messages]),
            "abios": running(lines, sizes["post_minimal"]),
        }
        totals = {r["label"]: r["total"] for r in bench[name]}
        for key, label in (("json", "compact JSON"), ("english", "English (lossless)"),
                           ("abios", "ABIOS refs")):
            if curves[name][key][-1] != totals[label]:
                raise SystemExit(f"{name} {label}: {curves[name][key][-1]} != receipt {totals[label]}")

    messages = lifecycle_40()
    lines, sizes = refs_session(messages, ids)
    session = [{"a": a, "json": tokens(json_spans(a, p)), "wire": tokens(wire_spans(a, p, line))}
               for (a, p), line in zip(messages, lines)]

    first = lifecycle_11()
    families = {name: encode_transcript(enc, first, session_ids=ids) for name, enc in ENCODERS.items()}
    data = {
        "session": session,
        "ladder": ladder(messages, ids, 12),
        "families": [
            {"a": a, "json": count(compact_json(a, p)),
             "lines": {n: [rows[i], count(rows[i])] for n, rows in families.items()}}
            for i, (a, p) in enumerate(first)
        ],
        "post": render_post_handshake(sizes["minimal_text"]),
        "rules": count(REFS_DECODE_RULES),
        "curves": curves,
        "bench": bench,
    }
    if data["rules"] != receipt["meta"]["refs_decode_rules_tokens"]:
        raise SystemExit("decode rules token count disagrees with the receipt")
    body = json.dumps(data, separators=(",", ":"), ensure_ascii=True)
    OUT.write_text("/* Generated by site/build_data.py. Do not edit. */\n"
                   f"window.ABIOS_DATA={body};\n", encoding="utf-8")
    print(f"Wrote {OUT.name} ({OUT.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
