import type { CustomPrintPayload, TopicTreeNode } from '../types';
import { studyModeLabel } from '../lib/exportContent';
import { MarkdownText } from './MarkdownText';

function renderPrintTreeNode(node: TopicTreeNode, depth: number) {
  return (
    <div
      key={node.id}
      className="print-avoid-break"
      style={{ marginLeft: `${depth * 20}px`, marginTop: depth === 0 ? '8px' : '6px' }}
    >
      <div className="text-sm font-semibold text-slate-900">
        {depth > 0 ? '▸ ' : ''}
        {node.title}
        {node.tag ? <span className="ml-2 font-mono text-xs font-normal text-slate-600">[{node.tag}]</span> : null}
      </div>
      <p className="text-xs leading-relaxed text-slate-700 mt-0.5">{node.summary}</p>
      {node.children && node.children.length > 0 && (
        <div>{node.children.map((ch) => renderPrintTreeNode(ch, depth + 1))}</div>
      )}
    </div>
  );
}

export function CustomPrintSheet({ payload }: { payload: CustomPrintPayload | null }) {
  if (!payload) return null;

  if (payload.kind === 'markdown') {
    return (
      <article className="hidden custom-print-sheet space-y-4">
        <header className="border-b border-slate-300 pb-3 space-y-1">
          <h1 className="font-display text-2xl font-bold text-slate-900">{payload.title}</h1>
          {payload.subtitle && <p className="text-xs text-slate-600">{payload.subtitle}</p>}
        </header>
        <MarkdownText content={payload.content} />
      </article>
    );
  }

  const { pack, mode } = payload;

  return (
    <article className="hidden custom-print-sheet space-y-5">
      <header className="border-b border-slate-300 pb-3 space-y-1">
        <div className="text-xs font-mono text-slate-600">
          {pack.courseCode} · {pack.isFallback ? `Fallback: ${pack.fallbackReason}` : pack.sourceLabel}
        </div>
        <h1 className="font-display text-2xl font-bold text-slate-900">
          {pack.title} — {studyModeLabel(mode)}
        </h1>
      </header>

      {mode === 'cheatsheet' && (
        <div className="space-y-4">
          {pack.cheatSheet.map((sec, idx) => (
            <section key={idx} className="print-avoid-break space-y-1.5 border border-slate-300 rounded-lg p-3">
              <h2 className="font-display text-base font-bold text-slate-900">{sec.heading}</h2>
              <ul className="list-disc ml-5 text-xs leading-relaxed space-y-1 text-slate-800">
                {sec.bullets.map((b, bi) => (
                  <li key={bi}>{b}</li>
                ))}
              </ul>
              {sec.keyTerms.length > 0 && (
                <div className="pt-1.5 text-[11px] font-mono text-slate-600">
                  Key terms: {sec.keyTerms.join(' · ')}
                </div>
              )}
            </section>
          ))}
        </div>
      )}

      {mode === 'mnemonics' && (
        <div className="space-y-3">
          {pack.mnemonics.map((m, idx) => (
            <section key={idx} className="print-avoid-break border border-slate-300 rounded-lg p-3 space-y-1">
              <div className="text-xs font-semibold text-slate-600">{idx + 1}. {m.concept}</div>
              <div className="font-display text-base font-bold text-slate-900">{m.phrase}</div>
              <p className="text-xs text-slate-800 leading-relaxed">{m.breakdown}</p>
              <p className="text-xs italic text-slate-600">Recall tip: {m.tip}</p>
            </section>
          ))}
        </div>
      )}

      {mode === 'tree' && <div>{renderPrintTreeNode(pack.topicTree, 0)}</div>}

      {mode === 'tldr' && (
        <ol className="list-decimal ml-5 space-y-2 text-sm leading-relaxed text-slate-900">
          {pack.tldr.map((bullet, idx) => (
            <li key={idx} className="print-avoid-break">{bullet}</li>
          ))}
        </ol>
      )}

      {mode === 'quiz' && (
        <div className="space-y-4">
          {pack.quiz.map((q, idx) => (
            <section key={q.id} className="print-avoid-break border border-slate-300 rounded-lg p-3 space-y-1.5">
              <div className="text-sm font-semibold text-slate-900">
                Q{idx + 1}. {q.question}
              </div>
              <ul className="ml-4 space-y-0.5 text-xs text-slate-800">
                {q.options.map((opt, oi) => (
                  <li key={oi} className={oi === q.correctIndex ? 'font-bold' : ''}>
                    {String.fromCharCode(65 + oi)}. {opt}
                    {oi === q.correctIndex ? ' ✓' : ''}
                  </li>
                ))}
              </ul>
              <p className="text-xs text-slate-700 pt-1 border-t border-slate-200">
                Explanation: {q.explanation}
              </p>
            </section>
          ))}
        </div>
      )}
    </article>
  );
}
