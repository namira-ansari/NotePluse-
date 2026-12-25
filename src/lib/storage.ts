import type { PersistedWorkspace, SyllabiQConfig } from '../types';

const STORAGE_KEY = 'notepulse_syllabiq_workspace_v1';
const STORAGE_VERSION = 1;

export const DEFAULT_SYLLABIQ_CONFIG: SyllabiQConfig = {
  partACount: 5,
  partBCount: 4,
  difficulty: 'Balanced',
  focusNotes: '',
  institutionHeader: 'Department of Computer Science & Engineering',
  examTitle: 'Internal Assessment Question Paper',
  duration: '90 Minutes',
};

export function createInitialWorkspace(): PersistedWorkspace {
  return {
    version: STORAGE_VERSION,
    theme: 'dark',
    activeTab: 'student',
    activeStudyMode: 'cheatsheet',
    courseCode: '',
    notesText: '',
    sourceMetas: [],
    images: [],
    studyPack: null,
    quizState: {
      selectedAnswers: {},
      submitted: false,
      score: 0,
    },
    pulseMessages: [],
    voxqMessages: [],
    syllabiQSources: [],
    syllabiQConfig: DEFAULT_SYLLABIQ_CONFIG,
    syllabiQOutput: null,
    voiceAutoRead: false,
  };
}

export function loadWorkspace(): PersistedWorkspace {
  const fallback = createInitialWorkspace();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<PersistedWorkspace>;
    if (!parsed || typeof parsed !== 'object') return fallback;

    return {
      version: STORAGE_VERSION,
      theme: parsed.theme === 'light' ? 'light' : 'dark',
      activeTab:
        parsed.activeTab === 'professor' || parsed.activeTab === 'voxq'
          ? parsed.activeTab
          : 'student',
      activeStudyMode:
        parsed.activeStudyMode === 'mnemonics' ||
        parsed.activeStudyMode === 'tree' ||
        parsed.activeStudyMode === 'tldr' ||
        parsed.activeStudyMode === 'quiz'
          ? parsed.activeStudyMode
          : 'cheatsheet',
      courseCode: typeof parsed.courseCode === 'string' ? parsed.courseCode : '',
      notesText: typeof parsed.notesText === 'string' ? parsed.notesText : '',
      sourceMetas: Array.isArray(parsed.sourceMetas) ? parsed.sourceMetas : [],
      images: Array.isArray(parsed.images) ? parsed.images : [],
      studyPack: parsed.studyPack && typeof parsed.studyPack === 'object' ? parsed.studyPack : null,
      quizState:
        parsed.quizState && typeof parsed.quizState === 'object'
          ? {
              selectedAnswers: parsed.quizState.selectedAnswers || {},
              submitted: Boolean(parsed.quizState.submitted),
              score: Number(parsed.quizState.score) || 0,
            }
          : fallback.quizState,
      pulseMessages: Array.isArray(parsed.pulseMessages)
        ? parsed.pulseMessages.map((m) => ({ ...m, isStreaming: false }))
        : [],
      voxqMessages: Array.isArray(parsed.voxqMessages)
        ? parsed.voxqMessages.map((m) => ({ ...m, isStreaming: false }))
        : [],
      syllabiQSources: Array.isArray(parsed.syllabiQSources) ? parsed.syllabiQSources : [],
      syllabiQConfig:
        parsed.syllabiQConfig && typeof parsed.syllabiQConfig === 'object'
          ? { ...DEFAULT_SYLLABIQ_CONFIG, ...parsed.syllabiQConfig }
          : DEFAULT_SYLLABIQ_CONFIG,
      syllabiQOutput:
        parsed.syllabiQOutput && typeof parsed.syllabiQOutput === 'object'
          ? parsed.syllabiQOutput
          : null,
      voiceAutoRead: Boolean(parsed.voiceAutoRead),
    };
  } catch {
    return fallback;
  }
}

export function saveWorkspace(state: PersistedWorkspace): void {
  try {
    const cleanState: PersistedWorkspace = {
      ...state,
      pulseMessages: state.pulseMessages.slice(-40).map((m) => ({ ...m, isStreaming: false })),
      voxqMessages: state.voxqMessages.slice(-40).map((m) => ({ ...m, isStreaming: false })),
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cleanState));
  } catch {
    // Quota recovery: persist everything except heavy image data URLs
    try {
      const compactState: PersistedWorkspace = {
        ...state,
        images: [],
        pulseMessages: state.pulseMessages.slice(-25).map((m) => ({ ...m, isStreaming: false })),
        voxqMessages: state.voxqMessages.slice(-25).map((m) => ({ ...m, isStreaming: false })),
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(compactState));
    } catch {
      // Final safety catch if storage is completely unavailable
    }
  }
}

export function clearWorkspaceStorage(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage clear errors in private browsing
  }
}
