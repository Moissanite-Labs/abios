#!/usr/bin/env python3
"""Build site/*.html from site/*.template.html.

A template may contain:

  {{header}} {{footer}}   shared page chrome (header.partial, footer.partial)
  {{md:docs/FILE.md}}     that repository file rendered as HTML, without its h1
  {{toc:docs/FILE.md}}    links to that file's second-level headings

Local css, js and image links get ?v=<content hash>, so the output depends only
on the files in the repository. tests/test_site_build.py checks that the
committed pages match a fresh build. Standard library only.
"""
from __future__ import annotations

import hashlib
import html
import posixpath
import re
from pathlib import Path

SITE = Path(__file__).resolve().parent
ROOT = SITE.parent
BLOB = "https://github.com/Moissanite-Labs/abios/blob/main/"

_ASSET = re.compile(r'(href|src)="([^":?#]+\.(?:css|js|png|svg))"')
_SLOT = re.compile(r"\{\{(header|footer|md|toc)(?::([^}]+))?\}\}")
_ITEM = re.compile(r"^(?:[-*]|\d+\.) +")
_RULE_ROW = re.compile(r"^\|[\s:|-]+\|$")


def slug(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", re.sub(r"[`*]", "", text).lower()).strip("-")


def inline(text: str, base: str) -> str:
    """Code spans, links, bold and italics. Everything else is escaped."""
    kept: list[str] = []

    def keep(markup: str) -> str:
        kept.append(markup)
        return f"\0{len(kept) - 1}\0"

    def link(match: re.Match[str]) -> str:
        label, url = match.groups()
        if not re.match(r"https?://|#", url):
            url = BLOB + posixpath.normpath(posixpath.join(posixpath.dirname(base), url))
        return keep(f'<a href="{html.escape(url)}">') + label + keep("</a>")

    text = re.sub(r"`([^`]+)`", lambda m: keep(f"<code>{html.escape(m[1], False)}</code>"), text)
    text = re.sub(r"\[([^\]]+)\]\(([^)\s]+)\)", link, text)
    text = html.escape(html.unescape(text), False)
    text = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", text)
    text = re.sub(r"(?<![\w*])\*([^*\s][^*]*)\*(?![\w*])", r"<em>\1</em>", text)
    while "\0" in text:
        text = re.sub(r"\0(\d+)\0", lambda m: kept[int(m[1])], text)
    return text


def cells(row: str) -> list[str]:
    """Split a table row on pipes that are not inside a code span."""
    out, buf, code = [], "", False
    for ch in row.strip().strip("|"):
        if ch == "`":
            code = not code
        if ch == "|" and not code:
            out.append(buf.strip())
            buf = ""
        else:
            buf += ch
    return out + [buf.strip()]


def table(rows: list[str], base: str) -> str:
    head, body = cells(rows[0]), [cells(r) for r in rows[2:]]
    out = ["<div class=\"scroll\" tabindex=\"0\"><table><thead><tr>"]
    out += [f"<th scope=\"col\">{inline(c, base)}</th>" for c in head]
    out.append("</tr></thead><tbody>")
    for row in body:
        out.append("<tr>" + "".join(f"<td>{inline(c, base)}</td>" for c in row) + "</tr>")
    return "".join(out) + "</tbody></table></div>"


def render_markdown(text: str, base: str) -> str:
    """The Markdown subset used by the files this site publishes."""
    lines, out, i = text.split("\n"), [], 0
    while i < len(lines):
        line = lines[i]
        if line.startswith("```"):
            end = lines.index("```", i + 1)
            code = html.escape("\n".join(lines[i + 1:end]), False)
            out.append(f'<pre tabindex="0"><code>{code}</code></pre>')
            i = end + 1
        elif line.startswith("#"):
            marks, _, title = line.partition(" ")
            if len(marks) > 1:
                level = len(marks)
                out.append(f'<h{level} id="{slug(title)}">{inline(title, base)}</h{level}>')
            i += 1
        elif line.startswith("|") and i + 1 < len(lines) and _RULE_ROW.match(lines[i + 1]):
            end = i
            while end < len(lines) and lines[end].startswith("|"):
                end += 1
            out.append(table(lines[i:end], base))
            i = end
        elif line.strip() == "---":
            out.append("<hr>")
            i += 1
        elif _ITEM.match(line):
            tag, items = ("ol" if line[0].isdigit() else "ul"), []
            while i < len(lines) and lines[i].strip():
                if _ITEM.match(lines[i]):
                    items.append(_ITEM.sub("", lines[i]))
                else:
                    items[-1] += " " + lines[i].strip()
                i += 1
            out.append(f"<{tag}>" + "".join(f"<li>{inline(x, base)}</li>" for x in items) + f"</{tag}>")
        elif line.strip():
            quote = line.startswith(">")
            para = []
            while i < len(lines) and lines[i].strip() and not re.match(r"```|#|\|", lines[i]) \
                    and not (para and _ITEM.match(lines[i])):
                para.append(re.sub(r"^> ?", "", lines[i]).strip())
                i += 1
            body = f"<p>{inline(' '.join(para), base)}</p>"
            out.append(f"<blockquote>{body}</blockquote>" if quote else body)
        else:
            i += 1
    return "\n".join(out)


def render_toc(text: str) -> str:
    titles = re.findall(r"^## (.+)$", re.sub(r"```.*?```", "", text, flags=re.S), flags=re.M)
    return "".join(f'<a href="#{slug(t)}">{inline(t, "")}</a>' for t in titles)


def stamp(page: str) -> str:
    def repl(match: re.Match[str]) -> str:
        attr, name = match.groups()
        digest = hashlib.sha256((SITE / name).read_bytes()).hexdigest()[:8]
        return f'{attr}="{name}?v={digest}"'

    return _ASSET.sub(repl, page)


def build_page(template: Path) -> str:
    def fill(match: re.Match[str]) -> str:
        kind, arg = match.groups()
        if kind in ("header", "footer"):
            return (SITE / f"{kind}.partial").read_text(encoding="utf-8").strip()
        source = (ROOT / arg).read_text(encoding="utf-8")
        return render_markdown(source, arg) if kind == "md" else render_toc(source)

    page = _SLOT.sub(fill, template.read_text(encoding="utf-8"))
    here = output_name(template)
    if here == "404.html":  # served for any missing path, so relative links would break
        return re.sub(r'(href|src)="(?!https?:|/|#)', r'\1="/abios/', stamp(page))
    page = page.replace(f'<a href="{here}">', f'<a href="{here}" aria-current="page">')
    return stamp(page)


def output_name(template: Path) -> str:
    return template.name.replace(".template.html", ".html")


def templates() -> list[Path]:
    return sorted(SITE.glob("*.template.html"))


def main() -> None:
    for template in templates():
        (SITE / output_name(template)).write_text(build_page(template), encoding="utf-8")
        print(f"Wrote {output_name(template)}")


if __name__ == "__main__":
    main()
