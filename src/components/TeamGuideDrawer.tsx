import { useState } from 'react';
import {
  Activity,
  ArrowRight,
  Check,
  Code2,
  Copy,
  Mic,
  RefreshCw,
  Users,
  X,
} from 'lucide-react';
import type { AIStatus } from '../types';
import { checkServerHealth } from '../lib/apiClient';
import { StatusPill } from './StatusPill';

interface TeamGuideDrawerProps {
  open: boolean;
  onClose: () => void;
  globalStatus: AIStatus;
}

const PITCH_SCRIPT = `NotePulse + SyllabiQ turns raw course material into clarity in seconds — with zero login walls. Students upload PDFs, DOCX, Markdown, or slide images right in the browser to generate a 5-mode Study Pack including an interactive visual topic tree and MCQ quiz, then chat with Pulse, a strictly grounded tutor that hands off-topic questions to VoxQ. Professors switch to SyllabiQ to compile multiple units into Part A (1-mark) and Part B (4-mark) exam papers with clean DOCX and light-mode Print/PDF export. Every AI call streams server-side through Gemini with honest Online AI, Retrying, and Fallback status reporting.`;

const CODEBASE_MAP: Array<{ file: string; role: string }> = [
  { file: 'server.ts', role: 'Express + Vite server with /api/health, /api/study-pack, /api/syllabiq, /api/pulse/stream, /api/voxq/stream.' },
  { file: 'src/App.tsx', role: 'Top bar, Theme Toggle, Clear Data confirmation, 3-tab workspace, and debounced localStorage sync.' },
  { file: 'src/lib/ingestion.ts', role: 'Client-side .txt/.md, mammoth (.docx), chunked pdf.js (.pdf), and resized image extraction.' },
  { file: 'src/lib/apiClient.ts', role: 'Fetch + SSE stream client surfacing exact HTTP status errors without silent fakes.' },
  { file: 'src/lib/fallbacks.ts', role: 'Honest deterministic local fallback generators triggered only after explicit errors.' },
  { file: 'src/lib/exportDocx.ts', role: 'Plain-text and docx exporter stripping trailing empty paragraphs to prevent blank pages.' },
  { file: 'src/lib/speech.ts', role: 'Safe Web Speech API (speechSynthesis) replay and stop/mute controller.' },
  { file: 'src/components/HeadsetBotAvatar.tsx', role: 'Pure CSS speaking animations (glow ring, bob, 3-bar equalizer) for Pulse & VoxQ.' },
  { file: 'src/components/VisualTopicTree.tsx', role: 'Collapsible branching hierarchy with depth connectors and node detail inspector.' },
  { file: 'src/components/StudentModeTab.tsx', role: 'Tab 1: Ingestion, Reading Time Saved badge, 5 Study Pack modes, and Pulse tutor.' },
  { file: 'src/components/ProfessorModeTab.tsx', role: 'Tab 2: Multi-source SyllabiQ exam compiler and gated Copy/TXT/DOCX/Print exports.' },
  { file: 'src/components/VoxQTab.tsx', role: 'Tab 3: Open-ended Q&A assistant with Pulse handoff and optional course context.' },
];

export function TeamGuideDrawer({ open, onClose, globalStatus }: TeamGuideDrawerProps) {
  const [copiedPitch, setCopiedPitch] = useState(false);
  const [probing, setProbing] = useState(false);
  const [probeResult, setProbeResult] = useState<string | null>(null);

  if (!open) return null;

  const handleCopyPitch = async () => {
    try {
      await navigator.clipboard.writeText(PITCH_SCRIPT);
      setCopiedPitch(true);
      setTimeout(() => setCopiedPitch(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const handleProbeHealth = async () => {
    setProbing(true);
    setProbeResult(null);
    const res = await checkServerHealth();
    if (!res.ok) {
      setProbeResult(`Server unreachable: ${res.reason}`);
    } else if (!res.apiKeyConfigured) {
      setProbeResult('Server up (200 OK), but GEMINI_API_KEY is not configured — requests will honestly report HTTP 503 fallback.');
    } else {
      setProbeResult(`Healthy (200 OK) · GEMINI_API_KEY detected · Model: ${res.model}`);
    }
    setProbing(false);
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex justify-end bg-slate-950/60 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Team Guide runbook"
    >
      <div className="absolute inset-0" onClick={onClose} aria-hidden="true" />
      <aside className="relative z-10 w-full max-w-2xl h-full bg-white dark:bg-[#0F172A] border-l border-slate-200 dark:border-slate-800 flex flex-col shadow-2xl">
        {/* Drawer Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
              Team Guide — AI-mind &apos;26 Expo Runbook
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Zero-login stage reference for presenters, operators, and judges.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Team Guide"
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6 text-sm">
          {/* 1. Tab & Data Flow */}
          <section className="space-y-2.5">
            <h3 className="font-display font-bold text-sm text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Activity className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
              1. Tab &amp; Data Flow
            </h3>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {[
                'Client Ingestion (.txt/.md/.docx/.pdf/img)',
                'Course Code + Notes (localStorage)',
                'Tab 1: Study Pack + Pulse',
                'Tab 2: SyllabiQ Paper',
                'Tab 3: VoxQ Handoff',
              ].map((step, i, arr) => (
                <div key={step} className="inline-flex items-center gap-2">
                  <span className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19] text-slate-800 dark:text-slate-200 font-medium">
                    {step}
                  </span>
                  {i < arr.length - 1 && (
                    <ArrowRight className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400 shrink-0" />
                  )}
                </div>
              ))}
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              The Course Code and extracted notes sync across all three tabs automatically. Off-topic questions asked to Pulse carry over verbatim to VoxQ with one click.
            </p>
          </section>

          {/* 2. Stage Roles */}
          <section className="space-y-2.5 pt-4 border-t border-slate-200 dark:border-slate-800">
            <h3 className="font-display font-bold text-sm text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Users className="w-4 h-4 text-violet-600 dark:text-violet-400" />
              2. Stage Roles (Intercollegiate Team)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F19] p-3 space-y-1">
                <div className="font-display font-bold text-xs text-violet-700 dark:text-violet-300">
                  Presenter
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Delivers the 30-second pitch, toggles the Topic Tree, triggers one Pulse off-topic handoff to VoxQ, and demos Replay Voice.
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F19] p-3 space-y-1">
                <div className="font-display font-bold text-xs text-cyan-700 dark:text-cyan-300">
                  File / Backup Operator
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Keeps sample PDF/DOCX ready, switches projector Light Mode if needed, runs Clear Saved Data before a fresh run, and verifies DOCX export.
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F19] p-3 space-y-1">
                <div className="font-display font-bold text-xs text-emerald-700 dark:text-emerald-300">
                  Q&amp;A Guard
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Monitors the Online AI / Fallback status pill, answers grounding &amp; API architecture questions, and explains honest retry/fallback behavior.
                </p>
              </div>
            </div>
          </section>

          {/* 3. Verifying Online AI vs. Fallback */}
          <section className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800">
            <h3 className="font-display font-bold text-sm text-slate-900 dark:text-slate-100">
              3. Verifying Online AI vs. Fallback
            </h3>
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F19] p-3.5">
              <div className="flex items-center gap-2.5">
                <span className="text-xs text-slate-600 dark:text-slate-400">Current status:</span>
                <StatusPill status={globalStatus} compact />
              </div>
              <button
                type="button"
                disabled={probing}
                onClick={handleProbeHealth}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-cyan-500/40 bg-cyan-500/10 text-cyan-800 dark:text-cyan-300 hover:bg-cyan-500/20 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${probing ? 'animate-spin' : ''}`} />
                Test /api/health
              </button>
            </div>
            {probeResult && (
              <p className="text-xs font-mono text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800/70 rounded-lg px-3 py-2">
                {probeResult}
              </p>
            )}
            <ul className="text-xs text-slate-600 dark:text-slate-400 space-y-1.5 list-disc ml-4">
              <li>
                <strong className="text-emerald-700 dark:text-emerald-400">Online AI:</strong> Real HTTP 200 OK streamed response from server-side Gemini.
              </li>
              <li>
                <strong className="text-amber-700 dark:text-amber-400">Retrying:</strong> Exponential backoff in progress on transient 429 / 5xx / timeout errors.
              </li>
              <li>
                <strong className="text-rose-700 dark:text-rose-400">Fallback: &lt;reason&gt;:</strong> Deterministic local extraction shown only after a real failure, never disguised as live AI.
              </li>
            </ul>
          </section>

          {/* 4. 30-Second Judge Architecture Pitch */}
          <section className="space-y-2.5 pt-4 border-t border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display font-bold text-sm text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Mic className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                4. 30-Second Judge Architecture Pitch
              </h3>
              <button
                type="button"
                onClick={handleCopyPitch}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-cyan-500"
              >
                {copiedPitch ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                {copiedPitch ? 'Copied' : 'Copy Pitch'}
              </button>
            </div>
            <blockquote className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F19] p-4 text-xs sm:text-sm leading-relaxed text-slate-800 dark:text-slate-200">
              &ldquo;{PITCH_SCRIPT}&rdquo;
            </blockquote>
          </section>

          {/* 5. Concise Codebase Map */}
          <section className="space-y-2.5 pt-4 border-t border-slate-200 dark:border-slate-800">
            <h3 className="font-display font-bold text-sm text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Code2 className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
              5. Concise Codebase Map
            </h3>
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left text-xs">
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {CODEBASE_MAP.map((row) => (
                    <tr key={row.file} className="bg-white dark:bg-[#0B0F19]/60">
                      <td className="px-3 py-2 font-mono text-[11px] font-semibold text-violet-700 dark:text-cyan-300 whitespace-nowrap align-top">
                        {row.file}
                      </td>
                      <td className="px-3 py-2 text-slate-700 dark:text-slate-300 leading-snug">
                        {row.role}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </aside>
    </div>
  );
}
