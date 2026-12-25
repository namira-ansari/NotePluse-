import { useState, useMemo } from 'react';
import { ChevronDown, ChevronRight, GitBranch, Maximize2, Minimize2 } from 'lucide-react';
import type { TopicTreeNode } from '../types';

function collectBranchIds(node: TopicTreeNode, acc: string[] = []): string[] {
  if (node.children && node.children.length > 0) {
    acc.push(node.id);
    node.children.forEach((c) => collectBranchIds(c, acc));
  }
  return acc;
}

export function VisualTopicTree({ root }: { root: TopicTreeNode }) {
  const allBranchIds = useMemo(() => collectBranchIds(root), [root]);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(allBranchIds));
  const [selectedNode, setSelectedNode] = useState<TopicTreeNode>(root);

  const toggleNode = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const expandAll = () => setExpanded(new Set(allBranchIds));
  const collapseAll = () => setExpanded(new Set([root.id]));

  const renderBranch = (node: TopicTreeNode, depth: number) => {
    const hasChildren = Boolean(node.children && node.children.length > 0);
    const isOpen = expanded.has(node.id);
    const isSelected = selectedNode.id === node.id;

    const depthAccent =
      depth === 0
        ? 'border-violet-500/60 bg-violet-500/10 text-violet-900 dark:text-violet-100'
        : depth === 1
        ? 'border-cyan-500/45 bg-cyan-500/5 text-slate-900 dark:text-slate-100'
        : 'border-emerald-500/40 bg-white dark:bg-[#0F172A] text-slate-800 dark:text-slate-200';

    return (
      <div key={node.id} className="relative">
        <div className="flex items-start gap-2">
          {depth > 0 && (
            <div className="flex items-center self-center shrink-0 -ml-5" aria-hidden="true">
              <div className="w-5 h-[1.5px] bg-slate-300 dark:bg-slate-600/80" />
              <div className="w-1.5 h-1.5 rounded-full bg-cyan-500/80 -ml-0.5" />
            </div>
          )}

          <div
            className={`group flex-1 rounded-xl border transition-all duration-150 ${depthAccent} ${
              isSelected
                ? 'ring-2 ring-violet-500/50 dark:ring-cyan-400/50 shadow-sm'
                : 'hover:border-cyan-500/70'
            }`}
          >
            <div className="flex items-center gap-2 p-2.5">
              {hasChildren ? (
                <button
                  type="button"
                  onClick={() => toggleNode(node.id)}
                  aria-label={isOpen ? `Collapse ${node.title}` : `Expand ${node.title}`}
                  className="w-6 h-6 rounded-md flex items-center justify-center shrink-0 hover:bg-slate-200/80 dark:hover:bg-slate-700/70 text-slate-600 dark:text-slate-300 transition-colors"
                >
                  {isOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                </button>
              ) : (
                <span className="w-6 h-6 flex items-center justify-center shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true">
                  <GitBranch className="w-3.5 h-3.5" />
                </span>
              )}

              <button
                type="button"
                onClick={() => setSelectedNode(node)}
                className="flex-1 text-left min-w-0"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`font-display font-semibold truncate ${depth === 0 ? 'text-sm' : 'text-[13px]'}`}>
                    {node.title}
                  </span>
                  {node.tag && (
                    <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
                      {node.tag}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-1 mt-0.5">
                  {node.summary}
                </p>
              </button>
            </div>
          </div>
        </div>

        {hasChildren && isOpen && (
          <div className="relative ml-5 pl-5 mt-2.5 space-y-2.5 before:content-[''] before:absolute before:left-0 before:top-0 before:bottom-4 before:w-[1.5px] before:bg-slate-300 dark:before:bg-slate-700">
            {node.children!.map((child) => renderBranch(child, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
      <div className="xl:col-span-8 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-600 dark:text-slate-400">
            Click any branch arrow to expand or collapse, or click a node to inspect details.
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={expandAll}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 hover:border-cyan-500 transition-colors whitespace-nowrap shrink-0"
            >
              <Maximize2 className="w-3 h-3" />
              Expand All
            </button>
            <button
              type="button"
              onClick={collapseAll}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 hover:border-cyan-500 transition-colors whitespace-nowrap shrink-0"
            >
              <Minimize2 className="w-3 h-3" />
              Collapse
            </button>
          </div>
        </div>

        <div className="pt-1 overflow-x-auto pb-2">{renderBranch(root, 0)}</div>
      </div>

      {/* Interactive Node Detail Inspector */}
      <div className="xl:col-span-4 xl:sticky xl:top-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0F172A] p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span>Selected Node</span>
          {selectedNode.tag && <span className="font-mono">{selectedNode.tag}</span>}
        </div>
        <h4 className="font-display font-bold text-base text-slate-900 dark:text-slate-100">
          {selectedNode.title}
        </h4>
        <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
          {selectedNode.summary}
        </p>
        {selectedNode.children && selectedNode.children.length > 0 && (
          <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
              Child Branches ({selectedNode.children.length})
            </div>
            <ul className="space-y-1">
              {selectedNode.children.map((ch) => (
                <li key={ch.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setExpanded((prev) => new Set(prev).add(selectedNode.id));
                      setSelectedNode(ch);
                    }}
                    className="w-full text-left text-xs px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/70 text-slate-800 dark:text-slate-200 hover:border-violet-500 dark:hover:border-cyan-400 transition-colors"
                  >
                    {ch.title}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
