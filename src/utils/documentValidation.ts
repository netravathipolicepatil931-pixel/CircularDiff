import JSZip from 'jszip';

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

export function validateUploadFileMeta(file: {
  name: string;
  type: string;
  size: number;
}): 'PDF' | 'DOCX' {
  const lower = file.name.toLowerCase();
  const isPdf = file.type === 'application/pdf' || lower.endsWith('.pdf');
  const isDocx =
    file.type ===
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    lower.endsWith('.docx');

  if (!isPdf && !isDocx) {
    throw new Error('Unsupported file format. Please upload a .pdf or .docx document.');
  }

  if (file.size <= 0) {
    throw new Error('The selected file is empty.');
  }

  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error('File exceeds the 10 MB maximum upload size.');
  }

  return isPdf ? 'PDF' : 'DOCX';
}

export function countMeaningfulChars(text: string): number {
  return text.replace(/\[Page\s+\d+\]/gi, '').replace(/\s+/g, '').length;
}

export function validateExtractedPdfText(text: string, fileName: string): string {
  const cleaned = text.trim();
  if (countMeaningfulChars(cleaned) < 20) {
    throw new Error(
      `No selectable text was found in "${fileName}". Scanned or image-only PDFs are not supported without OCR — please upload a text-based PDF or DOCX file.`
    );
  }
  return cleaned;
}

function decodeBasicXmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(Number(dec)));
}

export function extractParagraphsFromDocxXml(xmlText: string): string {
  if (typeof DOMParser !== 'undefined') {
    const parser = new DOMParser();
    const xmlDoc = parser.parseFromString(xmlText, 'application/xml');
    const parseError = xmlDoc.getElementsByTagName('parsererror');
    if (parseError.length === 0) {
      const paragraphs = Array.from(xmlDoc.getElementsByTagName('w:p'));
      const lines = paragraphs
        .map((p) => {
          const runs = Array.from(p.getElementsByTagName('w:t'));
          return runs.map((r) => r.textContent || '').join('').trim();
        })
        .filter(Boolean);
      return lines.join('\n').trim();
    }
  }

  // Fallback XML extractor for non-DOM environments (Node/Deno E2E verification)
  const pMatches = xmlText.match(/<w:p\b[^>]*>[\s\S]*?<\/w:p>/g) || [];
  const lines = pMatches
    .map((pBlock) => {
      const tMatches = pBlock.match(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g) || [];
      return tMatches
        .map((tTag) => decodeBasicXmlEntities(tTag.replace(/<[^>]+>/g, '')))
        .join('')
        .trim();
    })
    .filter(Boolean);

  return lines.join('\n').trim();
}

export async function extractDocxFromArrayBuffer(
  buffer: ArrayBuffer,
  fileName: string
): Promise<{ text: string; pageCount: number }> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    throw new Error(`"${fileName}" is not a valid DOCX archive.`);
  }

  const docXmlFile = zip.file('word/document.xml');
  if (!docXmlFile) {
    throw new Error(`Invalid DOCX file "${fileName}": missing word/document.xml.`);
  }

  const xmlText = await docXmlFile.async('string');
  const text = extractParagraphsFromDocxXml(xmlText);
  if (countMeaningfulChars(text) < 20) {
    throw new Error(
      `No readable text content found in "${fileName}". Please upload a DOCX file containing selectable text.`
    );
  }

  const lineCount = text.split('\n').filter(Boolean).length;
  return {
    text,
    pageCount: Math.max(1, Math.ceil(lineCount / 24)),
  };
}

export async function computeSha256Hex(buffer: ArrayBuffer): Promise<string> {
  const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function buildImmutableStoragePath(params: {
  userId: string;
  circularRef: string;
  versionNumber: number;
  fileName: string;
}): string {
  const safeUser = params.userId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48) || 'admin';
  const safeRef =
    params.circularRef
      .trim()
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 60) || 'circular';
  const safeName =
    params.fileName
      .trim()
      .replace(/[^a-zA-Z0-9._-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 96) || 'document.pdf';

  return `${safeUser}/${safeRef}/v${params.versionNumber}-${Date.now()}-${safeName}`;
}
