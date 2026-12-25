import { useEffect, useState, useRef } from 'react';
import {
  BookOpen,
  FileSpreadsheet,
  HelpCircle,
  MessageSquare,
  Moon,
  Sun,
  Trash2,
} from 'lucide-react';
import type { AIStatus, CustomPrintPayload, PersistedWorkspace, TabId } from './types';
import {
  clearWorkspaceStorage,
  createInitialWorkspace,
  loadWorkspace,
  saveWorkspace,
} from './lib/storage';
import { checkServerHealth } from './lib/apiClient';
import { stopSpeech } from './lib/speech';
import { StatusPill } from './components/StatusPill';
import { StudentModeTab } from './components/StudentModeTab';
import { ProfessorModeTab } from './components/ProfessorModeTab';
import { VoxQTab } from './components/VoxQTab';
import { TeamGuideDrawer } from './components/TeamGuideDrawer';
import { CustomPrintSheet } from './components/CustomPrintSheet';

const TABS: Array<{ id: TabId; label: string; shortLabel: string; icon: typeof BookOpen }> = [
  { id: 'student', label: 'Student Mode (NotePulse)', shortLabel: 'NotePulse', icon: BookOpen },
  { id: 'professor', label: 'Professor Mode (SyllabiQ)', shortLabel: 'SyllabiQ', icon: FileSpreadsheet },
  { id: 'voxq', label: 'Ask Your Doubt to VoxQ', shortLabel: 'VoxQ', icon: MessageSquare },
];

export default function App() {
  const [workspace, setWorkspace] = useState<PersistedWorkspace>(() => loadWorkspace());
  const [teamGuideOpen, setTeamGuideOpen] = useState(false);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [pendingVoxqHandoff, setPendingVoxqHandoff] = useState<string | null>(null);
  const [customPrintPayload, setCustomPrintPayload] = useState<CustomPrintPayload | null>(null);

  const [globalStatus, setGlobalStatus] = useState<AIStatus>({
    state: 'online',
    label: 'Online AI',
    updatedAt: Date.now(),
  });
  const [pulseStatus, setPulseStatus] = useState<AIStatus>({
    state: 'online',
    label: 'Online AI',
    updatedAt: Date.now(),
  });
  const [voxqStatus, setVoxqStatus] = useState<AIStatus>({
    state: 'online',
    label: 'Online AI',
    updatedAt: Date.now(),
  });

  const saveTimerRef = useRef<number | null>(null);

  // Sync Tailwind v4 `.dark` class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (workspace.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [workspace.theme]);

  // Debounced crash-safe localStorage persistence
  useEffect(() => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      saveWorkspace(workspace);
    }, 320);
    return () => {
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, [workspace]);

  // Initial honest health probe on boot
  useEffect(() => {
    let cancelled = false;
    void checkServerHealth().then((res) => {
      if (cancelled) return;
      if (!res.ok) {
        const status: AIStatus = {
          state: 'fallback',
          label: `Fallback: ${res.reason || 'Server unreachable'}`,
          reason: res.reason || 'Server unreachable',
          updatedAt: Date.now(),
        };
        setGlobalStatus(status);
        setPulseStatus(status);
        setVoxqStatus(status);
      } else if (!res.apiKeyConfigured) {
        const status: AIStatus = {
          state: 'fallback',
          label: 'Fallback: HTTP 503 GEMINI_API_KEY unset',
          reason: 'HTTP 503 GEMINI_API_KEY not configured on server',
          updatedAt: Date.now(),
        };
        setGlobalStatus(status);
        setPulseStatus(status);
        setVoxqStatus(status);
      } else {
        const status: AIStatus = {
          state: 'online',
          label: 'Online AI',
          model: res.model,
          updatedAt: Date.now(),
        };
        setGlobalStatus(status);
        setPulseStatus(status);
        setVoxqStatus(status);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleToggleTheme = () => {
    setWorkspace((prev) => ({
      ...prev,
      theme: prev.theme === 'dark' ? 'light' : 'dark',
    }));
  };

  const handleClearSavedData = () => {
    stopSpeech();
    clearWorkspaceStorage();
    const fresh = createInitialWorkspace();
    fresh.theme = workspace.theme;
    setWorkspace(fresh);
    setConfirmClearOpen(false);
    setPendingVoxqHandoff(null);
  };

  const handleHandoffToVoxQ = (question: string) => {
    setWorkspace((prev) => ({ ...prev, activeTab: 'voxq' }));
    if (question.trim()) {
      setPendingVoxqHandoff(question.trim());
    }
  };

  useEffect(() => {
    const clearPrint = () => {
      document.documentElement.classList.remove('custom-print-active');
      setCustomPrintPayload(null);
    };
    window.addEventListener('afterprint', clearPrint);
    return () => {
      window.removeEventListener('afterprint', clearPrint);
      document.documentElement.classList.remove('custom-print-active');
    };
  }, []);

  const handleTriggerPrint = (payload: CustomPrintPayload) => {
    setCustomPrintPayload(payload);
    document.documentElement.classList.add('custom-print-active');
    window.requestAnimationFrame(() => {
      window.setTimeout(() => {
        window.print();
      }, 60);
    });
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#0F172A] dark:bg-[#0B0F19] dark:text-[#F1F5F9] transition-colors duration-200">
      <CustomPrintSheet payload={customPrintPayload} />
      <div className="main-workspace-shell flex-1 flex flex-col">
      {/* Top Bar */}
      <header className="no-print sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800/90 bg-white/90 dark:bg-[#0B0F19]/90 backdrop-blur-md">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          {/* Brand Lockup */}
          <div className="flex items-center gap-3 min-w-0">
            <div
              aria-hidden="true"
              className="w-8 h-8 rounded-xl bg-gradient-to-tr from-[#7C3AED] to-[#06B6D4] flex items-center justify-center text-white font-display font-extrabold text-sm shrink-0 shadow-sm"
            >
              N
            </div>
            <div className="min-w-0 leading-tight">
              <div className="font-display font-extrabold text-base sm:text-lg tracking-tight text-slate-900 dark:text-white whitespace-nowrap truncate">
                NotePulse + SyllabiQ
              </div>
              <div className="hidden sm:block text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap truncate">
                Turn course material into clarity.
              </div>
            </div>
          </div>

          {/* Right Controls: Status Pill + Theme Toggle + Clear Data + Team Guide */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden md:flex">
              <StatusPill status={globalStatus} />
            </div>

            <button
              type="button"
              onClick={handleToggleTheme}
              title={workspace.theme === 'dark' ? 'Switch to high-contrast Light mode' : 'Switch to Dark mode'}
              aria-label="Toggle Light or Dark theme"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#111827] text-slate-700 dark:text-slate-200 hover:border-cyan-500 transition-colors whitespace-nowrap shrink-0"
            >
              {workspace.theme === 'dark' ? (
                <>
                  <Sun className="w-3.5 h-3.5 text-amber-400" />
                  <span className="hidden sm:inline">Light</span>
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5 text-violet-600" />
                  <span className="hidden sm:inline">Dark</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setConfirmClearOpen(true)}
              title="Clear all saved workspace data in localStorage"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#111827] text-slate-700 dark:text-slate-200 hover:border-rose-500 hover:text-rose-600 dark:hover:text-rose-400 transition-colors whitespace-nowrap shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">Clear Saved Data</span>
            </button>

            <button
              type="button"
              onClick={() => setTeamGuideOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-gradient-to-r from-[#7C3AED] to-[#06B6D4] hover:opacity-95 transition-opacity whitespace-nowrap shrink-0"
            >
              <HelpCircle className="w-3.5 h-3.5" />
              <span>Team Guide</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Workspace */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-5 space-y-5">
        {/* Exact 3-Tab Navigation Strip */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3">
          <nav
            aria-label="Workspace modes"
            className="flex items-center gap-1.5 p-1 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-100/90 dark:bg-[#111827] overflow-x-auto"
          >
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = workspace.activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setWorkspace((prev) => ({ ...prev, activeTab: tab.id }))}
                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'bg-white dark:bg-[#0B0F19] text-slate-900 dark:text-white shadow-sm ring-1 ring-violet-500/30 dark:ring-cyan-400/40'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isActive ? 'text-violet-600 dark:text-cyan-400' : ''
                    }`}
                  />
                  <span className="hidden sm:inline">{tab.label}</span>
                  <span className="sm:hidden">{tab.shortLabel}</span>
                </button>
              );
            })}
          </nav>

          {/* Compact mobile status pill + synced course indicator */}
          <div className="flex items-center gap-3 text-xs text-slate-600 dark:text-slate-400">
            <div className="md:hidden">
              <StatusPill status={globalStatus} compact />
            </div>
            {workspace.courseCode.trim() && (
              <span className="font-mono text-slate-700 dark:text-slate-300">
                Course: <strong className="text-violet-700 dark:text-cyan-400">{workspace.courseCode}</strong>
              </span>
            )}
          </div>
        </div>

        {/* Active Tab View */}
        {workspace.activeTab === 'student' && (
          <StudentModeTab
            courseCode={workspace.courseCode}
            onCourseCodeChange={(courseCode) => setWorkspace((prev) => ({ ...prev, courseCode }))}
            notesText={workspace.notesText}
            onNotesTextChange={(notesText) => setWorkspace((prev) => ({ ...prev, notesText }))}
            sourceMetas={workspace.sourceMetas}
            onSourceMetasChange={(sourceMetas) => setWorkspace((prev) => ({ ...prev, sourceMetas }))}
            images={workspace.images}
            onImagesChange={(images) => setWorkspace((prev) => ({ ...prev, images }))}
            studyPack={workspace.studyPack}
            onStudyPackChange={(studyPack) => setWorkspace((prev) => ({ ...prev, studyPack }))}
            activeStudyMode={workspace.activeStudyMode}
            onActiveStudyModeChange={(activeStudyMode) =>
              setWorkspace((prev) => ({ ...prev, activeStudyMode }))
            }
            quizState={workspace.quizState}
            onQuizStateChange={(quizState) => setWorkspace((prev) => ({ ...prev, quizState }))}
            pulseMessages={workspace.pulseMessages}
            onPulseMessagesChange={(updater) =>
              setWorkspace((prev) => ({
                ...prev,
                pulseMessages: typeof updater === 'function' ? updater(prev.pulseMessages) : updater,
              }))
            }
            pulseStatus={pulseStatus}
            onPulseStatusChange={setPulseStatus}
            globalStatus={globalStatus}
            onGlobalStatusChange={setGlobalStatus}
            voiceAutoRead={workspace.voiceAutoRead}
            onVoiceAutoReadChange={(voiceAutoRead) =>
              setWorkspace((prev) => ({ ...prev, voiceAutoRead }))
            }
            onHandoffToVoxQ={handleHandoffToVoxQ}
            onTriggerPrint={handleTriggerPrint}
          />
        )}

        {workspace.activeTab === 'professor' && (
          <ProfessorModeTab
            courseCode={workspace.courseCode}
            onCourseCodeChange={(courseCode) => setWorkspace((prev) => ({ ...prev, courseCode }))}
            studentNotesText={workspace.notesText}
            sources={workspace.syllabiQSources}
            onSourcesChange={(syllabiQSources) =>
              setWorkspace((prev) => ({ ...prev, syllabiQSources }))
            }
            config={workspace.syllabiQConfig}
            onConfigChange={(syllabiQConfig) => setWorkspace((prev) => ({ ...prev, syllabiQConfig }))}
            output={workspace.syllabiQOutput}
            onOutputChange={(syllabiQOutput) => setWorkspace((prev) => ({ ...prev, syllabiQOutput }))}
            onGlobalStatusChange={setGlobalStatus}
          />
        )}

        {workspace.activeTab === 'voxq' && (
          <VoxQTab
            courseCode={workspace.courseCode}
            notesText={workspace.notesText}
            images={workspace.images}
            voxqMessages={workspace.voxqMessages}
            onVoxqMessagesChange={(updater) =>
              setWorkspace((prev) => ({
                ...prev,
                voxqMessages: typeof updater === 'function' ? updater(prev.voxqMessages) : updater,
              }))
            }
            voxqStatus={voxqStatus}
            onVoxqStatusChange={setVoxqStatus}
            onGlobalStatusChange={setGlobalStatus}
            voiceAutoRead={workspace.voiceAutoRead}
            onVoiceAutoReadChange={(voiceAutoRead) =>
              setWorkspace((prev) => ({ ...prev, voiceAutoRead }))
            }
            pendingHandoff={pendingVoxqHandoff}
            onClearPendingHandoff={() => setPendingVoxqHandoff(null)}
            onTriggerPrint={handleTriggerPrint}
          />
        )}
      </main>

      {/* Quiet Footer */}
      <footer className="no-print border-t border-slate-200 dark:border-slate-800/80 mt-8">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span>NotePulse + SyllabiQ · Zero-login local session persistence</span>
          <span>Built for AI-mind &apos;26</span>
        </div>
      </footer>

      {/* Team Guide Drawer */}
      <TeamGuideDrawer
        open={teamGuideOpen}
        onClose={() => setTeamGuideOpen(false)}
        globalStatus={globalStatus}
      />

      {/* In-App Confirmation Modal for Clear Saved Data */}
      {confirmClearOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm clear saved data"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] p-6 space-y-4 shadow-2xl">
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
              Clear Saved Data?
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              This will permanently remove your attached notes, Study Pack, quiz progress, SyllabiQ sources/output, and Pulse &amp; VoxQ chat history from this browser&apos;s localStorage. Your Light/Dark theme preference will be kept.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmClearOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleClearSavedData}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500"
              >
                Clear Everything
              </button>
            </div>
          </div>
        </div>
      )}
      </div>
    </div>
  );
}
