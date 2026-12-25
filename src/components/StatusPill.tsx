import { AlertTriangle, CheckCircle2, RefreshCw } from 'lucide-react';
import type { AIStatus } from '../types';

export function StatusPill({ status, compact = false }: { status: AIStatus; compact?: boolean }) {
  if (status.state === 'retrying') {
    return (
      <span
        title={status.reason || 'Retrying online Gemini request'}
        className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-full border border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300 font-medium ${
          compact ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs'
        }`}
      >
        <RefreshCw className="w-3 h-3 animate-spin shrink-0" aria-hidden="true" />
        <span className="max-w-[200px] truncate">{status.label}</span>
      </span>
    );
  }

  if (status.state === 'fallback') {
    return (
      <span
        title={status.reason || status.label}
        className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-full border border-rose-500/40 bg-rose-500/10 text-rose-800 dark:text-rose-300 font-medium ${
          compact ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs'
        }`}
      >
        <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
        <span className={compact ? 'max-w-[170px] truncate' : 'max-w-[280px] truncate'}>
          {status.label}
        </span>
      </span>
    );
  }

  return (
    <span
      title={status.model ? `Connected to ${status.model} (HTTP 200 OK)` : 'Online AI ready'}
      className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-full border border-emerald-600/35 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 font-medium ${
        compact ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs'
      }`}
    >
      <CheckCircle2 className="w-3 h-3 shrink-0" aria-hidden="true" />
      <span>Online AI</span>
    </span>
  );
}
