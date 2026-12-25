import mammoth from 'mammoth';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { AttachedImage, UploadedSourceMeta } from '../types';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export const MAX_PDF_PAGES = 25;
export const MAX_EXTRACTED_CHARS = 38000;
export const MAX_IMAGE_DIM = 1024;
export const MAX_IMAGES_ATTACHED = 4;

export interface IngestFileResult {
  kind: 'text' | 'image';
  text?: string;
  meta?: UploadedSourceMeta;
  image?: AttachedImage;
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function truncateCleanly(raw: string, maxChars: number): { text: string; truncated: boolean } {
  const normalized = raw.replace(/\r\n/g, '\n').replace(/\n{4,}/g, '\n\n\n').trim();
  if (normalized.length <= maxChars) {
    return { text: normalized, truncated: false };
  }
  const sliced = normalized.slice(0, maxChars);
  const lastBreak = Math.max(sliced.lastIndexOf('\n\n'), sliced.lastIndexOf('. '));
  return {
    text: (lastBreak > maxChars * 0.8 ? sliced.slice(0, lastBreak + 1) : sliced).trim(),
    truncated: true,
  };
}

async function extractPdfText(file: File): Promise<{ text: string; pages: number; truncated: boolean; warning?: string }> {
  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
  const pdf = await loadingTask.promise;
  const totalPages = pdf.numPages;
  const pagesToRead = Math.min(totalPages, MAX_PDF_PAGES);
  const chunks: string[] = [];
  let charAccum = 0;
  let hitCharLimit = false;

  for (let pageNum = 1; pageNum <= pagesToRead; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const content = await page.getTextContent();
    const pageText = content.items
      .map((item) => ('str' in item ? item.str : ''))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (pageText) {
      chunks.push(`[Page ${pageNum}]\n${pageText}`);
      charAccum += pageText.length;
    }

    if (charAccum >= MAX_EXTRACTED_CHARS) {
      hitCharLimit = true;
      break;
    }
  }

  const combined = chunks.join('\n\n');
  const { text, truncated: slicedTrunc } = truncateCleanly(combined, MAX_EXTRACTED_CHARS);
  const truncated = totalPages > MAX_PDF_PAGES || hitCharLimit || slicedTrunc;

  let warning: string | undefined;
  if (truncated) {
    warning = `PDF capped safely at ${Math.min(pagesToRead, totalPages)}/${totalPages} pages (${text.length.toLocaleString()} chars) to prevent API timeouts.`;
  } else if (!text.trim()) {
    warning = 'No selectable text detected in this PDF (it may be a scanned image PDF). Try attaching screenshots as images.';
  }

  return { text, pages: totalPages, truncated, warning };
}

async function extractDocxText(file: File): Promise<{ text: string; truncated: boolean; warning?: string }> {
  const arrayBuffer = await file.arrayBuffer();
  const result = await mammoth.extractRawText({ arrayBuffer });
  const { text, truncated } = truncateCleanly(result.value || '', MAX_EXTRACTED_CHARS);
  return {
    text,
    truncated,
    warning: truncated
      ? `DOCX text capped at ${text.length.toLocaleString()} chars to keep payloads fast.`
      : undefined,
  };
}

function resizeImageToDataUrl(file: File): Promise<AttachedImage> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`Failed to read image: ${file.name}`));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error(`Invalid image file: ${file.name}`));
      img.onload = () => {
        const scale = Math.min(1, MAX_IMAGE_DIM / Math.max(img.width, img.height));
        const targetW = Math.max(1, Math.round(img.width * scale));
        const targetH = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({
            id: makeId('img'),
            name: file.name,
            mimeType: file.type || 'image/jpeg',
            dataUrl: String(reader.result),
            sizeBytes: file.size,
          });
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);
        const outMime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        const dataUrl = canvas.toDataURL(outMime, 0.84);
        resolve({
          id: makeId('img'),
          name: file.name,
          mimeType: outMime,
          dataUrl,
          sizeBytes: Math.round((dataUrl.length * 3) / 4),
        });
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export async function ingestUploadedFile(file: File): Promise<IngestFileResult> {
  const lower = file.name.toLowerCase();

  if (file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif)$/i.test(lower)) {
    const image = await resizeImageToDataUrl(file);
    return { kind: 'image', image };
  }

  if (lower.endsWith('.pdf') || file.type === 'application/pdf') {
    const { text, pages, truncated, warning } = await extractPdfText(file);
    return {
      kind: 'text',
      text,
      meta: {
        id: makeId('src'),
        name: file.name,
        type: 'pdf',
        chars: text.length,
        pages,
        truncated,
        warning,
      },
    };
  }

  if (
    lower.endsWith('.docx') ||
    file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    const { text, truncated, warning } = await extractDocxText(file);
    return {
      kind: 'text',
      text,
      meta: {
        id: makeId('src'),
        name: file.name,
        type: 'docx',
        chars: text.length,
        truncated,
        warning,
      },
    };
  }

  if (lower.endsWith('.md') || lower.endsWith('.txt') || file.type.startsWith('text/')) {
    const raw = await file.text();
    const { text, truncated } = truncateCleanly(raw, MAX_EXTRACTED_CHARS);
    return {
      kind: 'text',
      text,
      meta: {
        id: makeId('src'),
        name: file.name,
        type: lower.endsWith('.md') ? 'md' : 'txt',
        chars: text.length,
        truncated,
        warning: truncated ? `Document capped at ${text.length.toLocaleString()} chars.` : undefined,
      },
    };
  }

  throw new Error(`Unsupported file type "${file.name}". Upload .txt, .md, .docx, .pdf, or an image.`);
}

export function estimateReadingTimeSaved(
  notesText: string,
  hasStudyPack: boolean
): { rawMinutes: number; packMinutes: number; savedMinutes: number; wordCount: number } {
  const words = notesText.trim() ? notesText.trim().split(/\s+/).length : 0;
  const rawMinutes = Math.max(words > 0 ? 1 : 0, Math.round(words / 200));
  const packMinutes = hasStudyPack
    ? Math.max(1, Math.round(rawMinutes * 0.24))
    : Math.max(words > 0 ? 1 : 0, Math.round(rawMinutes * 0.28));
  const savedMinutes = Math.max(0, rawMinutes - packMinutes);
  return { rawMinutes, packMinutes, savedMinutes, wordCount: words };
}
