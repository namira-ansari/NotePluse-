import { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Globe,
  Send,
  Square,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { AIStatus, AttachedImage, ChatMessage, CustomPrintPayload } from '../types';
import { VOXQ_STARTER_PROMPTS } from '../lib/sampleData';
import { streamAssistantReply } from '../lib/apiClient';
import { downloadMarkdownDocx } from '../lib/exportContent';
import { buildFallbackVoxqReply } from '../lib/fallbacks';
import { isSpeechSupported, speakText, stopSpeech } from '../lib/speech';
import { ExportActionBar } from './ExportActionBar';
import { HeadsetBotAvatar } from './HeadsetBotAvatar';
import { MarkdownText } from './MarkdownText';
import { StatusPill } from './StatusPill';

interface VoxQTabProps {
  courseCode: string;
  notesText: string;
  images: AttachedImage[];
  voxqMessages: ChatMessage[];
  onVoxqMessagesChange: (updater: ChatMessage[] | ((prev: ChatMessage[]) => ChatMessage[])) => void;
  voxqStatus: AIStatus;
  onVoxqStatusChange: (status: AIStatus) => void;
  onGlobalStatusChange: (status: AIStatus) => void;
  voiceAutoRead: boolean;
  onVoiceAutoReadChange: (val: boolean) => void;
  pendingHandoff: string | null;
  onClearPendingHandoff: () => void;
  onTriggerPrint: (payload: CustomPrintPayload) => void;
}

export function VoxQTab({
  courseCode,
  notesText,
  images,
  voxqMessages,
  onVoxqMessagesChange,
  voxqStatus,
  onVoxqStatusChange,
  onGlobalStatusChange,
  voiceAutoRead,
  onVoiceAutoReadChange,
  pendingHandoff,
  onClearPendingHandoff,
  onTriggerPrint,
}: VoxQTabProps) {
  const endRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [webSearch, setWebSearch] = useState(false);
  const [useCourseContext, setUseCourseContext] = useState(true);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [handoffNotice, setHandoffNotice] = useState<string | null>(null);
  const [speechNotice, setSpeechNotice] = useState<string | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [voxqMessages.length]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const speakMessage = (msgId: string, text: string) => {
    if (!isSpeechSupported()) {
      setSpeechNotice('Voice replay is not supported in this browser.');
      setTimeout(() => setSpeechNotice(null), 3000);
      return;
    }
    if (speakingId === msgId) {
      stopSpeech();
      setSpeakingId(null);
      return;
    }
    setSpeakingId(msgId);
    speakText(text, {
      onStart: () => setSpeakingId(msgId),
      onEnd: () => setSpeakingId(null),
      onError: () => setSpeakingId(null),
    });
  };

  const handleStop = () => {
    abortRef.current?.abort();
    stopSpeech();
    setStreaming(false);
    setSpeakingId(null);
    onVoxqMessagesChange((prev) => prev.map((m) => ({ ...m, isStreaming: false })));
  };

  const sendQuestion = async (
    rawQuestion: string,
    fromHandoff = false,
    webSearchOverride?: boolean
  ) => {
    const q = rawQuestion.trim();
    if (!q || streaming) return;
    const effectiveWebSearch = webSearchOverride ?? webSearch;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    stopSpeech();
    setSpeakingId(null);
    setInput('');
    if (fromHandoff) {
      setHandoffNotice(`Handed off from Pulse: "${q.slice(0, 80)}${q.length > 80 ? '…' : ''}"`);
    } else {
      setHandoffNotice(null);
    }

    const userMsg: ChatMessage = {
      id: `vu_${Date.now()}`,
      role: 'user',
      content: q,
      timestamp: Date.now(),
    };
    const assistantId = `va_${Date.now() + 1}`;
    const placeholder: ChatMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      timestamp: Date.now(),
      isStreaming: true,
    };

    const historySnapshot = voxqMessages.slice(-8);
    onVoxqMessagesChange((prev) => [...prev, userMsg, placeholder]);
    setStreaming(true);

    let accumulated = '';
    let contextUsedFlag = Boolean(useCourseContext && notesText.trim());

    await streamAssistantReply(
      '/api/voxq/stream',
      {
        question: q,
        courseCode: courseCode.trim(),
        notesText: useCourseContext ? notesText : '',
        images: useCourseContext ? images : [],
        history: historySnapshot,
        webSearch: effectiveWebSearch,
        useCourseContext,
      },
      {
        onMeta: (meta) => {
          if (typeof meta.contextUsed === 'boolean') {
            contextUsedFlag = meta.contextUsed;
          }
          onVoxqStatusChange({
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
            onVoxqMessagesChange((prev) =>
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
          onVoxqStatusChange({
            state: 'retrying',
            label: `Retrying (${attempt})`,
            reason,
            updatedAt: Date.now(),
          });
        },
        onDelta: (chunk) => {
          accumulated += chunk;
          onVoxqMessagesChange((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? { ...m, content: accumulated, isStreaming: true, contextUsed: contextUsedFlag }
                : m
            )
          );
        },
        onCitations: (sources) => {
          onVoxqMessagesChange((prev) =>
            prev.map((m) => (m.id === assistantId ? { ...m, citations: sources } : m))
          );
        },
        onDone: () => {
          setStreaming(false);
          onVoxqMessagesChange((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? {
                    ...m,
                    isStreaming: false,
                    contextUsed: contextUsedFlag,
                    statusLabel: 'Online AI',
                  }
                : m
            )
          );
          if (voiceAutoRead && accumulated.trim()) {
            speakMessage(assistantId, accumulated);
          }
        },
        onError: (_status, reason) => {
          const fb = buildFallbackVoxqReply(q, notesText, useCourseContext, reason);
          const label = `Fallback: ${reason}`;
          setStreaming(false);
          onVoxqStatusChange({ state: 'fallback', label, reason, updatedAt: Date.now() });
          onGlobalStatusChange({ state: 'fallback', label, reason, updatedAt: Date.now() });
          onVoxqMessagesChange((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? {
                    ...m,
                    content: fb.content,
                    isStreaming: false,
                    isFallback: true,
                    fallbackReason: reason,
                    contextUsed: fb.contextUsed,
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

  // Trigger handoff smoothly once when arriving from Pulse
  useEffect(() => {
    if (pendingHandoff !== null) {
      const q = pendingHandoff.trim();
      onClearPendingHandoff();
      if (q) {
        void sendQuestion(q, true);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingHandoff]);

  const avatarActive = streaming || Boolean(speakingId);
  const hasNotes = Boolean(notesText.trim());

  return (
    <div className="max-w-5xl mx-auto">
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden flex flex-col min-h-[620px]">
        {/* Hero Header with Expressive VoxQ Headset-Bot */}
        <div className="px-6 py-5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4 bg-gradient-to-r from-violet-500/[0.06] via-cyan-500/[0.05] to-transparent">
          <div className="flex items-center gap-4 min-w-0">
            <HeadsetBotAvatar persona="voxq" active={avatarActive} size="lg" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
                  VoxQ Open-Ended Assistant
                </h2>
                <StatusPill status={voxqStatus} compact />
              </div>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-0.5">
                {streaming
                  ? 'VoxQ is streaming a live response...'
                  : speakingId
                  ? 'VoxQ is speaking aloud — click Stop Voice to mute.'
                  : 'Ask anything — course concepts, deep follow-ups, coding doubts, or general questions.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (speakingId) {
                  stopSpeech();
                  setSpeakingId(null);
                }
                onVoiceAutoReadChange(!voiceAutoRead);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                voiceAutoRead
                  ? 'border-cyan-500/50 bg-cyan-500/10 text-cyan-800 dark:text-cyan-300'
                  : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              {voiceAutoRead ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              {voiceAutoRead ? 'Auto-Speak ON' : 'Auto-Speak OFF'}
            </button>

            {voxqMessages.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  handleStop();
                  onVoxqMessagesChange([]);
                  setHandoffNotice(null);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-rose-500 hover:text-rose-600 dark:hover:text-rose-400 whitespace-nowrap shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear Chat
              </button>
            )}
          </div>
        </div>

        {/* Context Controls Strip */}
        <div className="px-6 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B0F19]/50 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-4">
            <label className="inline-flex items-center gap-2 text-slate-700 dark:text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={useCourseContext}
                onChange={(e) => setUseCourseContext(e.target.checked)}
                className="rounded accent-violet-600"
              />
              <BookOpen className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
              <span>
                Include attached notes context
                {hasNotes ? ` (${courseCode || 'Loaded'})` : ' (none attached)'}
              </span>
            </label>

            <label className="inline-flex items-center gap-2 text-slate-700 dark:text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={webSearch}
                onChange={(e) => setWebSearch(e.target.checked)}
                className="rounded accent-cyan-600"
              />
              <Globe className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
              <span>Live Web Search grounding</span>
            </label>
          </div>

          {handoffNotice && (
            <span className="text-violet-700 dark:text-cyan-300 font-medium truncate max-w-sm">
              {handoffNotice}
            </span>
          )}
        </div>

        {speechNotice && (
          <div className="px-6 py-1.5 text-xs bg-amber-500/10 text-amber-800 dark:text-amber-300">
            {speechNotice}
          </div>
        )}

        {/* Messages Thread */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4 max-h-[460px]">
          {voxqMessages.length === 0 ? (
            <div className="py-8 space-y-6">
              <div className="text-center max-w-lg mx-auto space-y-2">
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                  No strict topic fence — ask anything.
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Unlike Pulse (which stays strictly inside your attached syllabus), VoxQ bridges your course notes with open-ended explanations and live web citations.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-3xl mx-auto">
                {VOXQ_STARTER_PROMPTS.map((prompt, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => void sendQuestion(prompt)}
                    className="text-left p-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#0B0F19]/60 text-xs sm:text-sm text-slate-800 dark:text-slate-200 hover:border-violet-500 dark:hover:border-cyan-400 transition-colors"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            voxqMessages.map((msg) => (
              <div
                key={msg.id}
                className={`flex gap-3 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                {msg.role === 'assistant' && (
                  <div className="pt-1 hidden sm:block">
                    <HeadsetBotAvatar
                      persona="voxq"
                      active={Boolean(msg.isStreaming || speakingId === msg.id)}
                      size="sm"
                      showEqualizer={false}
                    />
                  </div>
                )}

                <div
                  className={`max-w-[88%] rounded-2xl px-4 py-3 ${
                    msg.role === 'user'
                      ? 'bg-gradient-to-r from-[#7C3AED] to-[#06B6D4] text-white'
                      : 'border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F19]'
                  }`}
                >
                  {msg.role === 'user' ? (
                    <p className="text-sm leading-relaxed whitespace-pre-wrap">{msg.content}</p>
                  ) : (
                    <div className="space-y-2.5">
                      {/* Context-used indicator */}
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 pb-1 border-b border-slate-200 dark:border-slate-800/80">
                        <span>
                          {msg.contextUsed ? 'Course notes referenced' : 'General knowledge'}
                        </span>
                        {msg.searchFallback && msg.searchFallbackReason && (
                          <span className="text-amber-700 dark:text-amber-300 font-medium">
                            {msg.searchFallbackReason}
                          </span>
                        )}
                        {msg.isFallback && msg.fallbackReason && (
                          <span className="text-rose-700 dark:text-rose-300 font-medium">
                            Fallback: {msg.fallbackReason}
                          </span>
                        )}
                      </div>

                      {msg.content ? (
                        <MarkdownText content={msg.content} />
                      ) : (
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          VoxQ is composing an answer...
                        </p>
                      )}

                      {msg.citations && msg.citations.length > 0 && (
                        <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1">
                          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                            Sources
                          </div>
                          <div className="flex flex-wrap gap-x-3 gap-y-1">
                            {msg.citations.map((c, idx) => (
                              <a
                                key={idx}
                                href={c.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-xs underline text-cyan-700 dark:text-cyan-300 hover:text-cyan-600 truncate max-w-[260px]"
                              >
                                {c.title || c.url}
                              </a>
                            ))}
                          </div>
                        </div>
                      )}

                      {!msg.isStreaming && msg.content && (
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800/80">
                          <div className="flex flex-wrap items-center gap-2">
                            <ExportActionBar
                              compact
                              onCopy={() => navigator.clipboard.writeText(msg.content)}
                              onDownloadDocx={() =>
                                downloadMarkdownDocx({
                                  title: `VoxQ Answer${courseCode ? ` — ${courseCode}` : ''}`,
                                  subtitle: msg.isFallback
                                    ? `Fallback: ${msg.fallbackReason}`
                                    : `${msg.contextUsed ? 'Course notes referenced' : 'General knowledge'} · Online AI (gemini-helium)`,
                                  content: msg.content,
                                  filename: `${courseCode || 'VoxQ'}_Answer`,
                                })
                              }
                              onDownloadPdf={() =>
                                onTriggerPrint({
                                  kind: 'markdown',
                                  title: `VoxQ Answer${courseCode ? ` — ${courseCode}` : ''}`,
                                  subtitle: msg.isFallback
                                    ? `Fallback: ${msg.fallbackReason}`
                                    : `${msg.contextUsed ? 'Course notes referenced' : 'General knowledge'} · Online AI (gemini-helium)`,
                                  content: msg.content,
                                })
                              }
                            />

                            {msg.isFallback && msg.fallbackReason?.includes('Web Search') && msg.handoffQuestion && (
                              <button
                                type="button"
                                onClick={() => {
                                  setWebSearch(false);
                                  void sendQuestion(msg.handoffQuestion!, false, false);
                                }}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold text-white bg-gradient-to-r from-[#7C3AED] to-[#06B6D4] hover:opacity-95 transition-opacity"
                              >
                                Retry without Web Search
                              </button>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() => speakMessage(msg.id, msg.content)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors"
                          >
                            {speakingId === msg.id ? (
                              <>
                                <Square className="w-3 h-3 fill-current text-rose-500" />
                                Stop Voice
                              </>
                            ) : (
                              <>
                                <Volume2 className="w-3 h-3 text-cyan-600 dark:text-cyan-400" />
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
          <div ref={endRef} />
        </div>

        {/* Composer */}
        <div className="p-4 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendQuestion(input);
            }}
            className="flex items-center gap-2.5"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask VoxQ any academic or general doubt..."
              className="flex-1 min-w-0 px-4 py-2.5 rounded-xl text-sm border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
            />
            {streaming ? (
              <button
                type="button"
                onClick={handleStop}
                aria-label="Stop VoxQ stream"
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-rose-600 text-white text-sm font-semibold hover:bg-rose-500 transition-colors shrink-0"
              >
                <Square className="w-4 h-4 fill-current" />
                Stop
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim()}
                aria-label="Ask VoxQ"
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-white text-sm font-semibold bg-gradient-to-r from-[#7C3AED] to-[#06B6D4] hover:opacity-95 disabled:opacity-45 disabled:cursor-not-allowed transition-opacity shrink-0"
              >
                <Send className="w-4 h-4" />
                Ask VoxQ
              </button>
            )}
          </form>
        </div>
      </div>
    </div>
  );
}
