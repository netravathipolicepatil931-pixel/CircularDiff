import { Circular, CircularCategory } from '../types';

export interface DuplicateCandidate {
  circularId: string;
  referenceNumber: string;
  title: string;
  matchedVersionLabel?: string;
  matchType:
    | 'exact_hash'
    | 'same_circular_hash'
    | 'reference_match'
    | 'metadata_and_content'
    | 'content_similarity';
  similarityScore: number; // 0 to 100
  reasons: string[];
}

export interface DuplicateMatch {
  circularId: string;
  referenceNumber: string;
  title: string;
  reason: string;
  matchType?: DuplicateCandidate['matchType'];
  similarityScore?: number;
}

const STOPWORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'that',
  'this',
  'from',
  'will',
  'are',
  'have',
  'has',
  'all',
  'any',
  'not',
  'must',
  'shall',
  'under',
  'circular',
  'university',
  'students',
  'student',
  'page',
]);

function normalizeTokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/\[Page\s+\d+\]/gi, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOPWORDS.has(w));
}

function jaccardSimilarity(tokensA: string[], tokensB: string[]): number {
  if (tokensA.length === 0 || tokensB.length === 0) return 0;
  const setA = new Set(tokensA);
  const setB = new Set(tokensB);
  let intersection = 0;
  setA.forEach((t) => {
    if (setB.has(t)) intersection++;
  });
  return intersection / (setA.size + setB.size - intersection);
}

function shingle3Similarity(tokensA: string[], tokensB: string[]): number {
  if (tokensA.length < 3 || tokensB.length < 3) {
    return jaccardSimilarity(tokensA, tokensB);
  }
  const makeShingles = (tokens: string[]) => {
    const s = new Set<string>();
    for (let i = 0; i <= tokens.length - 3; i++) {
      s.add(`${tokens[i]}_${tokens[i + 1]}_${tokens[i + 2]}`);
    }
    return s;
  };
  const sA = makeShingles(tokensA);
  const sB = makeShingles(tokensB);
  let intersection = 0;
  sA.forEach((g) => {
    if (sB.has(g)) intersection++;
  });
  const union = sA.size + sB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export function computeContentSimilarity(textA: string, textB: string): number {
  const tokensA = normalizeTokens(textA);
  const tokensB = normalizeTokens(textB);
  if (tokensA.length < 4 || tokensB.length < 4) return 0;

  const tokenSim = jaccardSimilarity(tokensA, tokensB);
  const phraseSim = shingle3Similarity(tokensA, tokensB);
  return Number((tokenSim * 0.55 + phraseSim * 0.45).toFixed(3));
}

export function computeTitleSimilarity(titleA: string, titleB: string): number {
  const tokensA = normalizeTokens(titleA);
  const tokensB = normalizeTokens(titleB);
  if (tokensA.length === 0 || tokensB.length === 0) return 0;
  return Number(jaccardSimilarity(tokensA, tokensB).toFixed(3));
}

function normalizeRefNumber(ref: string): string {
  return ref.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Finds exact file-hash duplicates (SHA-256) and likely duplicate circulars
 * using metadata (circular number, title, category, department, semester)
 * and extracted document text similarity.
 */
export function findDuplicateCandidates(params: {
  fileHash?: string;
  referenceNumber: string;
  title: string;
  departmentId?: string;
  category?: CircularCategory;
  targetSemester?: string;
  rawText?: string;
  supersedingCircularId?: string;
  existingCirculars: Circular[];
}): DuplicateCandidate[] {
  const candidates: DuplicateCandidate[] = [];
  const normRef = normalizeRefNumber(params.referenceNumber || '');
  const trimmedRef = (params.referenceNumber || '').trim().toLowerCase();
  const trimmedTitle = (params.title || '').trim().toLowerCase();
  const rawText = (params.rawText || '').trim();

  for (const cir of params.existingCirculars) {
    if (cir.status === 'Archived') continue;

    const isSelfRevision = Boolean(
      params.supersedingCircularId && cir.id === params.supersedingCircularId
    );

    // 1. Exact SHA-256 file hash match across ANY preserved version
    if (params.fileHash && !params.fileHash.startsWith('sample-hash-')) {
      const hashHit = cir.versions.find(
        (v) => v.fileHash && v.fileHash === params.fileHash
      );
      if (hashHit) {
        candidates.push({
          circularId: cir.id,
          referenceNumber: cir.referenceNumber,
          title: cir.title,
          matchedVersionLabel: hashHit.versionLabel,
          matchType: isSelfRevision ? 'same_circular_hash' : 'exact_hash',
          similarityScore: 100,
          reasons: [
            isSelfRevision
              ? `This file is byte-for-byte identical (SHA-256) to already stored ${hashHit.versionLabel} (${hashHit.fileName}). Upload the revised document instead.`
              : `Exact SHA-256 file checksum match with ${cir.referenceNumber} (${hashHit.versionLabel} · ${hashHit.fileName}).`,
          ],
        });
        continue;
      }
    }

    // When revising a circular intentionally, don't flag its own reference/title/content as a duplicate
    if (isSelfRevision) continue;

    const latest = cir.versions[cir.versions.length - 1];
    const reasons: string[] = [];

    const exactRefMatch =
      Boolean(normRef) &&
      (cir.referenceNumber.trim().toLowerCase() === trimmedRef ||
        normalizeRefNumber(cir.referenceNumber) === normRef);

    const titleSim = computeTitleSimilarity(params.title || '', cir.title);
    const exactTitleMatch =
      trimmedTitle.length > 8 && cir.title.trim().toLowerCase() === trimmedTitle;

    const contentSim =
      rawText.length >= 25 && latest?.rawDocumentText
        ? computeContentSimilarity(rawText, latest.rawDocumentText)
        : 0;

    const sameDept = Boolean(
      params.departmentId && cir.departmentId && params.departmentId === cir.departmentId
    );
    const sameCategory = Boolean(params.category && cir.category === params.category);
    const sameSemester = Boolean(
      params.targetSemester &&
        cir.targetSemester &&
        params.targetSemester === cir.targetSemester
    );

    let metadataBoost = 0;
    if (sameDept) metadataBoost += 10;
    if (sameCategory) metadataBoost += 10;
    if (sameSemester) metadataBoost += 5;

    if (exactRefMatch) {
      reasons.push(`Circular number matches existing record "${cir.referenceNumber}"`);
    }
    if (exactTitleMatch) {
      reasons.push(`Exact title match ("${cir.title}")`);
    } else if (titleSim >= 0.45) {
      reasons.push(`Title similarity ${Math.round(titleSim * 100)}%`);
    }
    if (contentSim >= 0.35) {
      reasons.push(`Extracted content similarity ${Math.round(contentSim * 100)}%`);
    }
    if (sameDept && sameCategory && (titleSim >= 0.35 || contentSim >= 0.35)) {
      reasons.push(`Same department (${cir.department}) & category (${cir.category})`);
    }

    if (exactRefMatch) {
      const score = Math.min(99, Math.round(78 + contentSim * 15 + titleSim * 7));
      candidates.push({
        circularId: cir.id,
        referenceNumber: cir.referenceNumber,
        title: cir.title,
        matchedVersionLabel: latest?.versionLabel,
        matchType: 'reference_match',
        similarityScore: score,
        reasons,
      });
      continue;
    }

    const weightedMetaContent = Math.round(
      contentSim * 60 + titleSim * 30 + (metadataBoost / 25) * 10
    );

    if (
      exactTitleMatch ||
      contentSim >= 0.52 ||
      (titleSim >= 0.55 && (sameDept || sameCategory)) ||
      weightedMetaContent >= 52
    ) {
      const finalScore = exactTitleMatch
        ? Math.max(85, weightedMetaContent)
        : Math.min(98, Math.max(weightedMetaContent, Math.round(contentSim * 100)));

      candidates.push({
        circularId: cir.id,
        referenceNumber: cir.referenceNumber,
        title: cir.title,
        matchedVersionLabel: latest?.versionLabel,
        matchType:
          sameDept || sameCategory || titleSim >= 0.45
            ? 'metadata_and_content'
            : 'content_similarity',
        similarityScore: finalScore,
        reasons,
      });
    }
  }

  return candidates.sort((a, b) => b.similarityScore - a.similarityScore);
}

export function detectDuplicateCircular(params: {
  fileHash?: string;
  referenceNumber: string;
  title: string;
  departmentId?: string;
  category?: CircularCategory;
  targetSemester?: string;
  rawText?: string;
  ignoreCircularId?: string;
  existingCirculars: Circular[];
}): DuplicateMatch | null {
  const matches = findDuplicateCandidates({
    ...params,
    supersedingCircularId: params.ignoreCircularId,
  });

  if (matches.length === 0) return null;
  const top = matches[0];
  return {
    circularId: top.circularId,
    referenceNumber: top.referenceNumber,
    title: top.title,
    reason: top.reasons.join(' · '),
    matchType: top.matchType,
    similarityScore: top.similarityScore,
  };
}
