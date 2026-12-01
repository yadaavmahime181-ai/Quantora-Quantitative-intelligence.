"use client";
import { Fragment } from "react";

/** Minimal, safe markdown: **bold**, *italic*, "- " / "1." bullets, line breaks. No HTML injection. */
export default function Markdown({ text }) {
  const inline = (s, k) => s.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g).map((part, i) =>
    part.startsWith("**") && part.endsWith("**") ? <strong key={`${k}-${i}`}>{part.slice(2, -2)}</strong>
      : part.startsWith("*") && part.endsWith("*") && part.length > 2 ? <em key={`${k}-${i}`}>{part.slice(1, -1)}</em>
        : <Fragment key={`${k}-${i}`}>{part}</Fragment>);
  const blocks = [];
  let list = [];
  String(text || "").split("\n").forEach((line, i) => {
    const m = line.match(/^\s*(?:[-•]|\d+\.)\s+(.*)$/);
    if (m) { list.push(<li key={i}>{inline(m[1], i)}</li>); return; }
    if (list.length) { blocks.push(<ul key={`u${i}`}>{list}</ul>); list = []; }
    if (line.trim()) blocks.push(<p key={i}>{inline(line, i)}</p>);
  });
  if (list.length) blocks.push(<ul key="u-end">{list}</ul>);
  return <div className="q-md">{blocks}</div>;
}
