import { useRef, useState, type ChangeEvent } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileText,
  Loader2,
  Plus,
  Printer,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type { AIStatus, SyllabiQConfig, SyllabiQOutput, SyllabiQSource } from '../types';
import { ingestUploadedFile } from '../lib/ingestion';
import { SAMPLE_SYLLABIQ_SOURCES } from '../lib/sampleData';
import { requestSyllabiQ } from '../lib/apiClient';
import { buildFallbackSyllabiQ } from '../lib/fallbacks';
import { downloadExamAsDocx, downloadExamAsTxt, formatExamAsPlainText } from '../lib/exportDocx';

interface ProfessorModeTabProps {
  courseCode: string;
  onCourseCodeChange: (code: string) => void;
  studentNotesText: string;
  sources: SyllabiQSource[];
  onSourcesChange: (sources: SyllabiQSource[]) => void;
  config: SyllabiQConfig;
  onConfigChange: (config: SyllabiQConfig) => void;
  output: SyllabiQOutput | null;
  onOutputChange: (output: SyllabiQOutput | null) => void;
  onGlobalStatusChange: (status: AIStatus) => void;
}

export function ProfessorModeTab({
  courseCode,
  onCourseCodeChange,
  studentNotesText,
  sources,
  onSourcesChange,
  config,
  onConfigChange,
  output,
  onOutputChange,
  onGlobalStatusChange,
}: ProfessorModeTabProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [newSourceTitle, setNewSourceTitle] = useState('');
  const [newSourceContent, setNewSourceContent] = useState('');
  const [addingPaste, setAddingPaste] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [compiling, setCompiling] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [includeKeys, setIncludeKeys] = useState(true);
  const [copiedPaper, setCopiedPaper] = useState(false);
  const [exportingDocx, setExportingDocx] = useState(false);

  const hasOutput = Boolean(output);
  const enabledCount = sources.filter((s) => s.enabled && s.content.trim()).length;

  const handleLoadSampleSources = () => {
    setErrorMsg(null);
    if (!courseCode.trim()) onCourseCodeChange('EC-304 / CS-302');
    onSourcesChange(SAMPLE_SYLLABIQ_SOURCES);
  };

  const handleSyncFromStudent = () => {
    if (!studentNotesText.trim()) {
      setErrorMsg('No notes found in Student Mode yet.');
      return;
    }
    setErrorMsg(null);
    onSourcesChange([
      ...sources,
      {
        id: `sync_${Date.now()}`,
        title: `${courseCode.trim() || 'Student'} Notes Import`,
        content: studentNotesText.slice(0, 16000),
        enabled: true,
        origin: 'student-sync',
      },
    ]);
  };

  const handleAddPastedSource = () => {
    if (!newSourceContent.trim()) return;
    setErrorMsg(null);
    onSourcesChange([
      ...sources,
      {
        id: `paste_${Date.now()}`,
        title: newSourceTitle.trim() || `Source ${sources.length + 1}`,
        content: newSourceContent.trim().slice(0, 16000),
        enabled: true,
        origin: 'paste',
      },
    ]);
    setNewSourceTitle('');
    setNewSourceContent('');
    setAddingPaste(false);
  };

  const handleUploadSources = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    setUploading(true);
    setErrorMsg(null);
    try {
      const added: SyllabiQSource[] = [];
      for (const file of files) {
        const res = await ingestUploadedFile(file);
        if (res.kind === 'text' && res.text?.trim()) {
          added.push({
            id: `up_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            title: file.name.replace(/\.(txt|md|docx|pdf)$/i, ''),
            content: res.text.slice(0, 16000),
            enabled: true,
            origin: 'upload',
            warning: res.meta?.warning,
          });
        }
      }
      if (added.length > 0) {
        onSourcesChange([...sources, ...added]);
      } else {
        setErrorMsg('Please upload text-based .txt, .md, .docx, or .pdf files for SyllabiQ.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to parse uploaded source.');
    } finally {
      setUploading(false);
    }
  };

  const handleCompilePaper = async () => {
    const active = sources.filter((s) => s.enabled && s.content.trim());
    if (active.length === 0) {
      setErrorMsg('Add and enable at least one source document before compiling.');
      return;
    }
    setErrorMsg(null);
    setCompiling(true);

    onGlobalStatusChange({ state: 'online', label: 'Online AI', updatedAt: Date.now() });

    const res = await requestSyllabiQ({
      courseCode: courseCode.trim() || 'COURSE-101',
      sources: active,
      config,
    });

    if (res.ok) {
      onOutputChange(res.data);
      onGlobalStatusChange({
        state: 'online',
        label: 'Online AI',
        model: res.model,
        updatedAt: Date.now(),
      });
    } else {
      const fbLabel = `Fallback: ${res.reason}`;
      onGlobalStatusChange({
        state: 'fallback',
        label: fbLabel,
        reason: res.reason,
        updatedAt: Date.now(),
      });
      onOutputChange(buildFallbackSyllabiQ(active, courseCode.trim() || 'COURSE-101', config, res.reason));
    }

    setCompiling(false);
  };

  const handleCopyPaper = async () => {
    if (!output) return;
    try {
      await navigator.clipboard.writeText(formatExamAsPlainText(output, includeKeys));
      setCopiedPaper(true);
      setTimeout(() => setCopiedPaper(false), 1800);
    } catch {
      // Clipboard blocked fallback
    }
  };

  const handleExportTxt = () => {
    if (!output) return;
    downloadExamAsTxt(output, includeKeys);
  };

  const handleExportDocx = async () => {
    if (!output) return;
    setExportingDocx(true);
    try {
      await downloadExamAsDocx(output, includeKeys);
    } finally {
      setExportingDocx(false);
    }
  };

  const handlePrintPdf = () => {
    if (!output) return;
    window.print();
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Multi-Source Compiler & Config (hidden during print) */}
        <section className="no-print xl:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-5">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
              SyllabiQ Source Compiler
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              Combine multiple syllabus units into balanced Part A (1-Mark) and Part B (4-Mark) exam papers.
            </p>
          </div>

          {/* Source Action Buttons */}
          <div className="flex flex-wrap gap-2">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".txt,.md,.docx,.pdf"
              onChange={handleUploadSources}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19] text-slate-800 dark:text-slate-200 hover:border-cyan-500 whitespace-nowrap shrink-0"
            >
              {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
              Upload Files
            </button>
            <button
              type="button"
              onClick={() => setAddingPaste((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19] text-slate-800 dark:text-slate-200 hover:border-cyan-500 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Paste Source
            </button>
            {studentNotesText.trim() && (
              <button
                type="button"
                onClick={handleSyncFromStudent}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-cyan-500/40 bg-cyan-500/10 text-cyan-800 dark:text-cyan-300 hover:bg-cyan-500/20 whitespace-nowrap shrink-0"
              >
                Import Tab 1 Notes
              </button>
            )}
            <button
              type="button"
              onClick={handleLoadSampleSources}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-violet-500/40 bg-violet-500/10 text-violet-800 dark:text-violet-300 hover:bg-violet-500/20 whitespace-nowrap shrink-0"
            >
              Load Sample Pair
            </button>
          </div>

          {addingPaste && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19] p-3.5 space-y-2.5">
              <input
                type="text"
                value={newSourceTitle}
                onChange={(e) => setNewSourceTitle(e.target.value)}
                placeholder="Source title (e.g. Unit 3 — Interrupts)"
                className="w-full px-3 py-1.5 rounded-lg text-xs border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] text-slate-900 dark:text-slate-100"
              />
              <textarea
                rows={4}
                value={newSourceContent}
                onChange={(e) => setNewSourceContent(e.target.value)}
                placeholder="Paste syllabus unit text or lecture notes..."
                className="w-full px-3 py-2 rounded-lg text-xs border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] text-slate-900 dark:text-slate-100 resize-y"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAddingPaste(false)}
                  className="px-3 py-1.5 rounded-lg text-xs text-slate-600 dark:text-slate-400 hover:text-slate-900"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleAddPastedSource}
                  disabled={!newSourceContent.trim()}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-cyan-600 hover:bg-cyan-500 disabled:opacity-45"
                >
                  Add Source
                </button>
              </div>
            </div>
          )}

          {/* Sources List */}
          <div className="space-y-2">
            <div className="text-xs font-medium text-slate-700 dark:text-slate-300 flex items-center justify-between">
              <span>Attached Sources ({enabledCount} active)</span>
            </div>
            {sources.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-4 text-center text-xs text-slate-500 dark:text-slate-400">
                No sources added yet. Upload files, paste a unit, import Tab 1 notes, or click{' '}
                <strong>Load Sample Pair</strong>.
              </div>
            ) : (
              <ul className="space-y-2 max-h-[220px] overflow-y-auto pr-1">
                {sources.map((src) => (
                  <li
                    key={src.id}
                    className={`rounded-xl border px-3 py-2.5 flex items-start gap-2.5 ${
                      src.enabled
                        ? 'border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19]/80'
                        : 'border-slate-200 dark:border-slate-800 opacity-55'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={src.enabled}
                      onChange={() =>
                        onSourcesChange(
                          sources.map((s) => (s.id === src.id ? { ...s, enabled: !s.enabled } : s))
                        )
                      }
                      className="mt-0.5 rounded accent-violet-600"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        <FileText className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400 shrink-0" />
                        <span className="truncate">{src.title}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                        {src.content.length.toLocaleString()} chars · {src.origin}
                      </div>
                      {src.warning && (
                        <div className="text-[11px] text-amber-700 dark:text-amber-300 mt-0.5">{src.warning}</div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => onSourcesChange(sources.filter((s) => s.id !== src.id))}
                      aria-label={`Remove ${src.title}`}
                      className="text-slate-400 hover:text-rose-500 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Paper Config */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                Department / Institution Header
              </label>
              <input
                type="text"
                value={config.institutionHeader}
                onChange={(e) => onConfigChange({ ...config, institutionHeader: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg text-xs border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19] text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                Exam Title
              </label>
              <input
                type="text"
                value={config.examTitle}
                onChange={(e) => onConfigChange({ ...config, examTitle: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg text-xs border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19] text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                Duration
              </label>
              <input
                type="text"
                value={config.duration}
                onChange={(e) => onConfigChange({ ...config, duration: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg text-xs border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19] text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                Part A (1-Mark) Count
              </label>
              <input
                type="number"
                min={2}
                max={10}
                value={config.partACount}
                onChange={(e) =>
                  onConfigChange({ ...config, partACount: Math.min(10, Math.max(2, Number(e.target.value) || 5)) })
                }
                className="w-full px-3 py-1.5 rounded-lg text-xs font-mono tabular-nums border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19] text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                Part B (4-Mark) Count
              </label>
              <input
                type="number"
                min={2}
                max={6}
                value={config.partBCount}
                onChange={(e) =>
                  onConfigChange({ ...config, partBCount: Math.min(6, Math.max(2, Number(e.target.value) || 4)) })
                }
                className="w-full px-3 py-1.5 rounded-lg text-xs font-mono tabular-nums border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19] text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                Difficulty
              </label>
              <select
                value={config.difficulty}
                onChange={(e) =>
                  onConfigChange({
                    ...config,
                    difficulty: e.target.value as SyllabiQConfig['difficulty'],
                  })
                }
                className="w-full px-3 py-1.5 rounded-lg text-xs border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19] text-slate-900 dark:text-slate-100"
              >
                <option value="Foundational">Foundational</option>
                <option value="Balanced">Balanced</option>
                <option value="Challenging">Challenging</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                Course Code
              </label>
              <input
                type="text"
                value={courseCode}
                onChange={(e) => onCourseCodeChange(e.target.value)}
                placeholder="EC-304"
                className="w-full px-3 py-1.5 rounded-lg text-xs font-mono border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19] text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                Focus Notes (Optional)
              </label>
              <input
                type="text"
                value={config.focusNotes}
                onChange={(e) => onConfigChange({ ...config, focusNotes: e.target.value })}
                placeholder="e.g. Include one C programming question on BST search"
                className="w-full px-3 py-1.5 rounded-lg text-xs border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19] text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          {errorMsg && (
            <div className="flex items-center gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-800 dark:text-rose-200">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <button
            type="button"
            disabled={compiling || enabledCount === 0}
            onClick={handleCompilePaper}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-[#7C3AED] to-[#06B6D4] hover:opacity-95 disabled:opacity-45 disabled:cursor-not-allowed transition-opacity"
          >
            {compiling ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Compiling Exam Paper...
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                Compile Question Paper
              </>
            )}
          </button>
        </section>

        {/* Right: Compiled Exam Paper + Gated Exports */}
        <section className="xl:col-span-7 space-y-4">
          {/* Gated Export Toolbar (hidden in print) */}
          <div className="no-print rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setIncludeKeys((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-cyan-600 dark:hover:text-cyan-400"
            >
              {includeKeys ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
              <span>{includeKeys ? 'Answer Keys & Rubrics: Shown' : 'Answer Keys & Rubrics: Hidden'}</span>
            </button>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={!hasOutput}
                title={hasOutput ? 'Copy formatted paper' : 'Generate content first'}
                onClick={handleCopyPaper}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19] text-slate-800 dark:text-slate-200 hover:border-cyan-500 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
              >
                {copiedPaper ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedPaper ? 'Copied' : 'Copy'}
              </button>

              <button
                type="button"
                disabled={!hasOutput}
                title={hasOutput ? 'Download as .txt' : 'Generate content first'}
                onClick={handleExportTxt}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19] text-slate-800 dark:text-slate-200 hover:border-cyan-500 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                .txt
              </button>

              <button
                type="button"
                disabled={!hasOutput || exportingDocx}
                title={hasOutput ? 'Download clean .docx (no trailing blank page)' : 'Generate content first'}
                onClick={handleExportDocx}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19] text-slate-800 dark:text-slate-200 hover:border-cyan-500 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
              >
                {exportingDocx ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                .docx
              </button>

              <button
                type="button"
                disabled={!hasOutput}
                title={hasOutput ? 'Print / Save PDF (forced light mode)' : 'Generate content first'}
                onClick={handlePrintPdf}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-slate-900 dark:bg-slate-100 dark:text-slate-900 hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
              >
                <Printer className="w-3.5 h-3.5" />
                Print / PDF
              </button>
            </div>
          </div>

          {/* Printable Exam Paper Sheet */}
          <div className="print-exam-sheet rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 min-h-[460px]">
            {!output ? (
              <div className="no-print h-[380px] flex flex-col items-center justify-center text-center px-6 space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-[#7C3AED]/15 to-[#06B6D4]/15 border border-cyan-500/25 flex items-center justify-center">
                  <FileText className="w-6 h-6 text-violet-600 dark:text-cyan-400" />
                </div>
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                  No question paper compiled yet
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md">
                  Add multiple course units on the left and press <strong>Compile Question Paper</strong> to generate Part A (1-Mark) and Part B (4-Mark) questions with marking rubrics. Export buttons unlock automatically when ready.
                </p>
              </div>
            ) : (
              <article className="space-y-6">
                {/* Exam Header */}
                <header className="text-center border-b border-slate-300 dark:border-slate-700 pb-4 space-y-1">
                  <div className="text-xs font-semibold tracking-wider text-slate-600 dark:text-slate-400 uppercase">
                    {output.institutionHeader}
                  </div>
                  <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
                    {output.paperTitle}
                  </h2>
                  <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs font-mono text-slate-700 dark:text-slate-300 pt-1 tabular-nums">
                    <span>Course: {output.courseCode}</span>
                    <span aria-hidden="true">·</span>
                    <span>Duration: {output.duration}</span>
                    <span aria-hidden="true">·</span>
                    <span>Max Marks: {output.totalMarks}</span>
                  </div>
                  {output.isFallback && (
                    <div className="text-xs font-medium text-rose-700 dark:text-rose-300 pt-1">
                      Fallback: {output.fallbackReason}
                    </div>
                  )}
                </header>

                {/* Instructions */}
                <div className="print-avoid-break space-y-1.5">
                  <h3 className="font-display text-xs font-bold text-slate-900 dark:text-slate-100">
                    General Instructions
                  </h3>
                  <ol className="list-decimal ml-5 text-xs leading-relaxed text-slate-700 dark:text-slate-300 space-y-0.5">
                    {output.instructions.map((inst, idx) => (
                      <li key={idx}>{inst}</li>
                    ))}
                  </ol>
                </div>

                {/* Part A */}
                <div className="space-y-3">
                  <div className="flex items-baseline justify-between border-b border-slate-300 dark:border-slate-700 pb-1.5">
                    <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                      Part A — Short Answer Questions
                    </h3>
                    <span className="text-xs font-mono text-slate-600 dark:text-slate-400 tabular-nums">
                      {output.partA.length} × 1 = {output.partA.length} Marks
                    </span>
                  </div>

                  <div className="space-y-3">
                    {output.partA.map((q) => (
                      <div key={q.number} className="print-avoid-break space-y-1">
                        <div className="flex items-start justify-between gap-4 text-sm text-slate-900 dark:text-slate-100 leading-snug">
                          <p>
                            <span className="font-mono font-semibold mr-2">A{q.number}.</span>
                            {q.question}
                          </p>
                          <span className="font-mono text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0 tabular-nums">
                            [1]
                          </span>
                        </div>
                        {includeKeys && (
                          <div className="ml-7 text-xs leading-relaxed text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-[#0B0F19] rounded-lg px-3 py-2 border border-slate-200 dark:border-slate-800">
                            <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                              Answer Key:{' '}
                            </span>
                            {q.answerKey}
                            <span className="ml-2 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                              · {q.sourceTag} · {q.bloomLevel}
                            </span>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Part B */}
                <div className="space-y-3">
                  <div className="flex items-baseline justify-between border-b border-slate-300 dark:border-slate-700 pb-1.5">
                    <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                      Part B — Analytical, Comparative & Programming
                    </h3>
                    <span className="text-xs font-mono text-slate-600 dark:text-slate-400 tabular-nums">
                      {output.partB.length} × 4 = {output.partB.length * 4} Marks
                    </span>
                  </div>

                  <div className="space-y-4">
                    {output.partB.map((q) => (
                      <div key={q.number} className="print-avoid-break space-y-1.5">
                        <div className="flex items-start justify-between gap-4 text-sm text-slate-900 dark:text-slate-100 leading-snug">
                          <p>
                            <span className="font-mono font-semibold mr-2">B{q.number}.</span>
                            <span className="font-medium text-violet-700 dark:text-cyan-400 mr-1.5 text-xs">
                              [{q.category}]
                            </span>
                            {q.question}
                          </p>
                          <span className="font-mono text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0 tabular-nums">
                            [{q.marks}]
                          </span>
                        </div>
                        {includeKeys && (
                          <div className="ml-7 text-xs leading-relaxed text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-[#0B0F19] rounded-lg px-3 py-2.5 border border-slate-200 dark:border-slate-800 space-y-1.5">
                            <div className="font-semibold text-emerald-700 dark:text-emerald-400">
                              Marking Rubric (4 Marks)
                            </div>
                            <ul className="list-disc ml-4 space-y-0.5">
                              {q.rubricPoints.map((pt, idx) => (
                                <li key={idx}>{pt}</li>
                              ))}
                            </ul>
                            {q.sampleAnswer && (
                              <p className="pt-1 border-t border-slate-200 dark:border-slate-800">
                                <span className="font-semibold text-slate-900 dark:text-slate-100">
                                  Outline:{' '}
                                </span>
                                {q.sampleAnswer}
                              </p>
                            )}
                            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                              {q.sourceTag} · {q.bloomLevel}
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </article>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
