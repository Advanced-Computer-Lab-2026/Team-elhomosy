import { Fragment } from 'react';
import { Link } from 'react-router-dom';
import { isAppPath } from './actions';

/**
 * A SAFE minimal markdown subset for the assistant's text, built from React elements only (no dangerouslySetInnerHTML,
 * raw HTML is shown as plain text): **bold**, *italics* / _italics_, `inline code`, bullet lists (- or *), numbered lists
 * (1.), paragraphs (blank line) and line breaks. A link [text](/path) is kept only for app paths starting with "/";
 * any other link is shown as its text.
 */

// a link's target may hold one level of brackets, e.g. (javascript:alert(1)), so nothing is left over after it
const INLINE = /(\*\*[^*\n]+\*\*|`[^`\n]+`|\*[^*\s][^*\n]*\*|_[^_\s][^_\n]*_|\[[^\]\n]+\]\((?:[^()\s]|\([^()\s]*\))+\))/g;

export function inline(text, keyBase = 'i') {
  const out = [];
  let last = 0;
  let n = 0;
  for (const m of text.matchAll(INLINE)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const t = m[0];
    const key = `${keyBase}-${n++}`;
    if (t.startsWith('**')) out.push(<strong key={key}>{t.slice(2, -2)}</strong>);
    else if (t.startsWith('`')) out.push(<code key={key} className="hs-code">{t.slice(1, -1)}</code>);
    else if (t.startsWith('[')) {
      const [, label, to] = /^\[([^\]]+)\]\((.+)\)$/.exec(t) ?? [];
      out.push(isAppPath(to) ? <Link key={key} to={to}>{label}</Link> : <Fragment key={key}>{label ?? t}</Fragment>);
    } else out.push(<em key={key}>{t.slice(1, -1)}</em>);
    last = m.index + t.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

const BULLET = /^\s*[-*•]\s+(.*)$/;
const NUMBER = /^\s*(\d+)[.)]\s+(.*)$/;

/** Text -> blocks: { type: 'p', lines } | { type: 'ul' | 'ol', items }. */
export function blocks(text) {
  const out = [];
  for (const raw of String(text ?? '').replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trimEnd();
    const b = BULLET.exec(line);
    const o = NUMBER.exec(line);
    const prev = out.at(-1);
    if (b) {
      if (prev?.type === 'ul') prev.items.push(b[1]);
      else out.push({ type: 'ul', items: [b[1]] });
    } else if (o) {
      if (prev?.type === 'ol') prev.items.push(o[2]);
      else out.push({ type: 'ol', items: [o[2]], start: Number(o[1]) });
    } else if (!line.trim()) {
      if (prev && !prev.closed) prev.closed = true;
    } else if (prev?.type === 'p' && !prev.closed) prev.lines.push(line);
    else out.push({ type: 'p', lines: [line] });
  }
  return out;
}

export default function Markdown({ text }) {
  return (
    <div className="hs-md">
      {blocks(text).map((b, i) =>
        b.type === 'p' ? (
          <p key={i}>
            {b.lines.map((l, j) => (
              <Fragment key={j}>
                {j > 0 && <br />}
                {inline(l, `${i}-${j}`)}
              </Fragment>
            ))}
          </p>
        ) : b.type === 'ul' ? (
          <ul key={i}>{b.items.map((it, j) => <li key={j}>{inline(it, `${i}-${j}`)}</li>)}</ul>
        ) : (
          <ol key={i} start={b.start}>{b.items.map((it, j) => <li key={j}>{inline(it, `${i}-${j}`)}</li>)}</ol>
        )
      )}
    </div>
  );
}
