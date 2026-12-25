import type {
  AttachedImage,
  ChatMessage,
  CitationSource,
  StudyPack,
  SyllabiQConfig,
  SyllabiQOutput,
  SyllabiQSource,
} from '../types';

export interface ApiHealthResponse {
  ok: boolean;
  apiKeyConfigured: boolean;
  model: string;
  timestamp: number;
}

export async function checkServerHealth(): Promise<{ ok: boolean; apiKeyConfigured: boolean; reason?: string; model?: string }> {
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 5000);
    const res = await fetch('/api/health', { signal: controller.signal });
    window.clearTimeout(timer);
    if (!res.ok) {
      return { ok: false, apiKeyConfigured: false, reason: `HTTP ${res.status} ${res.statusText}` };
    }
    const data = (await res.json()) as ApiHealthResponse;
    return { ok: true, apiKeyConfigured: data.apiKeyConfigured, model: data.model };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Network error';
    return { ok: false, apiKeyConfigured: false, reason: msg.includes('abort') ? 'Health timeout' : msg };
  }
}

export async function requestStudyPack(params: {
  courseCode: string;
  notesText: string;
  images: AttachedImage[];
  onRetrying?: (attempt: number, reason: string) => void;
}): Promise<
  | { ok: true; data: StudyPack; model: string }
  | { ok: false; reason: string; httpStatus: number }
> {
  const maxClientRetries = 2;
  let lastReason = 'Network failure';
  let lastStatus = 0;

  for (let attempt = 0; attempt < maxClientRetries; attempt++) {
    try {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 55000);
      const res = await fetch('/api/study-pack', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          courseCode: params.courseCode,
          notesText: params.notesText,
          images: params.images.slice(0, 4).map((i) => ({ dataUrl: i.dataUrl, name: i.name })),
        }),
        signal: controller.signal,
      });
      window.clearTimeout(timer);

      const text = await res.text();
      let payload: Record<string, unknown> = {};
      try {
        payload = JSON.parse(text) as Record<string, unknown>;
      } catch {
        payload = {};
      }

      if (!res.ok || payload.ok === false) {
        lastStatus = Number(payload.httpStatus) || res.status;
        lastReason =
          typeof payload.reason === 'string' && payload.reason
            ? payload.reason
            : `HTTP ${res.status} ${res.statusText || 'Request failed'}`;
        if ((lastStatus === 429 || lastStatus >= 500) && attempt < maxClientRetries - 1) {
          params.onRetrying?.(attempt + 2, lastReason);
          await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
          continue;
        }
        return { ok: false, httpStatus: lastStatus, reason: lastReason };
      }

      const rawData = (payload.data || {}) as Partial<StudyPack>;
      return {
        ok: true,
        model: String(payload.model || 'gemini-helium'),
        data: {
          title: rawData.title || `${params.courseCode || 'Course'} Study Pack`,
          courseCode: params.courseCode || 'COURSE-101',
          generatedAt: Date.now(),
          sourceLabel: `Online AI (${String(payload.model || 'gemini-helium')})`,
          isFallback: false,
          cheatSheet: Array.isArray(rawData.cheatSheet) ? rawData.cheatSheet : [],
          mnemonics: Array.isArray(rawData.mnemonics) ? rawData.mnemonics : [],
          topicTree: rawData.topicTree || {
            id: 'root',
            title: rawData.title || 'Course Outline',
            summary: 'Interactive study tree.',
            children: [],
          },
          tldr: Array.isArray(rawData.tldr) ? rawData.tldr : [],
          quiz: Array.isArray(rawData.quiz) ? rawData.quiz : [],
        },
      };
    } catch (err) {
      lastStatus = err instanceof Error && err.name === 'AbortError' ? 408 : 0;
      lastReason =
        lastStatus === 408
          ? 'HTTP 408 Request timed out'
          : err instanceof Error
          ? err.message
          : 'Network error';
      if (attempt < maxClientRetries - 1) {
        params.onRetrying?.(attempt + 2, lastReason);
        await new Promise((r) => setTimeout(r, 700));
        continue;
      }
      return { ok: false, httpStatus: lastStatus, reason: lastReason };
    }
  }

  return { ok: false, httpStatus: lastStatus, reason: lastReason };
}

export async function requestSyllabiQ(params: {
  courseCode: string;
  sources: SyllabiQSource[];
  config: SyllabiQConfig;
  onRetrying?: (attempt: number, reason: string) => void;
}): Promise<
  | { ok: true; data: SyllabiQOutput; model: string }
  | { ok: false; reason: string; httpStatus: number }
> {
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 55000);
    const res = await fetch('/api/syllabiq', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        courseCode: params.courseCode,
        sources: params.sources,
        ...params.config,
      }),
      signal: controller.signal,
    });
    window.clearTimeout(timer);

    const text = await res.text();
    let payload: Record<string, unknown> = {};
    try {
      payload = JSON.parse(text) as Record<string, unknown>;
    } catch {
      payload = {};
    }

    if (!res.ok || payload.ok === false) {
      return {
        ok: false,
        httpStatus: Number(payload.httpStatus) || res.status,
        reason:
          typeof payload.reason === 'string' && payload.reason
            ? payload.reason
            : `HTTP ${res.status} ${res.statusText || 'Compilation failed'}`,
      };
    }

    const data = payload.data as Omit<SyllabiQOutput, 'generatedAt' | 'isFallback'>;
    return {
      ok: true,
      model: String(payload.model || 'gemini-helium'),
      data: {
        ...data,
        generatedAt: Date.now(),
        isFallback: false,
      },
    };
  } catch (err) {
    const isTimeout = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      httpStatus: isTimeout ? 408 : 0,
      reason: isTimeout
        ? 'HTTP 408 Request timed out'
        : err instanceof Error
        ? err.message
        : 'Network error',
    };
  }
}

interface StreamCallbacks {
  onMeta?: (meta: {
    model?: string;
    contextUsed?: boolean;
    searchFallback?: boolean;
    searchFallbackReason?: string;
  }) => void;
  onRetry?: (attempt: number, reason: string) => void;
  onDelta: (textChunk: string) => void;
  onCitations?: (sources: CitationSource[]) => void;
  onDone: () => void;
  onError: (httpStatus: number, reason: string) => void;
}

export async function streamAssistantReply(
  endpoint: '/api/pulse/stream' | '/api/voxq/stream',
  body: {
    question: string;
    courseCode: string;
    notesText: string;
    images: AttachedImage[];
    history: ChatMessage[];
    webSearch: boolean;
    useCourseContext?: boolean;
  },
  callbacks: StreamCallbacks,
  signal?: AbortSignal
): Promise<void> {
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...body,
        images: body.images.slice(0, 4).map((i) => ({ dataUrl: i.dataUrl, name: i.name })),
        history: body.history.slice(-8).map((m) => ({ role: m.role, content: m.content })),
      }),
      signal,
    });

    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      let reason = `HTTP ${res.status} ${res.statusText || 'Stream request failed'}`;
      try {
        const parsed = JSON.parse(txt) as { reason?: string };
        if (parsed.reason) reason = parsed.reason;
      } catch {
        // Keep HTTP status reason
      }
      callbacks.onError(res.status, reason);
      return;
    }

    const reader = res.body?.getReader();
    if (!reader) {
      callbacks.onError(500, 'HTTP 500 ReadableStream unsupported in browser');
      return;
    }

    const decoder = new TextDecoder();
    let buffer = '';
    let gotDone = false;
    let gotError = false;

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const chunks = buffer.split('\n\n');
      buffer = chunks.pop() || '';

      for (const chunk of chunks) {
        const lines = chunk.split('\n');
        let eventType = 'message';
        let dataLine = '';
        for (const line of lines) {
          if (line.startsWith('event:')) {
            eventType = line.slice(6).trim();
          } else if (line.startsWith('data:')) {
            dataLine += line.slice(5).trim();
          }
        }
        if (!dataLine) continue;
        let parsed: Record<string, unknown> = {};
        try {
          parsed = JSON.parse(dataLine) as Record<string, unknown>;
        } catch {
          continue;
        }

        if (eventType === 'meta') {
          callbacks.onMeta?.({
            model: typeof parsed.model === 'string' ? parsed.model : undefined,
            contextUsed: typeof parsed.contextUsed === 'boolean' ? parsed.contextUsed : undefined,
            searchFallback: Boolean(parsed.searchFallback),
            searchFallbackReason:
              typeof parsed.searchFallbackReason === 'string' ? parsed.searchFallbackReason : undefined,
          });
        } else if (eventType === 'retry') {
          callbacks.onRetry?.(
            Number(parsed.attempt) || 2,
            typeof parsed.reason === 'string' ? parsed.reason : 'Retrying'
          );
        } else if (eventType === 'delta' && typeof parsed.text === 'string') {
          callbacks.onDelta(parsed.text);
        } else if (eventType === 'citations' && Array.isArray(parsed.sources)) {
          callbacks.onCitations?.(parsed.sources as CitationSource[]);
        } else if (eventType === 'done') {
          gotDone = true;
          callbacks.onDone();
        } else if (eventType === 'error') {
          gotError = true;
          callbacks.onError(
            Number(parsed.httpStatus) || 500,
            typeof parsed.reason === 'string' ? parsed.reason : 'HTTP 500 Stream error'
          );
        }
      }
    }

    if (!gotDone && !gotError) {
      callbacks.onDone();
    }
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return;
    }
    const msg = err instanceof Error ? err.message : 'Network connection failed';
    callbacks.onError(0, msg);
  }
}
