export type ThemeMode = 'dark' | 'light';
export type TabId = 'student' | 'professor' | 'voxq';
export type StudyMode = 'cheatsheet' | 'mnemonics' | 'tree' | 'tldr' | 'quiz';

export type AIStatusState = 'online' | 'retrying' | 'fallback';

export interface AIStatus {
  state: AIStatusState;
  label: string;
  reason?: string;
  model?: string;
  updatedAt: number;
}

export interface AttachedImage {
  id: string;
  name: string;
  mimeType: string;
  dataUrl: string;
  sizeBytes: number;
}

export interface UploadedSourceMeta {
  id: string;
  name: string;
  type: 'txt' | 'md' | 'docx' | 'pdf' | 'paste';
  chars: number;
  pages?: number;
  truncated?: boolean;
  warning?: string;
}

export interface CheatSheetSection {
  heading: string;
  bullets: string[];
  keyTerms: string[];
}

export interface MnemonicItem {
  concept: string;
  phrase: string;
  breakdown: string;
  tip: string;
}

export interface TopicTreeNode {
  id: string;
  title: string;
  summary: string;
  tag?: string;
  children?: TopicTreeNode[];
}

export interface QuizQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface StudyPack {
  title: string;
  courseCode: string;
  generatedAt: number;
  sourceLabel: string;
  isFallback: boolean;
  fallbackReason?: string;
  cheatSheet: CheatSheetSection[];
  mnemonics: MnemonicItem[];
  topicTree: TopicTreeNode;
  tldr: string[];
  quiz: QuizQuestion[];
}

export interface QuizState {
  selectedAnswers: Record<string, number>;
  submitted: boolean;
  score: number;
}

export interface CitationSource {
  url: string;
  title?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
  isStreaming?: boolean;
  isFallback?: boolean;
  fallbackReason?: string;
  isOffTopic?: boolean;
  handoffQuestion?: string;
  contextUsed?: boolean;
  citations?: CitationSource[];
  statusLabel?: string;
  searchFallback?: boolean;
  searchFallbackReason?: string;
}

export type CustomPrintPayload =
  | { kind: 'studypack'; pack: StudyPack; mode: StudyMode }
  | { kind: 'markdown'; title: string; subtitle?: string; content: string };

export interface SyllabiQSource {
  id: string;
  title: string;
  content: string;
  enabled: boolean;
  origin: 'upload' | 'paste' | 'student-sync';
  warning?: string;
}

export interface SyllabiQConfig {
  partACount: number;
  partBCount: number;
  difficulty: 'Foundational' | 'Balanced' | 'Challenging';
  focusNotes: string;
  institutionHeader: string;
  examTitle: string;
  duration: string;
}

export interface PartAQuestion {
  number: number;
  question: string;
  answerKey: string;
  sourceTag: string;
  bloomLevel: string;
}

export interface PartBQuestion {
  number: number;
  question: string;
  category: 'Analytical' | 'Comparative' | 'Programming' | 'Design';
  rubricPoints: string[];
  sampleAnswer: string;
  sourceTag: string;
  bloomLevel: string;
  marks: number;
}

export interface SyllabiQOutput {
  paperTitle: string;
  institutionHeader: string;
  courseCode: string;
  duration: string;
  totalMarks: number;
  instructions: string[];
  partA: PartAQuestion[];
  partB: PartBQuestion[];
  generatedAt: number;
  isFallback: boolean;
  fallbackReason?: string;
  sourceNames: string[];
}

export interface PersistedWorkspace {
  version: number;
  theme: ThemeMode;
  activeTab: TabId;
  activeStudyMode: StudyMode;
  courseCode: string;
  notesText: string;
  sourceMetas: UploadedSourceMeta[];
  images: AttachedImage[];
  studyPack: StudyPack | null;
  quizState: QuizState;
  pulseMessages: ChatMessage[];
  voxqMessages: ChatMessage[];
  syllabiQSources: SyllabiQSource[];
  syllabiQConfig: SyllabiQConfig;
  syllabiQOutput: SyllabiQOutput | null;
  voiceAutoRead: boolean;
}
