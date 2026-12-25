import type { ReactNode } from 'react';

function isSafeUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={`${keyPrefix}-b-${idx}`} className="font-semibold text-slate-900 dark:text-slate-100">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={`${keyPrefix}-c-${idx}`}
          className="font-mono text-[0.88em] px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 text-violet-800 dark:text-cyan-300"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('[')) {
      const linkMatch = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      if (linkMatch && isSafeUrl(linkMatch[2])) {
        nodes.push(
          <a
            key={`${keyPrefix}-a-${idx}`}
            href={linkMatch[2]}
            target="_blank"
            rel="noopener noreferrer"
            className="underline decoration-cyan-500/70 underline-offset-2 text-cyan-700 dark:text-cyan-300 hover:text-cyan-600 dark:hover:text-cyan-200"
          >
            {linkMatch[1]}
          </a>
        );
      } else {
        nodes.push(token);
      }
    }
    lastIndex = pattern.lastIndex;
    idx++;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

export function MarkdownText({ content, className = '' }: { content: string; className?: string }) {
  const blocks: ReactNode[] = [];
  const codeSegments = content.split(/(```[\s\S]*?```)/g);

  codeSegments.forEach((segment, segIdx) => {
    if (segment.startsWith('```') && segment.endsWith('```')) {
      const inner = segment.slice(3, -3);
      const firstNewline = inner.indexOf('\n');
      const codeBody = firstNewline >= 0 ? inner.slice(firstNewline + 1) : inner;
      blocks.push(
        <pre
          key={`code-${segIdx}`}
          className="my-2.5 overflow-x-auto rounded-lg border border-slate-300 dark:border-slate-700/80 bg-slate-100 dark:bg-[#090D16] p-3 text-xs leading-relaxed font-mono text-slate-800 dark:text-slate-200"
        >
          <code>{codeBody.trimEnd()}</code>
        </pre>
      );
      return;
    }

    const lines = segment.split('\n');
    let listItems: ReactNode[] = [];
    let listType: 'ul' | 'ol' | null = null;

    const flushList = (keySuffix: string) => {
      if (listItems.length === 0) return;
      if (listType === 'ol') {
        blocks.push(
          <ol key={`ol-${segIdx}-${keySuffix}`} className="my-1.5 ml-4 list-decimal space-y-1 text-sm leading-relaxed">
            {listItems}
          </ol>
        );
      } else {
        blocks.push(
          <ul key={`ul-${segIdx}-${keySuffix}`} className="my-1.5 ml-4 list-disc space-y-1 text-sm leading-relaxed">
            {listItems}
          </ul>
        );
      }
      listItems = [];
      listType = null;
    };

    lines.forEach((rawLine, lineIdx) => {
      const line = rawLine.trim();
      if (!line) {
        flushList(`gap-${lineIdx}`);
        return;
      }

      const headingMatch = line.match(/^(#{1,3})\s+(.+)$/);
      if (headingMatch) {
        flushList(`h-${lineIdx}`);
        blocks.push(
          <h4
            key={`h-${segIdx}-${lineIdx}`}
            className="mt-3 mb-1 text-sm font-semibold text-slate-900 dark:text-slate-100"
          >
            {renderInline(headingMatch[2], `hi-${segIdx}-${lineIdx}`)}
          </h4>
        );
        return;
      }

      const ulMatch = line.match(/^[-*•]\s+(.+)$/);
      if (ulMatch) {
        if (listType === 'ol') flushList(`switch-${lineIdx}`);
        listType = 'ul';
        listItems.push(
          <li key={`li-${segIdx}-${lineIdx}`}>{renderInline(ulMatch[1], `ul-${segIdx}-${lineIdx}`)}</li>
        );
        return;
      }

      const olMatch = line.match(/^\d+[.)]\s+(.+)$/);
      if (olMatch) {
        if (listType === 'ul') flushList(`switch-${lineIdx}`);
        listType = 'ol';
        listItems.push(
          <li key={`oli-${segIdx}-${lineIdx}`}>{renderInline(olMatch[1], `ol-${segIdx}-${lineIdx}`)}</li>
        );
        return;
      }

      flushList(`p-${lineIdx}`);
      blocks.push(
        <p key={`p-${segIdx}-${lineIdx}`} className="my-1.5 text-sm leading-relaxed">
          {renderInline(line, `pi-${segIdx}-${lineIdx}`)}
        </p>
      );
    });

    flushList('end');
  });

  return <div className={`space-y-0.5 text-slate-800 dark:text-slate-200 ${className}`}>{blocks}</div>;
}
