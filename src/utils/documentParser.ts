import * as pdfjsLib from 'pdfjs-dist';
import {
  computeSha256Hex,
  extractDocxFromArrayBuffer,
  validateExtractedPdfText,
  validateUploadFileMeta,
} from './documentValidation';

export { computeSha256Hex };

export interface ParsedUploadResult {
  fileName: string;
  fileType: 'PDF' | 'DOCX';
  mimeType: string;
  fileSizeBytes: number;
  fileHash: string;
  extractedText: string;
  pageCount: number;
  blobUrl: string;
}

async function extractPdfText(
  buffer: ArrayBuffer,
  fileName: string
): Promise<{ text: string; pageCount: number }> {
  if (!pdfjsLib.GlobalWorkerOptions.workerSrc && typeof window !== 'undefined') {
    const workerMod = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
    pdfjsLib.GlobalWorkerOptions.workerSrc = workerMod.default;
  }

  let pdf: pdfjsLib.PDFDocumentProxy;
  try {
    const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
    pdf = await loadingTask.promise;
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'Unable to open PDF document.';
    throw new Error(`Could not read PDF "${fileName}": ${detail}`);
  }

  const pageTexts: string[] = [];
  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const content = await page.getTextContent();
    const strings = content.items
      .map((item) => ('str' in item ? item.str : ''))
      .filter(Boolean);
    const joined = strings.join(' ').replace(/\s+/g, ' ').trim();
    if (joined) {
      pageTexts.push(`[Page ${pageNum}]\n${joined}`);
    }
  }

  const text = validateExtractedPdfText(pageTexts.join('\n\n'), fileName);
  return {
    text,
    pageCount: pdf.numPages,
  };
}

export async function parseUploadedDocument(file: File): Promise<ParsedUploadResult> {
  const fileType = validateUploadFileMeta({
    name: file.name,
    type: file.type,
    size: file.size,
  });

  const buffer = await file.arrayBuffer();
  const fileHash = await computeSha256Hex(buffer);
  const blobUrl = URL.createObjectURL(file);

  const mimeType =
    fileType === 'PDF'
      ? 'application/pdf'
      : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

  if (fileType === 'PDF') {
    const { text, pageCount } = await extractPdfText(buffer, file.name);
    return {
      fileName: file.name,
      fileType: 'PDF',
      mimeType,
      fileSizeBytes: file.size,
      fileHash,
      extractedText: text,
      pageCount,
      blobUrl,
    };
  }

  const { text, pageCount } = await extractDocxFromArrayBuffer(buffer, file.name);
  return {
    fileName: file.name,
    fileType: 'DOCX',
    mimeType,
    fileSizeBytes: file.size,
    fileHash,
    extractedText: text,
    pageCount,
    blobUrl,
  };
}

export {
  detectDuplicateCircular,
  findDuplicateCandidates,
  type DuplicateCandidate,
  type DuplicateMatch,
} from './duplicateUtils';
