/** Render plain text safely, turning web addresses into links without interpreting HTML. */
export function LinkedText({ text }: { text: string }) {
  const parts: { text: string; href?: string }[] = [];
  let cursor = 0;
  for (const match of text.matchAll(/\b(?:https?:\/\/|www\.)[^\s<>"']+/gi)) {
    const start = match.index;
    let label = match[0].replace(/[.,;:!?]+$/, "");
    // Keep balanced parentheses in URLs, but leave surrounding punctuation as text.
    while (/[)\]}]$/.test(label)) {
      const close = label.slice(-1);
      const open = close === ")" ? "(" : close === "]" ? "[" : "{";
      if (label.split(close).length <= label.split(open).length) break;
      label = label.slice(0, -1);
    }
    const href = /^www\./i.test(label) ? `https://${label}` : label;
    try {
      const url = new URL(href);
      if (!url.hostname || url.username || url.password) continue;
    } catch {
      continue;
    }
    parts.push({ text: text.slice(cursor, start) }, { text: label, href });
    cursor = start + label.length;
  }
  parts.push({ text: text.slice(cursor) });
  return <>{parts.map((part, index) => part.href ? (
    <a key={index} href={part.href} target="_blank" rel="noopener noreferrer" className="break-words text-primary underline underline-offset-4">{part.text}</a>
  ) : part.text)}</>;
}