import type { ReactNode } from 'react';

function renderInline(line: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const re = /(`[^`]+`|\*\*[^*]+\*\*|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\))/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let k = 0;
  while ((m = re.exec(line))) {
    if (m.index > last) parts.push(line.slice(last, m.index));
    const token = m[0];
    if (token.startsWith('`')) {
      parts.push(<code key={k++} className="df-inline-code">{token.slice(1, -1)}</code>);
    } else if (token.startsWith('**')) {
      parts.push(<strong key={k++}>{token.slice(2, -2)}</strong>);
    } else if (m[2] && m[3]) {
      parts.push(<a key={k++} href={m[3]} target="_blank" rel="noreferrer">{m[2]}</a>);
    }
    last = m.index + token.length;
  }
  if (last < line.length) parts.push(line.slice(last));
  return parts;
}

export default function MessageBody({ text, time, children }: { text: string; time?: number; children?: ReactNode }) {
  const blocks = text.trim().split(/\n{2,}/);
  const formatted = time ? new Intl.DateTimeFormat('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(time)) : '';

  return (
    <div className="df-message-body">
      {blocks.map((block, idx) => {
        if (block.startsWith('```')) {
          const code = block.replace(/^```[^\n]*\n?/, '').replace(/\n?```$/, '');
          return <pre key={idx} className="df-code-block"><code>{code}</code></pre>;
        }
        const lines = block.split('\n');
        if (lines.every(l => /^\s*[-*]\s+/.test(l))) {
          return (
            <ul key={idx} className="df-msg-list">
              {lines.map((l, i) => <li key={i}>{renderInline(l.replace(/^\s*[-*]\s+/, ''))}</li>)}
            </ul>
          );
        }
        return (
          <p key={idx} className="df-msg-p">
            {lines.map((l, i) => (
              <span key={i}>
                {i > 0 && <br />}
                {renderInline(l)}
              </span>
            ))}
          </p>
        );
      })}
      {children}
      {formatted && <time className="workbench-message-meta">{formatted}</time>}
    </div>
  );
}
