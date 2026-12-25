import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  TextRun,
} from 'docx';
import type { StudyMode, StudyPack, TopicTreeNode } from '../types';
import { triggerBlobDownload } from './exportDocx';

function safeSlug(raw: string): string {
  return (raw || 'NotePulse').replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 48) || 'NotePulse';
}

function isTrailingEmptyParagraph(p: Paragraph): boolean {
  const obj = p as unknown as { root?: Array<{ rootKey?: string }> };
  const children = obj?.root;
  if (!Array.isArray(children)) return false;
  const contentNodes = children.filter((node) => node && node.rootKey !== 'w:pPr');
  return contentNodes.length === 0;
}

function parseInlineRuns(text: string, baseColor = '1E293B', size = 20): TextRun[] {
  const runs: TextRun[] = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      runs.push(new TextRun({ text: text.slice(lastIndex, match.index), size, color: baseColor }));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      runs.push(new TextRun({ text: token.slice(2, -2), bold: true, size, color: '0F172A' }));
    } else if (token.startsWith('`') && token.endsWith('`')) {
      runs.push(
        new TextRun({
          text: token.slice(1, -1),
          font: 'Consolas',
          size: Math.max(16, size - 2),
          color: '6D28D9',
        })
      );
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    runs.push(new TextRun({ text: text.slice(lastIndex), size, color: baseColor }));
  }
  return runs.length > 0 ? runs : [new TextRun({ text, size, color: baseColor })];
}

function flattenTopicTreeLines(node: TopicTreeNode, depth = 0, out: string[] = []): string[] {
  const indent = '  '.repeat(depth);
  const branchPrefix = depth === 0 ? '' : '├─ ';
  const tag = node.tag ? ` [${node.tag}]` : '';
  out.push(`${indent}${branchPrefix}${node.title}${tag}: ${node.summary}`);
  if (node.children) {
    node.children.forEach((child) => flattenTopicTreeLines(child, depth + 1, out));
  }
  return out;
}

export function studyModeLabel(mode: StudyMode): string {
  switch (mode) {
    case 'cheatsheet':
      return 'Cheat Sheet';
    case 'mnemonics':
      return 'Mnemonics';
    case 'tree':
      return 'Topic Tree';
    case 'tldr':
      return 'TL;DR Summary';
    case 'quiz':
      return 'MCQ Quiz';
  }
}

export function formatStudyPackModeText(pack: StudyPack, mode: StudyMode): string {
  const lines: string[] = [];
  lines.push(`${pack.title} — ${studyModeLabel(mode)}`);
  lines.push(`Course: ${pack.courseCode} | Source: ${pack.isFallback ? `Fallback (${pack.fallbackReason})` : pack.sourceLabel}`);
  lines.push('='.repeat(56));
  lines.push('');

  if (mode === 'cheatsheet') {
    pack.cheatSheet.forEach((sec) => {
      lines.push(sec.heading);
      sec.bullets.forEach((b) => lines.push(`  • ${b}`));
      if (sec.keyTerms.length > 0) {
        lines.push(`  Key terms: ${sec.keyTerms.join(', ')}`);
      }
      lines.push('');
    });
  } else if (mode === 'mnemonics') {
    pack.mnemonics.forEach((m, i) => {
      lines.push(`${i + 1}. ${m.concept}`);
      lines.push(`   Mnemonic: ${m.phrase}`);
      lines.push(`   Breakdown: ${m.breakdown}`);
      lines.push(`   Recall tip: ${m.tip}`);
      lines.push('');
    });
  } else if (mode === 'tree') {
    lines.push(...flattenTopicTreeLines(pack.topicTree));
  } else if (mode === 'tldr') {
    pack.tldr.forEach((item, i) => {
      lines.push(`${i + 1}. ${item}`);
    });
  } else if (mode === 'quiz') {
    pack.quiz.forEach((q, i) => {
      lines.push(`Q${i + 1}. ${q.question}`);
      q.options.forEach((opt, oi) => {
        lines.push(`   ${String.fromCharCode(65 + oi)}. ${opt}`);
      });
      lines.push(`   Answer: ${String.fromCharCode(65 + q.correctIndex)} — ${q.explanation}`);
      lines.push('');
    });
  }

  return lines.join('\n').trim();
}

export async function downloadStudyPackDocx(pack: StudyPack, mode: StudyMode): Promise<void> {
  const modeTitle = studyModeLabel(mode);
  const children: Paragraph[] = [
    new Paragraph({
      alignment: AlignmentType.LEFT,
      spacing: { after: 40 },
      children: [
        new TextRun({
          text: `${pack.courseCode} · ${pack.isFallback ? `Fallback (${pack.fallbackReason})` : pack.sourceLabel}`,
          size: 18,
          color: '64748B',
        }),
      ],
    }),
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      spacing: { after: 80 },
      border: { bottom: { color: 'CBD5E1', space: 6, style: BorderStyle.SINGLE, size: 8 } },
      children: [
        new TextRun({
          text: `${pack.title} — ${modeTitle}`,
          bold: true,
          size: 28,
          color: '0F172A',
        }),
      ],
    }),
  ];

  if (mode === 'cheatsheet') {
    pack.cheatSheet.forEach((sec, idx) => {
      children.push(
        new Paragraph({
          spacing: { before: idx === 0 ? 120 : 160, after: 40 },
          keepNext: true,
          children: [new TextRun({ text: sec.heading, bold: true, size: 22, color: '0F172A' })],
        })
      );
      sec.bullets.forEach((b) => {
        children.push(
          new Paragraph({
            spacing: { after: 30 },
            indent: { left: 260 },
            children: parseInlineRuns(`• ${b}`, '1E293B', 19),
          })
        );
      });
      if (sec.keyTerms.length > 0) {
        children.push(
          new Paragraph({
            spacing: { before: 30, after: 60 },
            indent: { left: 260 },
            children: [
              new TextRun({ text: 'Key Terms: ', bold: true, size: 18, color: '6D28D9' }),
              new TextRun({ text: sec.keyTerms.join(' · '), size: 18, color: '475569' }),
            ],
          })
        );
      }
    });
  } else if (mode === 'mnemonics') {
    pack.mnemonics.forEach((m, idx) => {
      children.push(
        new Paragraph({
          spacing: { before: idx === 0 ? 120 : 150, after: 20 },
          keepNext: true,
          children: [new TextRun({ text: `${idx + 1}. ${m.concept}`, bold: true, size: 20, color: '047857' })],
        }),
        new Paragraph({
          spacing: { after: 30 },
          indent: { left: 240 },
          children: [new TextRun({ text: m.phrase, bold: true, size: 22, color: '0F172A' })],
        }),
        new Paragraph({
          spacing: { after: 20 },
          indent: { left: 240 },
          children: parseInlineRuns(m.breakdown, '334155', 19),
        }),
        new Paragraph({
          spacing: { after: 60 },
          indent: { left: 240 },
          children: [new TextRun({ text: `Recall tip: ${m.tip}`, italics: true, size: 18, color: '64748B' })],
        })
      );
    });
  } else if (mode === 'tree') {
    const addNode = (node: TopicTreeNode, depth: number) => {
      children.push(
        new Paragraph({
          spacing: { before: depth === 0 ? 120 : 50, after: 30 },
          indent: { left: depth * 320 },
          keepLines: true,
          children: [
            new TextRun({
              text: `${depth > 0 ? '▸ ' : ''}${node.title}${node.tag ? ` [${node.tag}]` : ''}: `,
              bold: true,
              size: depth === 0 ? 22 : 19,
              color: depth === 0 ? '6D28D9' : depth === 1 ? '0E7490' : '0F172A',
            }),
            new TextRun({ text: node.summary, size: 19, color: '334155' }),
          ],
        })
      );
      node.children?.forEach((ch) => addNode(ch, depth + 1));
    };
    addNode(pack.topicTree, 0);
  } else if (mode === 'tldr') {
    pack.tldr.forEach((bullet, idx) => {
      children.push(
        new Paragraph({
          spacing: { before: idx === 0 ? 120 : 40, after: 50 },
          indent: { left: 220 },
          children: parseInlineRuns(`${idx + 1}. ${bullet}`, '1E293B', 20),
        })
      );
    });
  } else if (mode === 'quiz') {
    pack.quiz.forEach((q, idx) => {
      children.push(
        new Paragraph({
          spacing: { before: idx === 0 ? 120 : 120, after: 30 },
          keepNext: true,
          children: [
            new TextRun({ text: `Q${idx + 1}. `, bold: true, size: 20, color: '6D28D9' }),
            new TextRun({ text: q.question, bold: true, size: 20, color: '0F172A' }),
          ],
        })
      );
      q.options.forEach((opt, oi) => {
        children.push(
          new Paragraph({
            spacing: { after: 20 },
            indent: { left: 280 },
            children: [
              new TextRun({
                text: `${String.fromCharCode(65 + oi)}. ${opt}`,
                bold: oi === q.correctIndex,
                size: 19,
                color: oi === q.correctIndex ? '047857' : '334155',
              }),
            ],
          })
        );
      });
      children.push(
        new Paragraph({
          spacing: { before: 20, after: 60 },
          indent: { left: 280 },
          children: [
            new TextRun({ text: `Answer (${String.fromCharCode(65 + q.correctIndex)}): `, bold: true, size: 18, color: '047857' }),
            new TextRun({ text: q.explanation, size: 18, color: '475569' }),
          ],
        })
      );
    });
  }

  while (children.length > 0 && isTrailingEmptyParagraph(children[children.length - 1])) {
    children.pop();
  }

  const doc = new Document({
    styles: {
      default: {
        document: {
          run: { font: 'Calibri', size: 20, color: '0F172A' },
          paragraph: { spacing: { after: 0, before: 0, line: 260 } },
        },
      },
    },
    sections: [
      {
        properties: { page: { margin: { top: 720, bottom: 720, left: 780, right: 780 } } },
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  triggerBlobDownload(blob, `${safeSlug(pack.courseCode)}_${safeSlug(modeTitle)}.docx`);
}

export async function downloadMarkdownDocx(params: {
  title: string;
  subtitle?: string;
  content: string;
  filename: string;
}): Promise<void> {
  const children: Paragraph[] = [
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      spacing: { after: 40 },
      children: [new TextRun({ text: params.title, bold: true, size: 26, color: '0F172A' })],
    }),
  ];

  if (params.subtitle) {
    children.push(
      new Paragraph({
        spacing: { after: 120 },
        border: { bottom: { color: 'CBD5E1', space: 6, style: BorderStyle.SINGLE, size: 6 } },
        children: [new TextRun({ text: params.subtitle, size: 18, color: '64748B' })],
      })
    );
  }

  const segments = params.content.split(/(```[\s\S]*?```)/g);
  segments.forEach((seg) => {
    if (seg.startsWith('```') && seg.endsWith('```')) {
      const inner = seg.slice(3, -3);
      const firstNl = inner.indexOf('\n');
      const codeBody = (firstNl >= 0 ? inner.slice(firstNl + 1) : inner).trimEnd();
      codeBody.split('\n').forEach((codeLine) => {
        children.push(
          new Paragraph({
            spacing: { after: 10 },
            indent: { left: 260 },
            children: [
              new TextRun({ text: codeLine || ' ', font: 'Consolas', size: 17, color: '1E293B' }),
            ],
          })
        );
      });
      return;
    }

    seg.split('\n').forEach((raw) => {
      const line = raw.trim();
      if (!line) return;
      const hMatch = line.match(/^(#{1,3})\s+(.+)$/);
      if (hMatch) {
        children.push(
          new Paragraph({
            spacing: { before: 120, after: 40 },
            keepNext: true,
            children: [new TextRun({ text: hMatch[2].replace(/\*\*/g, ''), bold: true, size: 21, color: '0F172A' })],
          })
        );
        return;
      }
      const ulMatch = line.match(/^[-*•]\s+(.+)$/);
      if (ulMatch) {
        children.push(
          new Paragraph({
            spacing: { after: 30 },
            indent: { left: 260 },
            children: parseInlineRuns(`• ${ulMatch[1]}`, '1E293B', 19),
          })
        );
        return;
      }
      children.push(
        new Paragraph({
          spacing: { after: 60 },
          children: parseInlineRuns(line, '1E293B', 20),
        })
      );
    });
  });

  while (children.length > 0 && isTrailingEmptyParagraph(children[children.length - 1])) {
    children.pop();
  }

  const doc = new Document({
    styles: {
      default: {
        document: {
          run: { font: 'Calibri', size: 20, color: '0F172A' },
          paragraph: { spacing: { after: 0, before: 0, line: 260 } },
        },
      },
    },
    sections: [
      {
        properties: { page: { margin: { top: 720, bottom: 720, left: 780, right: 780 } } },
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  triggerBlobDownload(blob, `${safeSlug(params.filename)}.docx`);
}
