import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const MODEL_NAME = 'gemini-helium';
const MAX_NOTES_CHARS = 45000;
const MAX_IMAGES = 4;
const ALLOWED_IMAGE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
]);

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '10mb' }));

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

interface ParsedUpstreamError {
  httpStatus: number;
  reason: string;
  retryable: boolean;
}

function parseUpstreamError(err: unknown): ParsedUpstreamError {
  const rawObj = err as {
    status?: number;
    statusCode?: number;
    code?: number | string;
    message?: string;
    error?: { code?: number; status?: string; message?: string };
  };

  let httpStatus =
    Number(rawObj?.status) ||
    Number(rawObj?.statusCode) ||
    Number(rawObj?.error?.code) ||
    0;

  const msg = String(rawObj?.error?.message || rawObj?.message || 'Upstream request failed');
  const upper = msg.toUpperCase();

  if (!httpStatus) {
    const statusMatch = msg.match(/\b(400|401|403|404|408|429|500|502|503|504)\b/);
    if (statusMatch) {
      httpStatus = Number(statusMatch[1]);
    }
  }

  if (upper.includes('API_KEY_INVALID') || upper.includes('INVALID API KEY')) {
    return { httpStatus: httpStatus || 400, reason: 'HTTP 400 API key invalid', retryable: false };
  }
  if (httpStatus === 401 || upper.includes('UNAUTHENTICATED')) {
    return { httpStatus: 401, reason: 'HTTP 401 Unauthorized (check GEMINI_API_KEY)', retryable: false };
  }
  if (httpStatus === 403 || upper.includes('PERMISSION_DENIED')) {
    return { httpStatus: 403, reason: 'HTTP 403 Permission denied', retryable: false };
  }
  if (httpStatus === 404 || upper.includes('NOT_FOUND')) {
    return { httpStatus: 404, reason: `HTTP 404 Model or endpoint not found (${MODEL_NAME})`, retryable: false };
  }
  if (httpStatus === 429 || upper.includes('RESOURCE_EXHAUSTED') || upper.includes('QUOTA')) {
    return { httpStatus: 429, reason: 'HTTP 429 Rate limit / quota exceeded', retryable: true };
  }
  if (httpStatus === 408 || upper.includes('TIMEOUT') || upper.includes('ABORT')) {
    return { httpStatus: 408, reason: 'HTTP 408 Request timeout', retryable: true };
  }
  if (httpStatus >= 500 || upper.includes('UNAVAILABLE') || upper.includes('INTERNAL')) {
    return {
      httpStatus: httpStatus || 503,
      reason: `HTTP ${httpStatus || 503} Upstream service unavailable`,
      retryable: true,
    };
  }
  if (upper.includes('FETCH FAILED') || upper.includes('ENOTFOUND') || upper.includes('ECONNRESET')) {
    return { httpStatus: 502, reason: 'HTTP 502 Network connection error', retryable: true };
  }

  const concise = msg.replace(/\s+/g, ' ').slice(0, 110);
  return {
    httpStatus: httpStatus || 500,
    reason: `HTTP ${httpStatus || 500} ${concise}`,
    retryable: httpStatus >= 500 || httpStatus === 0,
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function raceWithTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  return Promise.race([
    promise.finally(() => {
      if (timer) clearTimeout(timer);
    }),
    timeoutPromise,
  ]).catch((err) => {
    if (timer) clearTimeout(timer);
    promise.catch(() => {});
    throw err;
  });
}

function sanitizeText(input: unknown, maxLen: number): string {
  if (typeof input !== 'string') return '';
  return input.trim().slice(0, maxLen);
}

interface CleanImageBlock {
  type: 'image';
  mime_type: string;
  data: string;
}

function parseAttachedImages(raw: unknown): CleanImageBlock[] {
  if (!Array.isArray(raw)) return [];
  const result: CleanImageBlock[] = [];
  for (const item of raw.slice(0, MAX_IMAGES)) {
    if (!item || typeof item !== 'object') continue;
    const dataUrl = typeof (item as { dataUrl?: unknown }).dataUrl === 'string'
      ? (item as { dataUrl: string }).dataUrl
      : '';
    const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/);
    if (!match) continue;
    const mimeType = match[1].toLowerCase();
    if (!ALLOWED_IMAGE_MIMES.has(mimeType)) continue;
    const base64Data = match[2];
    if (base64Data.length > 3_500_000) continue; // ~2.6MB cap per image
    result.push({
      type: 'image',
      mime_type: mimeType === 'image/jpg' ? 'image/jpeg' : mimeType,
      data: base64Data,
    });
  }
  return result;
}

function safeJsonParse<T>(rawText: string): T {
  const trimmed = rawText.trim();
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  return JSON.parse(unfenced) as T;
}

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function extractCitationsFromSteps(steps: unknown): Array<{ url: string; title?: string }> {
  const out: Array<{ url: string; title?: string }> = [];
  const seen = new Set<string>();
  if (!Array.isArray(steps)) return out;
  for (const step of steps) {
    if (!step || typeof step !== 'object') continue;
    if ((step as { type?: string }).type !== 'model_output') continue;
    const content = (step as { content?: unknown }).content;
    if (!Array.isArray(content)) continue;
    for (const block of content) {
      if (!block || typeof block !== 'object') continue;
      if ((block as { type?: string }).type !== 'text') continue;
      const annotations = (block as { annotations?: unknown }).annotations;
      if (!Array.isArray(annotations)) continue;
      for (const ann of annotations) {
        if (!ann || typeof ann !== 'object') continue;
        const a = ann as { type?: string; url?: string; title?: string };
        if (a.type === 'url_citation' && typeof a.url === 'string' && isValidHttpUrl(a.url) && !seen.has(a.url)) {
          seen.add(a.url);
          out.push({ url: a.url, title: typeof a.title === 'string' ? a.title : undefined });
        }
      }
    }
  }
  return out.slice(0, 6);
}

function writeSseEvent(res: Response, event: string, data: unknown): void {
  if (res.writableEnded) return;
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

function buildCompactHistoryText(rawHistory: unknown, maxTurns = 8): string {
  if (!Array.isArray(rawHistory)) return '';
  const items = rawHistory
    .slice(-maxTurns)
    .filter((m) => m && typeof m === 'object')
    .map((m) => {
      const role = (m as { role?: string }).role === 'assistant' ? 'Assistant' : 'User';
      const content = sanitizeText((m as { content?: unknown }).content, 1200);
      return content ? `${role}: ${content}` : '';
    })
    .filter(Boolean);
  return items.join('\n\n');
}

// ---------- Routes ----------

app.get('/api/health', (_req: Request, res: Response) => {
  const configured = Boolean(getGeminiClient());
  res.status(200).json({
    ok: true,
    apiKeyConfigured: configured,
    model: MODEL_NAME,
    timestamp: Date.now(),
  });
});

app.post('/api/study-pack', async (req: Request, res: Response) => {
  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      ok: false,
      httpStatus: 503,
      reason: 'HTTP 503 GEMINI_API_KEY not configured on server',
    });
    return;
  }

  const courseCode = sanitizeText(req.body?.courseCode, 40) || 'COURSE-101';
  const notesText = sanitizeText(req.body?.notesText, MAX_NOTES_CHARS);
  const images = parseAttachedImages(req.body?.images);

  if (!notesText && images.length === 0) {
    res.status(400).json({
      ok: false,
      httpStatus: 400,
      reason: 'HTTP 400 Please attach or paste course notes first',
    });
    return;
  }

  const promptText = `You are NotePulse, an expert university study-pack architect.
Course Code: ${courseCode}

Analyze the provided course material (text and/or attached slide images) and produce a high-precision, exam-ready JSON Study Pack.

Requirements:
- "title": concise topic title capturing the material.
- "cheatSheet": 3 to 5 logical sections, each with "heading", 3-5 crisp "bullets", and 3-5 "keyTerms".
- "mnemonics": 3 to 5 genuinely memorable mnemonics/acronyms tied strictly to the attached concepts, with "concept", "phrase", "breakdown", and "tip".
- "topicTree": a branching hierarchical tree (root node with 3-4 major branches, each branch having 2-3 sub-leaf nodes). Every node needs "id" (unique short slug), "title", "summary" (1-2 crisp sentences), optional "tag", and "children" array.
- "tldr": strictly 5 to 7 concise high-impact bullet strings.
- "quiz": strictly 5 multiple-choice questions testing understanding, application, and recall. Each item needs "id", "question", "options" (array of exactly 4 distinct options), "correctIndex" (0-3 integer), and "explanation".

Attached Course Material:
${notesText || '[See attached images]'}`;

  const schema = {
    type: 'object',
    properties: {
      title: { type: 'string' },
      cheatSheet: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            heading: { type: 'string' },
            bullets: { type: 'array', items: { type: 'string' } },
            keyTerms: { type: 'array', items: { type: 'string' } },
          },
          required: ['heading', 'bullets', 'keyTerms'],
        },
      },
      mnemonics: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            concept: { type: 'string' },
            phrase: { type: 'string' },
            breakdown: { type: 'string' },
            tip: { type: 'string' },
          },
          required: ['concept', 'phrase', 'breakdown', 'tip'],
        },
      },
      topicTree: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          title: { type: 'string' },
          summary: { type: 'string' },
          tag: { type: 'string' },
          children: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                title: { type: 'string' },
                summary: { type: 'string' },
                tag: { type: 'string' },
                children: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      id: { type: 'string' },
                      title: { type: 'string' },
                      summary: { type: 'string' },
                      tag: { type: 'string' },
                    },
                    required: ['id', 'title', 'summary'],
                  },
                },
              },
              required: ['id', 'title', 'summary', 'children'],
            },
          },
        },
        required: ['id', 'title', 'summary', 'children'],
      },
      tldr: { type: 'array', items: { type: 'string' } },
      quiz: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            question: { type: 'string' },
            options: { type: 'array', items: { type: 'string' } },
            correctIndex: { type: 'integer' },
            explanation: { type: 'string' },
          },
          required: ['id', 'question', 'options', 'correctIndex', 'explanation'],
        },
      },
    },
    required: ['title', 'cheatSheet', 'mnemonics', 'topicTree', 'tldr', 'quiz'],
  };

  let lastError: ParsedUpstreamError = { httpStatus: 500, reason: 'HTTP 500 Unknown error', retryable: false };

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const inputPayload =
        images.length > 0
          ? [...images, { type: 'text' as const, text: promptText }]
          : promptText;

      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        input: inputPayload,
        system_instruction: 'Return strictly valid JSON matching the requested Study Pack schema. Stay grounded in the provided course material.',
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema,
        },
        store: false,
      });

      const raw = interaction.output_text || '';
      if (!raw.trim()) {
        throw new Error('Empty model response received for Study Pack');
      }
      const parsed = safeJsonParse<Record<string, unknown>>(raw);
      res.status(200).json({
        ok: true,
        httpStatus: 200,
        model: MODEL_NAME,
        attempts: attempt + 1,
        data: parsed,
      });
      return;
    } catch (err) {
      lastError = parseUpstreamError(err);
      if (!lastError.retryable || attempt === 2) break;
      await sleep(700 * (attempt + 1));
    }
  }

  res.status(lastError.httpStatus).json({
    ok: false,
    httpStatus: lastError.httpStatus,
    reason: lastError.reason,
  });
});

app.post('/api/syllabiq', async (req: Request, res: Response) => {
  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      ok: false,
      httpStatus: 503,
      reason: 'HTTP 503 GEMINI_API_KEY not configured on server',
    });
    return;
  }

  const courseCode = sanitizeText(req.body?.courseCode, 40) || 'CS-301';
  const rawSources = Array.isArray(req.body?.sources) ? req.body.sources : [];
  const cleanSources: Array<{ title: string; content: string }> = rawSources
    .slice(0, 8)
    .map((s: unknown, idx: number) => {
      const obj = s as { title?: unknown; content?: unknown; enabled?: unknown };
      if (obj?.enabled === false) return null;
      const content = sanitizeText(obj?.content, 16000);
      if (!content) return null;
      return {
        title: sanitizeText(obj?.title, 80) || `Source ${idx + 1}`,
        content,
      };
    })
    .filter((s: { title: string; content: string } | null): s is { title: string; content: string } => Boolean(s));

  if (cleanSources.length === 0) {
    res.status(400).json({
      ok: false,
      httpStatus: 400,
      reason: 'HTTP 400 Add and enable at least one source document before compiling',
    });
    return;
  }

  const partACount = Math.min(10, Math.max(2, Number(req.body?.partACount) || 5));
  const partBCount = Math.min(6, Math.max(2, Number(req.body?.partBCount) || 4));
  const difficulty = sanitizeText(req.body?.difficulty, 24) || 'Balanced';
  const focusNotes = sanitizeText(req.body?.focusNotes, 600);
  const institutionHeader = sanitizeText(req.body?.institutionHeader, 120) || 'Department of Computer Science & Engineering';
  const examTitle = sanitizeText(req.body?.examTitle, 120) || 'Internal Assessment Question Paper';
  const duration = sanitizeText(req.body?.duration, 40) || '90 Minutes';

  const compiledCorpus = cleanSources
    .map((s: { title: string; content: string }, i: number) => `### [SOURCE ${i + 1}: ${s.title}]\n${s.content}`)
    .join('\n\n')
    .slice(0, MAX_NOTES_CHARS);

  const promptText = `You are SyllabiQ, a rigorous university examination setter.
Compile a balanced question paper strictly from the attached sources below.

Metadata:
- Course Code: ${courseCode}
- Difficulty Profile: ${difficulty}
- Part A count: exactly ${partACount} questions (1 Mark each, concise short-answer/definition/concept check)
- Part B count: exactly ${partBCount} questions (4 Marks each, analytical / comparative / programming / design)
${focusNotes ? `- Special Faculty Instructions: ${focusNotes}` : ''}

Rules:
- Attribute every question with "sourceTag" matching one of the exact source titles provided.
- For Part A: provide a crisp, accurate 1-2 sentence "answerKey" and "bloomLevel" (e.g., Remember, Understand).
- For Part B: pick "category" strictly from Analytical, Comparative, Programming, or Design. Provide 3-4 concrete marking "rubricPoints" (totaling 4 marks), a clear "sampleAnswer", "bloomLevel" (Apply, Analyze, Evaluate, Create), and "marks": 4.
- Ensure zero duplicate questions and balanced coverage across all provided sources.

Sources:
${compiledCorpus}`;

  const schema = {
    type: 'object',
    properties: {
      instructions: { type: 'array', items: { type: 'string' } },
      partA: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            number: { type: 'integer' },
            question: { type: 'string' },
            answerKey: { type: 'string' },
            sourceTag: { type: 'string' },
            bloomLevel: { type: 'string' },
          },
          required: ['number', 'question', 'answerKey', 'sourceTag', 'bloomLevel'],
        },
      },
      partB: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            number: { type: 'integer' },
            question: { type: 'string' },
            category: { type: 'string' },
            rubricPoints: { type: 'array', items: { type: 'string' } },
            sampleAnswer: { type: 'string' },
            sourceTag: { type: 'string' },
            bloomLevel: { type: 'string' },
            marks: { type: 'integer' },
          },
          required: ['number', 'question', 'category', 'rubricPoints', 'sampleAnswer', 'sourceTag', 'bloomLevel', 'marks'],
        },
      },
    },
    required: ['instructions', 'partA', 'partB'],
  };

  let lastError: ParsedUpstreamError = { httpStatus: 500, reason: 'HTTP 500 Unknown error', retryable: false };

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        input: promptText,
        system_instruction: 'Return strictly valid JSON matching the requested university exam paper schema. Draw only from the supplied sources.',
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema,
        },
        store: false,
      });

      const raw = interaction.output_text || '';
      if (!raw.trim()) throw new Error('Empty model response received for SyllabiQ');
      const parsed = safeJsonParse<{
        instructions: string[];
        partA: Array<Record<string, unknown>>;
        partB: Array<Record<string, unknown>>;
      }>(raw);

      const partA = (parsed.partA || []).slice(0, partACount).map((q, idx) => ({
        number: idx + 1,
        question: String(q.question || ''),
        answerKey: String(q.answerKey || ''),
        sourceTag: String(q.sourceTag || cleanSources[0].title),
        bloomLevel: String(q.bloomLevel || 'Understand'),
      }));
      const partB = (parsed.partB || []).slice(0, partBCount).map((q, idx) => ({
        number: idx + 1,
        question: String(q.question || ''),
        category: (['Analytical', 'Comparative', 'Programming', 'Design'].includes(String(q.category))
          ? String(q.category)
          : 'Analytical') as 'Analytical' | 'Comparative' | 'Programming' | 'Design',
        rubricPoints: Array.isArray(q.rubricPoints) ? q.rubricPoints.map(String) : [],
        sampleAnswer: String(q.sampleAnswer || ''),
        sourceTag: String(q.sourceTag || cleanSources[0].title),
        bloomLevel: String(q.bloomLevel || 'Analyze'),
        marks: 4,
      }));

      res.status(200).json({
        ok: true,
        httpStatus: 200,
        model: MODEL_NAME,
        data: {
          paperTitle: examTitle,
          institutionHeader,
          courseCode,
          duration,
          totalMarks: partA.length * 1 + partB.length * 4,
          instructions: Array.isArray(parsed.instructions) && parsed.instructions.length > 0
            ? parsed.instructions.map(String)
            : [
                'Answer all questions in Part A (1 mark each) concisely.',
                'Answer all questions in Part B (4 marks each) with clear diagrams, steps, or code where applicable.',
              ],
          partA,
          partB,
          sourceNames: cleanSources.map((s) => s.title),
        },
      });
      return;
    } catch (err) {
      lastError = parseUpstreamError(err);
      if (!lastError.retryable || attempt === 2) break;
      await sleep(700 * (attempt + 1));
    }
  }

  res.status(lastError.httpStatus).json({
    ok: false,
    httpStatus: lastError.httpStatus,
    reason: lastError.reason,
  });
});

app.post('/api/pulse/stream', async (req: Request, res: Response) => {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const ai = getGeminiClient();
  if (!ai) {
    writeSseEvent(res, 'error', {
      httpStatus: 503,
      reason: 'HTTP 503 GEMINI_API_KEY not configured on server',
    });
    res.end();
    return;
  }

  const question = sanitizeText(req.body?.question, 2000);
  const courseCode = sanitizeText(req.body?.courseCode, 40) || 'COURSE-101';
  const notesText = sanitizeText(req.body?.notesText, MAX_NOTES_CHARS);
  const images = parseAttachedImages(req.body?.images);
  const historyText = buildCompactHistoryText(req.body?.history, 6);
  const webSearch = Boolean(req.body?.webSearch);

  if (!question) {
    writeSseEvent(res, 'error', { httpStatus: 400, reason: 'HTTP 400 Empty question' });
    res.end();
    return;
  }

  const systemInstruction = `You are Pulse, a grounded academic tutor embedded inside NotePulse (${courseCode}).
STRICT GROUNDING CONTRACT:
1. You ONLY answer questions directly covered by or closely derived from the attached course material (text or images).
2. If the student's question IS covered by the attached course material (including follow-ups, clarifications, examples, code walkthroughs, or comparisons between concepts inside the notes), answer clearly, concisely, and directly WITHOUT any off-topic warning.
3. If the student's question is clearly OUTSIDE the attached course material (unrelated trivia, current news, other subjects, sports, weather, cooking, general lifestyle, etc.) — EVEN IF Web Search is enabled — you MUST start your very first words with the exact prefix:
"Outside attached course material:"
followed by a 1-2 sentence explanation noting that Pulse only answers from the attached topic and inviting them to click "Ask VoxQ" to move their question to Tab 3 (VoxQ). Do NOT answer off-topic questions in full.
4. Keep formatting clean with short paragraphs or crisp bullet points.`;

  const promptText = `Attached Course Material (${courseCode}):
${notesText || '[No text notes attached — rely only on attached images if any]'}

${historyText ? `Recent Conversation:\n${historyText}\n\n` : ''}Student Question: ${question}`;

  const inputPayload =
    images.length > 0
      ? [...images, { type: 'text' as const, text: promptText }]
      : promptText;

  let lastError: ParsedUpstreamError = { httpStatus: 500, reason: 'HTTP 500 Unknown error', retryable: false };
  let activeWebSearch = webSearch;
  let searchFallback = false;
  let searchFallbackReason: string | undefined;

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      if (attempt > 0 && !searchFallback) {
        writeSseEvent(res, 'retry', {
          attempt: attempt + 1,
          reason: lastError.reason,
        });
      }

      const createCall = ai.interactions.create({
        model: MODEL_NAME,
        input: inputPayload,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'low' },
        ...(activeWebSearch ? { tools: [{ type: 'google_search' as const }] } : {}),
        stream: true,
        store: false,
      });

      const stream = activeWebSearch
        ? await raceWithTimeout(createCall, 8000, 'HTTP 408 Web Search grounding timeout')
        : await createCall;

      writeSseEvent(res, 'meta', {
        model: MODEL_NAME,
        httpStatus: 200,
        attempt: attempt + 1,
        searchFallback,
        searchFallbackReason,
      });

      let emittedAny = false;
      let citations: Array<{ url: string; title?: string }> = [];

      for await (const event of stream) {
        if (event.event_type === 'step.delta' && event.delta.type === 'text' && event.delta.text) {
          emittedAny = true;
          writeSseEvent(res, 'delta', { text: event.delta.text });
        } else if (event.event_type === 'interaction.completed') {
          const steps = (event as { interaction?: { steps?: unknown } }).interaction?.steps;
          citations = extractCitationsFromSteps(steps);
        }
      }

      if (!emittedAny) {
        throw new Error('Empty stream received from Pulse');
      }

      if (citations.length > 0) {
        writeSseEvent(res, 'citations', { sources: citations });
      }
      writeSseEvent(res, 'done', { ok: true, model: MODEL_NAME });
      res.end();
      return;
    } catch (err) {
      lastError = parseUpstreamError(err);
      if (activeWebSearch && (lastError.httpStatus === 429 || lastError.httpStatus === 408 || lastError.httpStatus === 403)) {
        activeWebSearch = false;
        searchFallback = true;
        searchFallbackReason =
          lastError.httpStatus === 429
            ? 'Live Web Search quota exceeded (HTTP 429) — answered via Online AI without web search'
            : lastError.httpStatus === 408
            ? 'Live Web Search timed out (HTTP 408) — answered via Online AI without web search'
            : 'Live Web Search unavailable (HTTP 403) — answered via Online AI without web search';
        continue;
      }
      if (!lastError.retryable || attempt === 2) break;
      await sleep(700 * (attempt + 1));
    }
  }

  writeSseEvent(res, 'error', {
    httpStatus: lastError.httpStatus,
    reason: lastError.reason,
  });
  res.end();
});

app.post('/api/voxq/stream', async (req: Request, res: Response) => {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const ai = getGeminiClient();
  if (!ai) {
    writeSseEvent(res, 'error', {
      httpStatus: 503,
      reason: 'HTTP 503 GEMINI_API_KEY not configured on server',
    });
    res.end();
    return;
  }

  const question = sanitizeText(req.body?.question, 2500);
  const courseCode = sanitizeText(req.body?.courseCode, 40) || '';
  const useCourseContext = req.body?.useCourseContext !== false;
  const notesText = useCourseContext ? sanitizeText(req.body?.notesText, 24000) : '';
  const images = parseAttachedImages(req.body?.images);
  const historyText = buildCompactHistoryText(req.body?.history, 8);
  const webSearch = Boolean(req.body?.webSearch);

  if (!question) {
    writeSseEvent(res, 'error', { httpStatus: 400, reason: 'HTTP 400 Empty question' });
    res.end();
    return;
  }

  const systemInstruction = `You are VoxQ, an open-ended, knowledgeable, and articulate AI assistant inside NotePulse + SyllabiQ.
- You can freely answer BOTH course-related questions AND completely general, interdisciplinary, or everyday questions.
- Optional course notes may be attached below; use them when genuinely relevant to the user's question, and otherwise answer from broad knowledge without complaining about missing notes.
- Give clear, structured, well-paced answers suitable for both reading and voice replay (avoid noisy ASCII tables when clean bullets or concise paragraphs read better).`;

  const promptParts: string[] = [];
  if (notesText) {
    promptParts.push(
      `Optional Attached Course Context${courseCode ? ` (${courseCode})` : ''}:\n${notesText}`
    );
  }
  if (historyText) {
    promptParts.push(`Recent Conversation:\n${historyText}`);
  }
  promptParts.push(`User Question: ${question}`);

  const promptText = promptParts.join('\n\n');
  const inputPayload =
    images.length > 0 && useCourseContext
      ? [...images, { type: 'text' as const, text: promptText }]
      : promptText;

  let lastError: ParsedUpstreamError = { httpStatus: 500, reason: 'HTTP 500 Unknown error', retryable: false };
  let activeWebSearch = webSearch;
  let searchFallback = false;
  let searchFallbackReason: string | undefined;

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      if (attempt > 0 && !searchFallback) {
        writeSseEvent(res, 'retry', {
          attempt: attempt + 1,
          reason: lastError.reason,
        });
      }

      const createCall = ai.interactions.create({
        model: MODEL_NAME,
        input: inputPayload,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'low' },
        ...(activeWebSearch ? { tools: [{ type: 'google_search' as const }] } : {}),
        stream: true,
        store: false,
      });

      const stream = activeWebSearch
        ? await raceWithTimeout(createCall, 8000, 'HTTP 408 Web Search grounding timeout')
        : await createCall;

      writeSseEvent(res, 'meta', {
        model: MODEL_NAME,
        httpStatus: 200,
        attempt: attempt + 1,
        contextUsed: Boolean(notesText),
        searchFallback,
        searchFallbackReason,
      });

      let emittedAny = false;
      let citations: Array<{ url: string; title?: string }> = [];

      for await (const event of stream) {
        if (event.event_type === 'step.delta' && event.delta.type === 'text' && event.delta.text) {
          emittedAny = true;
          writeSseEvent(res, 'delta', { text: event.delta.text });
        } else if (event.event_type === 'interaction.completed') {
          const steps = (event as { interaction?: { steps?: unknown } }).interaction?.steps;
          citations = extractCitationsFromSteps(steps);
        }
      }

      if (!emittedAny) {
        throw new Error('Empty stream received from VoxQ');
      }

      if (citations.length > 0) {
        writeSseEvent(res, 'citations', { sources: citations });
      }
      writeSseEvent(res, 'done', { ok: true, model: MODEL_NAME });
      res.end();
      return;
    } catch (err) {
      lastError = parseUpstreamError(err);
      if (activeWebSearch && (lastError.httpStatus === 429 || lastError.httpStatus === 408 || lastError.httpStatus === 403)) {
        activeWebSearch = false;
        searchFallback = true;
        searchFallbackReason =
          lastError.httpStatus === 429
            ? 'Live Web Search quota exceeded (HTTP 429) — answered via Online AI without web search'
            : lastError.httpStatus === 408
            ? 'Live Web Search timed out (HTTP 408) — answered via Online AI without web search'
            : 'Live Web Search unavailable (HTTP 403) — answered via Online AI without web search';
        continue;
      }
      if (!lastError.retryable || attempt === 2) break;
      await sleep(700 * (attempt + 1));
    }
  }

  writeSseEvent(res, 'error', {
    httpStatus: lastError.httpStatus,
    reason: lastError.reason,
  });
  res.end();
});

// Unknown API route guard
app.all('/api/*', (_req: Request, res: Response) => {
  res.status(404).json({ ok: false, httpStatus: 404, reason: 'HTTP 404 API route not found' });
});

async function startServer(): Promise<void> {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexHtml = path.resolve(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found. Run npm run build.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`NotePulse + SyllabiQ server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
