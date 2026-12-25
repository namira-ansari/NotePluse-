import { useState } from 'react';
import { Check, Copy, Download, Loader2, Printer } from 'lucide-react';

interface ExportActionBarProps {
  onCopy: () => Promise<void> | void;
  onDownloadDocx: () => Promise<void> | void;
  onDownloadPdf: () => void;
  compact?: boolean;
}

export function ExportActionBar({
  onCopy,
  onDownloadDocx,
  onDownloadPdf,
  compact = false,
}: ExportActionBarProps) {
  const [copied, setCopied] = useState(false);
  const [exportingDocx, setExportingDocx] = useState(false);

  const handleCopy = async () => {
    try {
      await onCopy();
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked in sandboxed iframe
    }
  };

  const handleDocx = async () => {
    if (exportingDocx) return;
    setExportingDocx(true);
    try {
      await onDownloadDocx();
    } finally {
      setExportingDocx(false);
    }
  };

  const btnBase = compact
    ? 'inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-200 hover:border-cyan-500 transition-colors whitespace-nowrap shrink-0'
    : 'inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19] text-slate-700 dark:text-slate-200 hover:border-cyan-500 transition-colors whitespace-nowrap shrink-0';

  const iconCls = compact ? 'w-3 h-3 shrink-0' : 'w-3.5 h-3.5 shrink-0';

  return (
    <div className="inline-flex items-center gap-1.5 shrink-0">
      <button
        type="button"
        onClick={() => void handleCopy()}
        title="Copy text"
        className={btnBase}
      >
        {copied ? <Check className={`${iconCls} text-emerald-500`} /> : <Copy className={iconCls} />}
        <span>{copied ? 'Copied' : 'Copy'}</span>
      </button>

      <button
        type="button"
        disabled={exportingDocx}
        onClick={() => void handleDocx()}
        title="Download as .docx"
        className={`${btnBase} disabled:opacity-50`}
      >
        {exportingDocx ? (
          <Loader2 className={`${iconCls} animate-spin`} />
        ) : (
          <Download className={iconCls} />
        )}
        <span>.docx</span>
      </button>

      <button
        type="button"
        onClick={onDownloadPdf}
        title="Download / Print PDF (light mode)"
        className={btnBase}
      >
        <Printer className={iconCls} />
        <span>PDF</span>
      </button>
    </div>
  );
}
