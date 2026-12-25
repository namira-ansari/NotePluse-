import type {
  StudyPack,
  SyllabiQConfig,
  SyllabiQOutput,
  SyllabiQSource,
  TopicTreeNode,
} from '../types';

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'that', 'this', 'with', 'from', 'are', 'was', 'were',
  'have', 'has', 'had', 'not', 'but', 'you', 'your', 'can', 'will', 'into',
  'when', 'where', 'which', 'their', 'they', 'them', 'then', 'than', 'also',
  'each', 'more', 'most', 'such', 'used', 'using', 'use', 'one', 'two', 'three',
  'only', 'over', 'some', 'many', 'about', 'after', 'before', 'between', 'mode',
  'high', 'low', 'time', 'data', 'all', 'its', 'may', 'new', 'per', 'via',
]);

function extractSentences(text: string): string[] {
  return text
    .replace(/^#+\s*/gm, '')
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.replace(/^[-*•]\s*/, '').replace(/\s+/g, ' ').trim())
    .filter((s) => s.length >= 28 && s.length <= 240);
}

function extractHeadings(text: string): Array<{ title: string; body: string }> {
  const sections: Array<{ title: string; body: string }> = [];
  const lines = text.split('\n');
  let currentTitle = 'Core Concepts';
  let buffer: string[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    const headingMatch = line.match(/^#{1,3}\s+(.+)$/);
    if (headingMatch) {
      if (buffer.length > 0) {
        sections.push({ title: currentTitle, body: buffer.join('\n') });
        buffer = [];
      }
      currentTitle = headingMatch[1].replace(/[#*`]/g, '').trim();
    } else if (line && line !== '---') {
      buffer.push(line);
    }
  }
  if (buffer.length > 0) {
    sections.push({ title: currentTitle, body: buffer.join('\n') });
  }
  return sections;
}

function extractKeywords(text: string, limit = 16): string[] {
  const counts = new Map<string, number>();
  const matches = text.match(/\b[A-Za-z][A-Za-z0-9_-]{3,20}\b/g) || [];
  for (const word of matches) {
    const lower = word.toLowerCase();
    if (STOP_WORDS.has(lower)) continue;
    if (/^\d+$/.test(lower)) continue;
    counts.set(word, (counts.get(word) || 0) + 1);
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([w]) => w);
}

export function buildFallbackStudyPack(
  notesText: string,
  courseCode: string,
  reason: string
): StudyPack {
  const safeText = notesText.trim() || 'No attached text provided. Paste lecture notes to extract detailed study materials.';
  const sections = extractHeadings(safeText).slice(0, 4);
  const allSentences = extractSentences(safeText);
  const keywords = extractKeywords(safeText, 18);

  const title = sections[0]?.title || `${courseCode || 'Course'} Study Pack`;

  const cheatSheet = (sections.length > 0 ? sections : [{ title: 'Key Material', body: safeText }]).map(
    (sec) => {
      const secBullets = extractSentences(sec.body).slice(0, 4);
      const secTerms = extractKeywords(sec.body, 4);
      return {
        heading: sec.title,
        bullets: secBullets.length > 0 ? secBullets : [sec.body.slice(0, 160)],
        keyTerms: secTerms.length > 0 ? secTerms : keywords.slice(0, 3),
      };
    }
  );

  const mnemonics = cheatSheet.slice(0, 3).map((sec) => {
    const terms = sec.keyTerms.slice(0, 4);
    const acronym = terms.map((t) => t[0]?.toUpperCase() || 'K').join('');
    return {
      concept: sec.heading,
      phrase: acronym.length >= 2 ? `${acronym} — "${terms.join(' · ')}"` : `Anchor: ${sec.heading}`,
      breakdown: terms.map((t) => `${t[0]?.toUpperCase()}: ${t}`).join(' | ') || sec.bullets[0] || '',
      tip: 'Say the initials aloud before writing short answers to recall each sub-point cleanly.',
    };
  });

  const treeChildren: TopicTreeNode[] = cheatSheet.map((sec, idx) => ({
    id: `branch-${idx}`,
    title: sec.heading,
    tag: `${sec.keyTerms.length} terms`,
    summary: sec.bullets[0] || `Core ideas under ${sec.heading}.`,
    children: sec.bullets.slice(0, 3).map((b, bIdx) => ({
      id: `leaf-${idx}-${bIdx}`,
      title: sec.keyTerms[bIdx] || `Point ${bIdx + 1}`,
      summary: b,
    })),
  }));

  const tldr = allSentences.slice(0, 6);
  if (tldr.length < 5) {
    while (tldr.length < Math.min(5, Math.max(1, keywords.length))) {
      tldr.push(`Review key concept: ${keywords[tldr.length]}`);
    }
  }

  const quiz = cheatSheet.slice(0, 5).map((sec, idx) => {
    const targetTerm = sec.keyTerms[0] || keywords[idx] || 'Primary concept';
    const distractors = keywords.filter((k) => k !== targetTerm).slice(idx, idx + 3);
    while (distractors.length < 3) {
      distractors.push(`Alternative concept ${distractors.length + 1}`);
    }
    const options = [targetTerm, ...distractors];
    const correctIndex = idx % 4;
    const rotated = [...options];
    [rotated[0], rotated[correctIndex]] = [rotated[correctIndex], rotated[0]];
    const clue = (sec.bullets[0] || sec.heading).replace(new RegExp(targetTerm, 'gi'), '_____');
    return {
      id: `fb-q-${idx + 1}`,
      question: `In "${sec.heading}", which term best completes: "${clue.slice(0, 150)}"?`,
      options: rotated,
      correctIndex,
      explanation: `Parsed locally from your attached notes under "${sec.heading}". Review: ${sec.bullets[0] || targetTerm}`,
    };
  });

  while (quiz.length < 5) {
    const i = quiz.length;
    const term = keywords[i % Math.max(1, keywords.length)] || `Concept ${i + 1}`;
    quiz.push({
      id: `fb-q-${i + 1}`,
      question: `Which of the following key terms appears directly in the attached ${courseCode || 'course'} notes?`,
      options: [term, 'Photosynthetic Calvin Cycle', 'Plate Tectonic Subduction', 'Baroque Counterpoint'],
      correctIndex: 0,
      explanation: `"${term}" was extracted directly from your attached notes during local fallback generation.`,
    });
  }

  return {
    title,
    courseCode: courseCode || 'COURSE-101',
    generatedAt: Date.now(),
    sourceLabel: 'Local deterministic fallback',
    isFallback: true,
    fallbackReason: reason,
    cheatSheet,
    mnemonics,
    topicTree: {
      id: 'root',
      title,
      tag: courseCode || 'Root',
      summary: `Hierarchical breakdown extracted locally from attached notes (${reason}).`,
      children: treeChildren,
    },
    tldr: tldr.slice(0, 7),
    quiz: quiz.slice(0, 5),
  };
}

export function buildFallbackPulseReply(
  question: string,
  notesText: string
): { content: string; isOffTopic: boolean } {
  const qLower = question.toLowerCase();
  const qTokens = qLower
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));

  const notesLower = notesText.toLowerCase();
  const matchedTokens = qTokens.filter((t) => notesLower.includes(t));
  const overlapRatio = qTokens.length > 0 ? matchedTokens.length / qTokens.length : 0;

  if (!notesText.trim() || overlapRatio < 0.25) {
    return {
      isOffTopic: true,
      content: `Outside attached course material: Your question "${question}" does not appear in the currently attached course notes. Pulse only answers strictly from the attached topic — click "Ask VoxQ" below to send this question to Tab 3 (VoxQ) for an open-ended answer.`,
    };
  }

  const sentences = extractSentences(notesText);
  const scored = sentences
    .map((s) => {
      const sLower = s.toLowerCase();
      const hits = matchedTokens.filter((t) => sLower.includes(t)).length;
      return { s, hits };
    })
    .filter((x) => x.hits > 0)
    .sort((a, b) => b.hits - a.hits)
    .slice(0, 4)
    .map((x) => `- ${x.s}`);

  if (scored.length === 0) {
    return {
      isOffTopic: true,
      content: `Outside attached course material: I could not find matching lines for "${question}" in the attached notes. Use the "Ask VoxQ" handoff button to ask Tab 3 directly.`,
    };
  }

  return {
    isOffTopic: false,
    content: `Based on the attached course material (local fallback extraction):\n\n${scored.join('\n')}\n\nMatched terms: ${matchedTokens.slice(0, 6).join(', ')}.`,
  };
}

export function buildFallbackVoxqReply(
  question: string,
  notesText: string,
  useCourseContext: boolean,
  reason: string
): { content: string; contextUsed: boolean } {
  if (useCourseContext && notesText.trim()) {
    const pulseCheck = buildFallbackPulseReply(question, notesText);
    if (!pulseCheck.isOffTopic) {
      return {
        contextUsed: true,
        content: `${pulseCheck.content}\n\n(Note: Running in honest local fallback because ${reason}. Reconnect or verify your Gemini API key for full open-ended synthesis.)`,
      };
    }
  }
  return {
    contextUsed: false,
    content: `I could not reach the online Gemini service (${reason}). While in local fallback mode, I can still search and quote lines from your attached course notes, or retry once the API responds with HTTP 200 OK.`,
  };
}

export function buildFallbackSyllabiQ(
  sources: SyllabiQSource[],
  courseCode: string,
  config: SyllabiQConfig,
  reason: string
): SyllabiQOutput {
  const active = sources.filter((s) => s.enabled && s.content.trim());
  const sourcePool = active.length > 0 ? active : [{ id: 's', title: 'Attached Notes', content: 'Core course concepts', enabled: true, origin: 'paste' as const }];

  const partA = Array.from({ length: config.partACount }).map((_, idx) => {
    const src = sourcePool[idx % sourcePool.length];
    const kws = extractKeywords(src.content, 8);
    const term = kws[idx % Math.max(1, kws.length)] || `Concept ${idx + 1}`;
    const sents = extractSentences(src.content);
    const answer = sents.find((s) => s.toLowerCase().includes(term.toLowerCase())) || sents[0] || `Define ${term} with reference to ${src.title}.`;
    return {
      number: idx + 1,
      question: `Define or state the primary role of "${term}" as discussed in ${src.title}.`,
      answerKey: answer,
      sourceTag: src.title,
      bloomLevel: idx % 2 === 0 ? 'Remember' : 'Understand',
    };
  });

  const categories: Array<'Analytical' | 'Comparative' | 'Programming' | 'Design'> = [
    'Analytical',
    'Comparative',
    'Programming',
    'Design',
  ];

  const partB = Array.from({ length: config.partBCount }).map((_, idx) => {
    const src = sourcePool[idx % sourcePool.length];
    const kws = extractKeywords(src.content, 10);
    const termA = kws[0] || 'Component A';
    const termB = kws[1] || 'Component B';
    const cat = categories[idx % categories.length];
    return {
      number: idx + 1,
      question:
        cat === 'Comparative'
          ? `Compare and contrast ${termA} and ${termB} with suitable technical parameters from ${src.title}.`
          : cat === 'Programming'
          ? `Write a clear step-by-step algorithm or code snippet illustrating ${termA} and analyze its complexity.`
          : cat === 'Design'
          ? `Design a structured workflow or block diagram applying ${termA} and ${termB} for a practical scenario.`
          : `Analyze the architecture and working principle of ${termA}, highlighting key trade-offs.`,
      category: cat,
      rubricPoints: [
        `Clear core concept / definition (1 mark)`,
        `Technical explanation or comparison points (1 mark)`,
        `Accurate diagram, trace, or code logic (1 mark)`,
        `Trade-offs, complexity, or edge-case justification (1 mark)`,
      ],
      sampleAnswer: `Ground the response in ${src.title} covering ${termA}${termB ? ` and ${termB}` : ''}.`,
      sourceTag: src.title,
      bloomLevel: cat === 'Design' ? 'Create' : cat === 'Comparative' ? 'Evaluate' : 'Analyze',
      marks: 4,
    };
  });

  return {
    paperTitle: config.examTitle || 'Internal Assessment Question Paper',
    institutionHeader: config.institutionHeader || 'Department of Computer Science & Engineering',
    courseCode: courseCode || 'COURSE-101',
    duration: config.duration || '90 Minutes',
    totalMarks: partA.length * 1 + partB.length * 4,
    instructions: [
      'Answer all questions in Part A (1 mark each) concisely.',
      'Answer all questions in Part B (4 marks each) with structured explanations, comparisons, or code.',
    ],
    partA,
    partB,
    generatedAt: Date.now(),
    isFallback: true,
    fallbackReason: reason,
    sourceNames: sourcePool.map((s) => s.title),
  };
}
