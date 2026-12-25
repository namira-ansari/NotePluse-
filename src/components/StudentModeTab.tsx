import { useRef, useState, useMemo, useEffect, type ChangeEvent } from 'react';
import {
  ArrowRight,
  BookOpen,
  Brain,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  FileText,
  GitFork,
  Globe,
  Image as ImageIcon,
  Layers,
  ListChecks,
  Loader2,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
  AlertCircle,
} from 'lucide-react';
import type {
  AIStatus,
  AttachedImage,
  ChatMessage,
  CustomPrintPayload,
  QuizState,
  StudyMode,
  StudyPack,
  UploadedSourceMeta,
} from '../types';
import { estimateReadingTimeSaved, ingestUploadedFile, MAX_IMAGES_ATTACHED } from '../lib/ingestion';
import { extractDynamicPulsePrompts, SAMPLE_COURSE_CODE, SAMPLE_NOTES_TEXT } from '../lib/sampleData';
import { requestStudyPack, streamAssistantReply } from '../lib/apiClient';
import { buildFallbackPulseReply, buildFallbackStudyPack } from '../lib/fallbacks';
import {
  downloadMarkdownDocx,
  downloadStudyPackDocx,
  formatStudyPackModeText,
} from '../lib/exportContent';
import { isSpeechSupported, speakText, stopSpeech } from '../lib/speech';
import { ExportActionBar } from './ExportActionBar';
import { HeadsetBotAvatar } from './HeadsetBotAvatar';
import { MarkdownText } from './MarkdownText';
import { StatusPill } from './StatusPill';
import { VisualTopicTree } from './VisualTopicTree';

interface StudentModeTabProps {
  courseCode: string;
  onCourseCodeChange: (code: string) => void;
  notesText: string;
  onNotesTextChange: (text: string) => void;
  sourceMetas: UploadedSourceMeta[];
  onSourceMetasChange: (metas: UploadedSourceMeta[]) => void;
  images: AttachedImage[];
  onImagesChange: (imgs: AttachedImage[]) => void;
  studyPack: StudyPack | null;
  onStudyPackChange: (pack: StudyPack | null) => void;
  activeStudyMode: StudyMode;
  onActiveStudyModeChange: (mode: StudyMode) => void;
  quizState: QuizState;
  onQuizStateChange: (state: QuizState) => void;
  pulseMessages: ChatMessage[];
  onPulseMessagesChange: (updater: ChatMessage[] | ((prev: ChatMessage[]) => ChatMessage[])) => void;
  pulseStatus: AIStatus;
  onPulseStatusChange: (status: AIStatus) => void;
  globalStatus: AIStatus;
  onGlobalStatusChange: (status: AIStatus) => void;
  voiceAutoRead: boolean;
  onVoiceAutoReadChange: (val: boolean) => void;
  onHandoffToVoxQ: (question: string) => void;
  onTriggerPrint: (payload: CustomPrintPayload) => void;
}

const STUDY_MODES: Array<{ id: StudyMode; label: string; icon: typeof BookOpen }> = [
  { id: 'cheatsheet', label: 'Cheat Sheet', icon: BookOpen },
  { id: 'mnemonics', label: 'Mnemonics', icon: Brain },
  { id: 'tree', label: 'Topic Tree', icon: GitFork },
  { id: 'tldr', label: 'TL;DR', icon: Layers },
  { id: 'quiz', label: 'MCQ Quiz', icon: ListChecks },
];

export function StudentModeTab({
  courseCode,
  onCourseCodeChange,
  notesText,
  onNotesTextChange,
  sourceMetas,
  onSourceMetasChange,
  images,
  onImagesChange,
  studyPack,
  onStudyPackChange,
  activeStudyMode,
  onActiveStudyModeChange,
  quizState,
  onQuizStateChange,
  pulseMessages,
  onPulseMessagesChange,
  pulseStatus,
  onPulseStatusChange,
  onGlobalStatusChange,
  voiceAutoRead,
  onVoiceAutoReadChange,
  onHandoffToVoxQ,
  onTriggerPrint,
}: StudentModeTabProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pulseEndRef = useRef<HTMLDivElement | null>(null);
  const pulseAbortRef = useRef<AbortController | null>(null);

  const [ingesting, setIngesting] = useState(false);
  const [ingestError, setIngestError] = useState<string | null>(null);
  const [generatingPack, setGeneratingPack] = useState(false);
  const [copiedCheat, setCopiedCheat] = useState(false);

  // Pulse states
  const [pulseInput, setPulseInput] = useState('');
  const [pulseStreaming, setPulseStreaming] = useState(false);
  const [pulseWebSearch, setPulseWebSearch] = useState(false);
  const [pulseSpeakingId, setPulseSpeakingId] = useState<string | null>(null);
  const [speechNotice, setSpeechNotice] = useState<string | null>(null);

  const readingStats = useMemo(
    () => estimateReadingTimeSaved(notesText, Boolean(studyPack)),
    [notesText, studyPack]
  );

  const quickPrompts = useMemo(
    () => extractDynamicPulsePrompts(notesText),
    [notesText]
  );

  useEffect(() => {
    pulseEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [pulseMessages.length]);

  useEffect(() => {
    return () => {
      pulseAbortRef.current?.abort();
    };
  }, []);

  const handleLoadSample = () => {
    setIngestError(null);
    onCourseCodeChange(SAMPLE_COURSE_CODE);
    onNotesTextChange(SAMPLE_NOTES_TEXT);
    onSourceMetasChange([
      {
        id: 'sample-preset',
        name: 'AVR Microcontrollers & Data Structures.md',
        type: 'md',
        chars: SAMPLE_NOTES_TEXT.length,
      },
    ]);
  };

  const handleFilesSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    setIngestError(null);
    setIngesting(true);
    try {
      let nextText = notesText;
      const nextMetas = [...sourceMetas];
      const nextImages = [...images];

      for (const file of files) {
        const result = await ingestUploadedFile(file);
        if (result.kind === 'image' && result.image) {
          if (nextImages.length >= MAX_IMAGES_ATTACHED) {
            setIngestError(`Maximum ${MAX_IMAGES_ATTACHED} images attached at once to keep requests fast.`);
            continue;
          }
          nextImages.push(result.image);
        } else if (result.kind === 'text' && result.meta) {
          const addition = result.text || '';
          if (addition) {
            const sep = nextText.trim() ? `\n\n--- ${result.meta.name} ---\n\n` : '';
            nextText = `${nextText}${sep}${addition}`.slice(0, 42000);
          }
          nextMetas.push(result.meta);
        }
      }

      onNotesTextChange(nextText);
      onSourceMetasChange(nextMetas);
      onImagesChange(nextImages);
    } catch (err) {
      setIngestError(err instanceof Error ? err.message : 'Failed to extract file content.');
    } finally {
      setIngesting(false);
    }
  };

  const handleRemoveImage = (id: string) => {
    onImagesChange(images.filter((i) => i.id !== id));
  };

  const handleGenerateStudyPack = async () => {
    if (!notesText.trim() && images.length === 0) {
      setIngestError('Attach a file, attach an image, or click "Load Sample Notes" first.');
      return;
    }
    setIngestError(null);
    setGeneratingPack(true);

    onGlobalStatusChange({
      state: 'online',
      label: 'Online AI',
      updatedAt: Date.now(),
    });

    const result = await requestStudyPack({
      courseCode: courseCode.trim() || 'COURSE-101',
      notesText,
      images,
      onRetrying: (attempt, reason) => {
        onGlobalStatusChange({
          state: 'retrying',
          label: `Retrying (${attempt})`,
          reason,
          updatedAt: Date.now(),
        });
      },
    });

    if (result.ok) {
      onStudyPackChange(result.data);
      onQuizStateChange({ selectedAnswers: {}, submitted: false, score: 0 });
      onGlobalStatusChange({
        state: 'online',
        label: 'Online AI',
        model: result.model,
        updatedAt: Date.now(),
      });
    } else {
      const fbLabel = `Fallback: ${result.reason}`;
      onGlobalStatusChange({
        state: 'fallback',
        label: fbLabel,
        reason: result.reason,
        updatedAt: Date.now(),
      });
      onStudyPackChange(buildFallbackStudyPack(notesText, courseCode.trim() || 'COURSE-101', result.reason));
      onQuizStateChange({ selectedAnswers: {}, submitted: false, score: 0 });
    }

    setGeneratingPack(false);
  };

  const handleCopyCheatSheet = async () => {
    if (!studyPack) return;
    const text = studyPack.cheatSheet
      .map(
        (s) =>
          `## ${s.heading}\n${s.bullets.map((b) => `- ${b}`).join('\n')}\nKey terms: ${s.keyTerms.join(', ')}`
      )
      .join('\n\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCheat(true);
      setTimeout(() => setCopiedCheat(false), 1800);
    } catch {
      // Clipboard blocked in sandbox fallback
    }
  };

  const handleSelectOption = (questionId: string, optionIdx: number) => {
    if (quizState.submitted) return;
    onQuizStateChange({
      ...quizState,
      selectedAnswers: { ...quizState.selectedAnswers, [questionId]: optionIdx },
    });
  };

  const handleSubmitQuiz = () => {
    if (!studyPack) return;
    let score = 0;
    studyPack.quiz.forEach((q) => {
      if (quizState.selectedAnswers[q.id] === q.correctIndex) score++;
    });
    onQuizStateChange({
      ...quizState,
      submitted: true,
      score,
    });
  };

  const handleResetQuiz = () => {
    onQuizStateChange({ selectedAnswers: {}, submitted: false, score: 0 });
  };

  const speakMessage = (msgId: string, text: string) => {
    if (!isSpeechSupported()) {
      setSpeechNotice('Voice replay is not supported in this browser.');
      setTimeout(() => setSpeechNotice(null), 3000);
      return;
    }
    if (pulseSpeakingId === msgId) {
      stopSpeech();
      setPulseSpeakingId(null);
      return;
    }
    setPulseSpeakingId(msgId);
    speakText(text, {
      onStart: () => setPulseSpeakingId(msgId),
      onEnd: () => setPulseSpeakingId(null),
      onError: () => setPulseSpeakingId(null),
    });
  };

  const handleStopPulse = () => {
    pulseAbortRef.current?.abort();
    stopSpeech();
    setPulseStreaming(false);
    setPulseSpeakingId(null);
    onPulseMessagesChange((prev) => prev.map((m) => ({ ...m, isStreaming: false })));
  };

  const handleAskPulse = async (overrideQuestion?: string) => {
    const q = (overrideQuestion ?? pulseInput).trim();
    if (!q || pulseStreaming) return;

    pulseAbortRef.current?.abort();
    const controller = new AbortController();
    pulseAbortRef.current = controller;

    stopSpeech();
    setPulseSpeakingId(null);
    setPulseInput('');

    const userMsg: ChatMessage = {
      id: `pu_${Date.now()}`,
      role: 'user',
      content: q,
      timestamp: Date.now(),
    };
    const assistantId = `pa_${Date.now() + 1}`;
    const placeholder: ChatMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      timestamp: Date.now(),
      isStreaming: true,
      handoffQuestion: q,
    };

    const historySnapshot = pulseMessages.slice(-6);
    onPulseMessagesChange((prev) => [...prev, userMsg, placeholder]);
    setPulseStreaming(true);

    let accumulated = '';

    await streamAssistantReply(
      '/api/pulse/stream',
      {
        question: q,
        courseCode: courseCode.trim() || 'COURSE-101',
        notesText,
        images,
        history: historySnapshot,
        webSearch: pulseWebSearch,
      },
      {
        onMeta: (meta) => {
          onPulseStatusChange({
            state: 'online',
            label: 'Online AI',
            model: meta.model,
            updatedAt: Date.now(),
          });
          onGlobalStatusChange({
            state: 'online',
            label: 'Online AI',
            model: meta.model,
            updatedAt: Date.now(),
          });
          if (meta.searchFallback) {
            onPulseMessagesChange((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? {
                      ...m,
                      searchFallback: true,
                      searchFallbackReason: meta.searchFallbackReason,
                    }
                  : m
              )
            );
          }
        },
        onRetry: (attempt, reason) => {
          onPulseStatusChange({
            state: 'retrying',
            label: `Retrying (${attempt})`,
            reason,
            updatedAt: Date.now(),
          });
        },
        onDelta: (chunk) => {
          accumulated += chunk;
          const isOff = accumulated.trimStart().toLowerCase().startsWith('outside attached course material:');
          onPulseMessagesChange((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? { ...m, content: accumulated, isStreaming: true, isOffTopic: isOff }
                : m
            )
          );
        },
        onCitations: (sources) => {
          onPulseMessagesChange((prev) =>
            prev.map((m) => (m.id === assistantId ? { ...m, citations: sources } : m))
          );
        },
        onDone: () => {
          const isOff = accumulated.trimStart().toLowerCase().startsWith('outside attached course material:');
          setPulseStreaming(false);
          onPulseMessagesChange((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? { ...m, isStreaming: false, isOffTopic: isOff, statusLabel: 'Online AI' }
                : m
            )
          );
          if (voiceAutoRead && accumulated.trim()) {
            speakMessage(assistantId, accumulated);
          }
        },
        onError: (_status, reason) => {
          const fb = buildFallbackPulseReply(q, notesText);
          const label = `Fallback: ${reason}`;
          setPulseStreaming(false);
          onPulseStatusChange({ state: 'fallback', label, reason, updatedAt: Date.now() });
          onGlobalStatusChange({ state: 'fallback', label, reason, updatedAt: Date.now() });
          onPulseMessagesChange((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? {
                    ...m,
                    content: fb.content,
                    isStreaming: false,
                    isFallback: true,
                    fallbackReason: reason,
                    isOffTopic: fb.isOffTopic,
                    handoffQuestion: q,
                    statusLabel: label,
                  }
                : m
            )
          );
          if (voiceAutoRead) {
            speakMessage(assistantId, fb.content);
          }
        },
      },
      controller.signal
    );
  };

  const pulseAvatarActive = pulseStreaming || Boolean(pulseSpeakingId);

  return (
    <div className="space-y-6">
      {/* Ingestion Workspace Card */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
              Course Material Ingestion
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              Extract .txt, .md, .docx, chunked .pdf, or attach slide images directly in your browser.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {/* Reading Time Saved Badge */}
            {readingStats.wordCount > 0 && (
              <div
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-emerald-600/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 text-xs font-medium tabular-nums whitespace-nowrap shrink-0"
                title={`Raw notes: ~${readingStats.rawMinutes} min (${readingStats.wordCount.toLocaleString()} words) vs distilled Study Pack: ~${readingStats.packMinutes} min`}
              >
                <Clock className="w-3.5 h-3.5 shrink-0" />
                <span>
                  Saves ~{readingStats.savedMinutes} min
                </span>
                <span className="opacity-70">({readingStats.rawMinutes}m → {readingStats.packMinutes}m)</span>
              </div>
            )}

            <button
              type="button"
              onClick={handleLoadSample}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-violet-500/40 bg-violet-500/10 text-violet-800 dark:text-violet-300 hover:bg-violet-500/20 transition-colors whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Load Sample Notes
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-3 space-y-3">
            <div>
              <label
                htmlFor="course-code-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Course Code (Synced)
              </label>
              <input
                id="course-code-input"
                type="text"
                value={courseCode}
                onChange={(e) => onCourseCodeChange(e.target.value)}
                placeholder="e.g. EC-304 / CS-302"
                className="w-full px-3 py-2 rounded-lg text-sm font-mono border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
              />
            </div>

            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".txt,.md,.docx,.pdf,image/png,image/jpeg,image/webp,image/gif"
              onChange={handleFilesSelected}
              className="hidden"
            />
            <button
              type="button"
              disabled={ingesting}
              onClick={() => fileInputRef.current?.click()}
              className="w-full flex flex-col items-center justify-center gap-1.5 px-4 py-5 rounded-xl border border-dashed border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-[#0B0F19]/60 hover:border-violet-500 dark:hover:border-cyan-400 text-slate-700 dark:text-slate-300 transition-colors disabled:opacity-60"
            >
              {ingesting ? (
                <Loader2 className="w-5 h-5 animate-spin text-cyan-500" />
              ) : (
                <Upload className="w-5 h-5 text-violet-600 dark:text-cyan-400" />
              )}
              <span className="text-xs font-semibold">
                {ingesting ? 'Extracting document...' : 'Upload Notes or Slides'}
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                .txt · .md · .docx · .pdf · images
              </span>
            </button>

            <button
              type="button"
              disabled={generatingPack || (!notesText.trim() && images.length === 0)}
              onClick={handleGenerateStudyPack}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-[#7C3AED] to-[#06B6D4] hover:opacity-95 disabled:opacity-45 disabled:cursor-not-allowed transition-opacity"
            >
              {generatingPack ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Generating Study Pack...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  Generate Study Pack
                </>
              )}
            </button>
          </div>

          <div className="lg:col-span-9 space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
              <label htmlFor="student-notes-textarea" className="font-medium text-slate-700 dark:text-slate-300">
                Extracted / Pasted Course Notes
              </label>
              <span className="font-mono tabular-nums">
                {readingStats.wordCount.toLocaleString()} words · {notesText.length.toLocaleString()} chars
              </span>
            </div>
            <textarea
              id="student-notes-textarea"
              value={notesText}
              onChange={(e) => onNotesTextChange(e.target.value)}
              rows={7}
              placeholder="Paste lecture notes, syllabus topics, or upload a .pdf / .docx / .md / .txt file — or click Load Sample Notes for AVR Microcontrollers & Data Structures."
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19] px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-500/50 resize-y"
            />

            {ingestError && (
              <div className="flex items-center gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-800 dark:text-rose-200">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{ingestError}</span>
              </div>
            )}

            {/* Uploaded file meta & warnings */}
            {sourceMetas.length > 0 && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
                {sourceMetas.map((meta) => (
                  <span key={meta.id} className="inline-flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400 shrink-0" />
                    <span className="truncate max-w-[240px]">{meta.name}</span>
                    {meta.pages ? <span className="font-mono">({meta.pages}p)</span> : null}
                    {meta.warning && (
                      <span className="text-amber-700 dark:text-amber-300 font-medium">· {meta.warning}</span>
                    )}
                    <button
                      type="button"
                      onClick={() => onSourceMetasChange(sourceMetas.filter((m) => m.id !== meta.id))}
                      aria-label={`Remove ${meta.name}`}
                      className="text-slate-400 hover:text-rose-500"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}

            {/* Image Thumbnails */}
            {images.length > 0 && (
              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                {images.map((img) => (
                  <div
                    key={img.id}
                    className="relative group w-20 h-16 rounded-lg overflow-hidden border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800"
                  >
                    <img
                      src={img.dataUrl}
                      alt={img.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => handleRemoveImage(img.id)}
                      aria-label={`Remove image ${img.name}`}
                      className="absolute top-1 right-1 w-5 h-5 rounded-full bg-slate-900/80 text-white flex items-center justify-center opacity-90 hover:bg-rose-600 transition-colors"
                    >
                      <X className="w-3 h-3" />
                    </button>
                    <div className="absolute inset-x-0 bottom-0 bg-black/65 px-1 py-0.5 text-[9px] text-white truncate flex items-center gap-1">
                      <ImageIcon className="w-2.5 h-2.5 shrink-0" />
                      <span className="truncate">{img.name}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Main Split: Study Pack (Left 7 cols) + Grounded Tutor Pulse (Right 5 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Study Pack Panel */}
        <section className="xl:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
          {/* 5 Mode Segmented Bar */}
          <div className="border-b border-slate-200 dark:border-slate-800 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#0B0F19] overflow-x-auto">
              {STUDY_MODES.map((m) => {
                const Icon = m.icon;
                const active = activeStudyMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onActiveStudyModeChange(m.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    <Icon className={`w-3.5 h-3.5 ${active ? 'text-violet-600 dark:text-cyan-400' : ''}`} />
                    {m.label}
                  </button>
                );
              })}
            </div>

            {studyPack && (
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-[230px]">
                  {studyPack.isFallback ? (
                    <span className="text-rose-700 dark:text-rose-300 font-medium">
                      Fallback: {studyPack.fallbackReason}
                    </span>
                  ) : (
                    <span>{studyPack.sourceLabel}</span>
                  )}
                </div>
                <ExportActionBar
                  compact
                  onCopy={() => navigator.clipboard.writeText(formatStudyPackModeText(studyPack, activeStudyMode))}
                  onDownloadDocx={() => downloadStudyPackDocx(studyPack, activeStudyMode)}
                  onDownloadPdf={() =>
                    onTriggerPrint({ kind: 'studypack', pack: studyPack, mode: activeStudyMode })
                  }
                />
              </div>
            )}
          </div>

          <div className="p-5 min-h-[420px]">
            {!studyPack ? (
              <div className="h-[360px] flex flex-col items-center justify-center text-center px-6 space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-[#7C3AED]/15 to-[#06B6D4]/15 border border-violet-500/25 flex items-center justify-center">
                  <BookOpen className="w-6 h-6 text-violet-600 dark:text-cyan-400" />
                </div>
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                  Your 5-Mode Study Pack awaits
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md">
                  Upload course notes or click <strong>Load Sample Notes</strong> above, then press{' '}
                  <strong>Generate Study Pack</strong> for a Cheat Sheet, Mnemonics, Interactive Visual Topic Tree, TL;DR Summary, and 5-question MCQ Quiz.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
                  <div>
                    <div className="text-xs font-mono text-violet-700 dark:text-cyan-400">
                      {studyPack.courseCode}
                    </div>
                    <h3 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
                      {studyPack.title}
                    </h3>
                  </div>

                  {activeStudyMode === 'cheatsheet' && (
                    <button
                      type="button"
                      onClick={handleCopyCheatSheet}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-cyan-500 whitespace-nowrap shrink-0"
                    >
                      {copiedCheat ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedCheat ? 'Copied' : 'Copy Sheet'}
                    </button>
                  )}
                </div>

                {/* Mode 1: Cheat Sheet */}
                {activeStudyMode === 'cheatsheet' && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {studyPack.cheatSheet.map((sec, idx) => (
                      <div
                        key={idx}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B0F19]/60 p-4 space-y-2.5"
                      >
                        <h4 className="font-display font-bold text-sm text-slate-900 dark:text-slate-100">
                          {sec.heading}
                        </h4>
                        <ul className="space-y-1.5 text-xs leading-relaxed text-slate-700 dark:text-slate-300 list-disc ml-4">
                          {sec.bullets.map((b, bIdx) => (
                            <li key={bIdx}>{b}</li>
                          ))}
                        </ul>
                        {sec.keyTerms.length > 0 && (
                          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                            {sec.keyTerms.join(' · ')}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {/* Mode 2: Mnemonics */}
                {activeStudyMode === 'mnemonics' && (
                  <div className="space-y-3">
                    {studyPack.mnemonics.map((m, idx) => (
                      <div
                        key={idx}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B0F19]/60 p-4 space-y-1.5"
                      >
                        <div className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                          {m.concept}
                        </div>
                        <div className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                          {m.phrase}
                        </div>
                        <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                          {m.breakdown}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 italic pt-1">
                          Recall tip: {m.tip}
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                {/* Mode 3: Interactive Visual Topic Tree */}
                {activeStudyMode === 'tree' && <VisualTopicTree root={studyPack.topicTree} />}

                {/* Mode 4: TL;DR Summary */}
                {activeStudyMode === 'tldr' && (
                  <div className="space-y-3">
                    <div className="text-xs text-slate-600 dark:text-slate-400">
                      High-yield revision summary ({studyPack.tldr.length} core takeaways):
                    </div>
                    <ol className="space-y-2.5">
                      {studyPack.tldr.map((bullet, idx) => (
                        <li
                          key={idx}
                          className="flex items-start gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B0F19]/60 p-3.5"
                        >
                          <span className="w-6 h-6 rounded-lg bg-gradient-to-tr from-[#7C3AED] to-[#06B6D4] text-white font-mono text-xs font-bold flex items-center justify-center shrink-0 tabular-nums">
                            {idx + 1}
                          </span>
                          <span className="text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                            {bullet}
                          </span>
                        </li>
                      ))}
                    </ol>
                  </div>
                )}

                {/* Mode 5: 5-Question MCQ Quiz */}
                {activeStudyMode === 'quiz' && (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
                      <div className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                        {quizState.submitted ? (
                          <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                            Final Score: {quizState.score} / {studyPack.quiz.length}
                          </span>
                        ) : (
                          <span>
                            Answered {Object.keys(quizState.selectedAnswers).length} of {studyPack.quiz.length}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        {quizState.submitted ? (
                          <button
                            type="button"
                            onClick={handleResetQuiz}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-cyan-500"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            Retake Quiz
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={Object.keys(quizState.selectedAnswers).length < studyPack.quiz.length}
                            onClick={handleSubmitQuiz}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Grade Quiz
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="space-y-4">
                      {studyPack.quiz.map((q, qIdx) => {
                        const chosen = quizState.selectedAnswers[q.id];
                        return (
                          <div
                            key={q.id}
                            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-[#0B0F19]/50 p-4 space-y-3"
                          >
                            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                              <span className="font-mono text-violet-700 dark:text-cyan-400 mr-2">
                                Q{qIdx + 1}.
                              </span>
                              {q.question}
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              {q.options.map((opt, optIdx) => {
                                const isChosen = chosen === optIdx;
                                const isCorrect = optIdx === q.correctIndex;
                                let style =
                                  'border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] text-slate-800 dark:text-slate-200 hover:border-cyan-500';
                                if (quizState.submitted) {
                                  if (isCorrect) {
                                    style =
                                      'border-emerald-600 bg-emerald-500/15 text-emerald-900 dark:text-emerald-200 font-semibold';
                                  } else if (isChosen && !isCorrect) {
                                    style =
                                      'border-rose-500 bg-rose-500/15 text-rose-900 dark:text-rose-200';
                                  }
                                } else if (isChosen) {
                                  style =
                                    'border-violet-600 dark:border-cyan-400 bg-violet-500/10 dark:bg-cyan-500/15 text-slate-900 dark:text-white font-medium';
                                }

                                return (
                                  <button
                                    key={optIdx}
                                    type="button"
                                    disabled={quizState.submitted}
                                    onClick={() => handleSelectOption(q.id, optIdx)}
                                    className={`text-left px-3 py-2 rounded-lg border text-xs leading-snug transition-colors ${style}`}
                                  >
                                    <span className="font-mono mr-1.5 opacity-70">
                                      {String.fromCharCode(65 + optIdx)}.
                                    </span>
                                    {opt}
                                  </button>
                                );
                              })}
                            </div>
                            {quizState.submitted && (
                              <div className="text-xs leading-relaxed text-slate-700 dark:text-slate-300 pt-2 border-t border-slate-200 dark:border-slate-800">
                                <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                                  Explanation:{' '}
                                </span>
                                {q.explanation}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>

        {/* Grounded Tutor "Pulse" Panel */}
        <section className="xl:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] flex flex-col xl:sticky xl:top-20 overflow-hidden max-h-[760px]">
          {/* Header with Headset-Bot Avatar */}
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <HeadsetBotAvatar persona="pulse" active={pulseAvatarActive} size="sm" />
              <div className="min-w-0">
                <div className="font-display font-bold text-sm text-slate-900 dark:text-slate-100 leading-tight">
                  Pulse Tutor
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {pulseStreaming
                    ? 'Streaming grounded answer...'
                    : pulseSpeakingId
                    ? 'Speaking aloud...'
                    : 'Grounded in attached topic'}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <StatusPill status={pulseStatus} compact />
              {pulseMessages.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    handleStopPulse();
                    onPulseMessagesChange([]);
                  }}
                  title="Clear Pulse chat"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Required Grounding Banner */}
          <div className="px-4 py-2 bg-emerald-500/10 border-b border-emerald-600/20 text-xs text-emerald-900 dark:text-emerald-200 flex items-center justify-between gap-2">
            <span>
              This tutor only answers from the attached topic. If you have any other doubt, ask{' '}
              <button
                type="button"
                onClick={() => onHandoffToVoxQ(pulseInput)}
                className="underline font-semibold hover:text-cyan-700 dark:hover:text-cyan-300"
              >
                VoxQ (Tab 3)
              </button>
              .
            </span>
          </div>

          {/* Controls row */}
          <div className="px-4 py-2 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70 dark:bg-[#0B0F19]/50">
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={pulseWebSearch}
                onChange={(e) => setPulseWebSearch(e.target.checked)}
                className="rounded accent-cyan-600"
              />
              <Globe className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
              <span>Web Search</span>
            </label>

            <button
              type="button"
              onClick={() => {
                if (pulseSpeakingId) {
                  stopSpeech();
                  setPulseSpeakingId(null);
                }
                onVoiceAutoReadChange(!voiceAutoRead);
              }}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                voiceAutoRead
                  ? 'border-emerald-600/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
                  : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400'
              }`}
            >
              {voiceAutoRead ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              {voiceAutoRead ? 'Auto-Speak ON' : 'Auto-Speak OFF'}
            </button>
          </div>

          {speechNotice && (
            <div className="px-4 py-1.5 text-[11px] bg-amber-500/10 text-amber-800 dark:text-amber-300">
              {speechNotice}
            </div>
          )}

          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3 min-h-[260px]">
            {pulseMessages.length === 0 ? (
              <div className="space-y-3 py-4">
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Ask Pulse anything from your attached notes. Off-topic questions automatically hand off to VoxQ.
                </p>
                <div className="space-y-1.5">
                  <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Quick prompts
                  </div>
                  {quickPrompts.map((p, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => handleAskPulse(p)}
                      className="w-full text-left px-3 py-2 rounded-lg text-xs border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#0B0F19]/60 text-slate-800 dark:text-slate-200 hover:border-emerald-500 dark:hover:border-cyan-400 transition-colors"
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              pulseMessages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[92%] rounded-2xl px-3.5 py-2.5 text-sm ${
                      msg.role === 'user'
                        ? 'bg-gradient-to-r from-[#7C3AED] to-[#06B6D4] text-white'
                        : 'border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F19]'
                    }`}
                  >
                    {msg.role === 'user' ? (
                      <p className="text-xs sm:text-sm leading-relaxed whitespace-pre-wrap">{msg.content}</p>
                    ) : (
                      <div className="space-y-2">
                        {msg.content ? (
                          <MarkdownText content={msg.content} />
                        ) : (
                          <span className="text-xs text-slate-500 dark:text-slate-400">
                            Thinking from attached notes...
                          </span>
                        )}

                        {msg.searchFallback && msg.searchFallbackReason && (
                          <div className="text-[11px] text-amber-700 dark:text-amber-300 pt-1">
                            {msg.searchFallbackReason}
                          </div>
                        )}

                        {msg.isFallback && msg.fallbackReason && (
                          <div className="text-[11px] font-medium text-rose-700 dark:text-rose-300 pt-1">
                            Fallback: {msg.fallbackReason}
                          </div>
                        )}

                        {/* Off-topic VoxQ Handoff Button */}
                        {msg.isOffTopic && msg.handoffQuestion && (
                          <button
                            type="button"
                            onClick={() => onHandoffToVoxQ(msg.handoffQuestion!)}
                            className="inline-flex items-center gap-1.5 mt-1 px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-gradient-to-r from-[#7C3AED] to-[#06B6D4] hover:opacity-95 transition-opacity"
                          >
                            <span>Ask VoxQ instead</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        )}

                        {/* Web Citations */}
                        {msg.citations && msg.citations.length > 0 && (
                          <div className="pt-1.5 border-t border-slate-200 dark:border-slate-800 space-y-1">
                            <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                              Grounded web references
                            </div>
                            <div className="flex flex-wrap gap-x-2.5 gap-y-1">
                              {msg.citations.map((c, ci) => (
                                <a
                                  key={ci}
                                  href={c.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-[11px] underline text-cyan-700 dark:text-cyan-300 truncate max-w-[210px]"
                                >
                                  {c.title || c.url}
                                </a>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Export + Voice Replay Actions */}
                        {!msg.isStreaming && msg.content && (
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-200/70 dark:border-slate-800/80">
                            <ExportActionBar
                              compact
                              onCopy={() => navigator.clipboard.writeText(msg.content)}
                              onDownloadDocx={() =>
                                downloadMarkdownDocx({
                                  title: `Pulse Tutor Answer — ${courseCode || 'NotePulse'}`,
                                  subtitle: msg.isFallback
                                    ? `Fallback: ${msg.fallbackReason}`
                                    : 'Online AI (gemini-helium) · Grounded in attached notes',
                                  content: msg.content,
                                  filename: `${courseCode || 'NotePulse'}_Pulse_Answer`,
                                })
                              }
                              onDownloadPdf={() =>
                                onTriggerPrint({
                                  kind: 'markdown',
                                  title: `Pulse Tutor Answer — ${courseCode || 'NotePulse'}`,
                                  subtitle: msg.isFallback
                                    ? `Fallback: ${msg.fallbackReason}`
                                    : 'Online AI (gemini-helium) · Grounded in attached notes',
                                  content: msg.content,
                                })
                              }
                            />

                            <button
                              type="button"
                              onClick={() => speakMessage(msg.id, msg.content)}
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400"
                            >
                              {pulseSpeakingId === msg.id ? (
                                <>
                                  <Square className="w-3 h-3 fill-current" />
                                  Stop Voice
                                </>
                              ) : (
                                <>
                                  <Volume2 className="w-3 h-3" />
                                  Replay Voice
                                </>
                              )}
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
            <div ref={pulseEndRef} />
          </div>

          {/* Input Composer */}
          <div className="p-3 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleAskPulse();
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                value={pulseInput}
                onChange={(e) => setPulseInput(e.target.value)}
                placeholder="Ask Pulse from attached notes..."
                className="flex-1 min-w-0 px-3 py-2 rounded-xl text-sm border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
              />
              {pulseStreaming ? (
                <button
                  type="button"
                  onClick={handleStopPulse}
                  aria-label="Stop response"
                  className="p-2.5 rounded-xl bg-rose-600 text-white hover:bg-rose-500 transition-colors shrink-0"
                >
                  <Square className="w-4 h-4 fill-current" />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!pulseInput.trim()}
                  aria-label="Send question to Pulse"
                  className="p-2.5 rounded-xl bg-emerald-600 text-white hover:bg-emerald-500 disabled:opacity-45 disabled:cursor-not-allowed transition-colors shrink-0"
                >
                  <Send className="w-4 h-4" />
                </button>
              )}
            </form>
          </div>
        </section>
      </div>
    </div>
  );
}
