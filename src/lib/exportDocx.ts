import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  TextRun,
} from 'docx';
import type { SyllabiQOutput } from '../types';

export function formatExamAsPlainText(paper: SyllabiQOutput, includeKeys: boolean): string {
  const lines: string[] = [];
  lines.push(paper.institutionHeader.toUpperCase());
  lines.push(paper.paperTitle);
  lines.push(`Course Code: ${paper.courseCode}   |   Duration: ${paper.duration}   |   Max Marks: ${paper.totalMarks}`);
  if (paper.isFallback) {
    lines.push(`[Note: Generated via local fallback — ${paper.fallbackReason || 'AI unavailable'}]`);
  }
  lines.push('');
  lines.push('Instructions:');
  paper.instructions.forEach((inst, idx) => {
    lines.push(`  ${idx + 1}. ${inst}`);
  });

  lines.push('');
  lines.push(`PART A — Short Answer Questions (${paper.partA.length} × 1 = ${paper.partA.length} Marks)`);
  lines.push('-'.repeat(64));
  paper.partA.forEach((q) => {
    lines.push(`A${q.number}. ${q.question} [1 Mark]`);
    if (includeKeys) {
      lines.push(`    Answer Key: ${q.answerKey}`);
      lines.push(`    Source: ${q.sourceTag}  |  Bloom: ${q.bloomLevel}`);
    }
  });

  lines.push('');
  lines.push(`PART B — Analytical / Comparative / Programming (${paper.partB.length} × 4 = ${paper.partB.length * 4} Marks)`);
  lines.push('-'.repeat(64));
  paper.partB.forEach((q) => {
    lines.push(`B${q.number}. [${q.category}] ${q.question} [${q.marks} Marks]`);
    if (includeKeys) {
      lines.push(`    Rubric:`);
      q.rubricPoints.forEach((pt) => lines.push(`      - ${pt}`));
      if (q.sampleAnswer) {
        lines.push(`    Model Answer Outline: ${q.sampleAnswer}`);
      }
      lines.push(`    Source: ${q.sourceTag}  |  Bloom: ${q.bloomLevel}`);
    }
  });

  return lines.join('\n').trim();
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadExamAsTxt(paper: SyllabiQOutput, includeKeys: boolean): void {
  const content = formatExamAsPlainText(paper, includeKeys);
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const safeCode = (paper.courseCode || 'exam').replace(/[^a-zA-Z0-9_-]+/g, '_');
  triggerBlobDownload(blob, `${safeCode}_SyllabiQ_Paper.txt`);
}

function isTrailingEmptyParagraph(p: Paragraph): boolean {
  const obj = p as unknown as { root?: Array<{ rootKey?: string; root?: unknown[] }> };
  const children = obj?.root;
  if (!Array.isArray(children)) return false;
  // Filter out w:pPr metadata nodes and check if any run/text content exists
  const contentNodes = children.filter((node) => node && node.rootKey !== 'w:pPr');
  return contentNodes.length === 0;
}

export async function downloadExamAsDocx(paper: SyllabiQOutput, includeKeys: boolean): Promise<void> {
  const children: Paragraph[] = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 60 },
      children: [
        new TextRun({
          text: paper.institutionHeader.toUpperCase(),
          bold: true,
          size: 20,
          color: '334155',
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      heading: HeadingLevel.HEADING_1,
      spacing: { after: 80 },
      children: [
        new TextRun({
          text: paper.paperTitle,
          bold: true,
          size: 30,
          color: '0F172A',
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 140 },
      border: {
        bottom: { color: 'CBD5E1', space: 6, style: BorderStyle.SINGLE, size: 8 },
      },
      children: [
        new TextRun({
          text: `Course Code: ${paper.courseCode}   |   Duration: ${paper.duration}   |   Max Marks: ${paper.totalMarks}`,
          size: 20,
          color: '1E293B',
        }),
      ],
    }),
  ];

  if (paper.isFallback) {
    children.push(
      new Paragraph({
        spacing: { before: 80, after: 80 },
        children: [
          new TextRun({
            text: `Fallback Notice: Compiled locally because online AI returned ${paper.fallbackReason || 'an error'}.`,
            italics: true,
            size: 18,
            color: 'B45309',
          }),
        ],
      })
    );
  }

  // Instructions
  children.push(
    new Paragraph({
      spacing: { before: 120, after: 40 },
      children: [new TextRun({ text: 'General Instructions', bold: true, size: 21, color: '0F172A' })],
    })
  );
  paper.instructions.forEach((inst, idx) => {
    children.push(
      new Paragraph({
        spacing: { after: 40 },
        indent: { left: 280 },
        children: [new TextRun({ text: `${idx + 1}. ${inst}`, size: 19, color: '334155' })],
      })
    );
  });

  // Part A Header
  children.push(
    new Paragraph({
      spacing: { before: 200, after: 80 },
      keepNext: true,
      border: {
        bottom: { color: '94A3B8', space: 3, style: BorderStyle.SINGLE, size: 4 },
      },
      children: [
        new TextRun({
          text: `PART A — Short Answer Questions (${paper.partA.length} × 1 = ${paper.partA.length} Marks)`,
          bold: true,
          size: 22,
          color: '0F172A',
        }),
      ],
    })
  );

  paper.partA.forEach((q, idx) => {
    const isLastInPartA = idx === paper.partA.length - 1;
    children.push(
      new Paragraph({
        spacing: { before: 80, after: includeKeys ? 30 : isLastInPartA ? 60 : 80 },
        keepLines: true,
        keepNext: includeKeys,
        children: [
          new TextRun({ text: `A${q.number}. `, bold: true, size: 20, color: '0F172A' }),
          new TextRun({ text: q.question, size: 20, color: '0F172A' }),
          new TextRun({ text: '  [1 Mark]', bold: true, size: 18, color: '475569' }),
        ],
      })
    );
    if (includeKeys) {
      children.push(
        new Paragraph({
          spacing: { after: isLastInPartA ? 40 : 70 },
          indent: { left: 320 },
          keepLines: true,
          children: [
            new TextRun({ text: 'Answer Key: ', bold: true, size: 18, color: '047857' }),
            new TextRun({ text: `${q.answerKey} `, size: 18, color: '334155' }),
            new TextRun({ text: `(${q.sourceTag} · ${q.bloomLevel})`, italics: true, size: 17, color: '64748B' }),
          ],
        })
      );
    }
  });

  // Part B Header
  children.push(
    new Paragraph({
      spacing: { before: 200, after: 80 },
      keepNext: true,
      border: {
        bottom: { color: '94A3B8', space: 3, style: BorderStyle.SINGLE, size: 4 },
      },
      children: [
        new TextRun({
          text: `PART B — Analytical, Comparative & Programming (${paper.partB.length} × 4 = ${paper.partB.length * 4} Marks)`,
          bold: true,
          size: 22,
          color: '0F172A',
        }),
      ],
    })
  );

  paper.partB.forEach((q, idx) => {
    const isLast = idx === paper.partB.length - 1;
    children.push(
      new Paragraph({
        spacing: { before: 100, after: includeKeys ? 30 : isLast ? 0 : 90 },
        keepLines: true,
        keepNext: includeKeys,
        children: [
          new TextRun({ text: `B${q.number}. `, bold: true, size: 20, color: '0F172A' }),
          new TextRun({ text: `[${q.category}] `, bold: true, size: 18, color: '6D28D9' }),
          new TextRun({ text: q.question, size: 20, color: '0F172A' }),
          new TextRun({ text: `  [${q.marks} Marks]`, bold: true, size: 18, color: '475569' }),
        ],
      })
    );
    if (includeKeys) {
      q.rubricPoints.forEach((pt, pIdx) => {
        children.push(
          new Paragraph({
            spacing: { after: 20 },
            indent: { left: 320 },
            keepLines: true,
            children: [
              new TextRun({ text: `• ${pt}`, size: 18, color: '334155' }),
              ...(pIdx === 0 ? [] : []),
            ],
          })
        );
      });
      if (q.sampleAnswer) {
        children.push(
          new Paragraph({
            spacing: { before: 20, after: isLast ? 0 : 80 },
            indent: { left: 320 },
            keepLines: true,
            children: [
              new TextRun({ text: 'Outline: ', bold: true, size: 18, color: '047857' }),
              new TextRun({ text: `${q.sampleAnswer} `, size: 18, color: '334155' }),
              new TextRun({ text: `(${q.sourceTag} · ${q.bloomLevel})`, italics: true, size: 17, color: '64748B' }),
            ],
          })
        );
      }
    }
  });

  // Strictly strip any trailing empty paragraphs or blank page breaks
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
        properties: {
          page: {
            margin: { top: 720, bottom: 720, left: 780, right: 780 },
          },
        },
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const safeCode = (paper.courseCode || 'exam').replace(/[^a-zA-Z0-9_-]+/g, '_');
  triggerBlobDownload(blob, `${safeCode}_SyllabiQ_Paper.docx`);
}
