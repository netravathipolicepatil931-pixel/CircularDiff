import {
  CircularClause,
  CircularVersion,
  ExtractedEvent,
  ImportantDateItem,
} from '../types';

export type ClauseDiffStatus = 'unchanged' | 'added' | 'removed' | 'modified';

export interface WordToken {
  text: string;
  type: 'same' | 'added' | 'removed';
}

export interface LineDiffItem {
  type: 'same' | 'added' | 'removed';
  text: string;
  pageRef?: string;
  oldLineNumber?: number;
  newLineNumber?: number;
}

export interface ClauseDiffItem {
  clauseNumber: string;
  heading: string;
  status: ClauseDiffStatus;
  oldClause?: CircularClause;
  newClause?: CircularClause;
  wordTokens?: WordToken[];
  pageRefOld?: string;
  pageRefNew?: string;
}

export interface DeadlineDiffItem {
  title: string;
  status: 'added' | 'removed' | 'modified' | 'unchanged';
  oldDate?: string;
  newDate?: string;
  pageRef?: string;
}

export interface VersionDiffReport {
  oldVersion: CircularVersion;
  newVersion: CircularVersion;
  clauses: ClauseDiffItem[];
  lineDiff: LineDiffItem[];
  deadlineChanges: DeadlineDiffItem[];
  studentFriendlySummary: string;
  keyHighlights: string[];
  pageReferencesCited: string[];
  comparedFromRawText: boolean;
  summary: {
    addedCount: number;
    removedCount: number;
    modifiedCount: number;
    unchangedCount: number;
  };
}

export function computeWordDiff(oldText: string, newText: string): WordToken[] {
  const oldWords = oldText.trim().split(/\s+/).filter(Boolean);
  const newWords = newText.trim().split(/\s+/).filter(Boolean);

  const m = oldWords.length;
  const n = newWords.length;

  if (m === 0 && n === 0) return [];
  if (m * n > 25000) {
    return [
      { text: oldText, type: 'removed' },
      { text: newText, type: 'added' },
    ];
  }

  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (oldWords[i] === newWords[j]) {
        dp[i][j] = 1 + dp[i + 1][j + 1];
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const tokens: WordToken[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (oldWords[i] === newWords[j]) {
      tokens.push({ text: oldWords[i], type: 'same' });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      tokens.push({ text: oldWords[i], type: 'removed' });
      i++;
    } else {
      tokens.push({ text: newWords[j], type: 'added' });
      j++;
    }
  }
  while (i < m) {
    tokens.push({ text: oldWords[i], type: 'removed' });
    i++;
  }
  while (j < n) {
    tokens.push({ text: newWords[j], type: 'added' });
    j++;
  }

  return tokens;
}

/**
 * Computes a line-by-line diff directly on extracted document text while tracking
 * [Page N] markers where available.
 */
export function computeExtractedTextLineDiff(
  oldRawText: string,
  newRawText: string
): LineDiffItem[] {
  const parseLinesWithPage = (raw: string) => {
    const out: Array<{ text: string; pageRef?: string }> = [];
    let currentPage: string | undefined;
    const rawLines = raw.split(/\r?\n/);
    for (const line of rawLines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const pageMarker = trimmed.match(/^\[Page\s+(\d+)\]$/i);
      if (pageMarker) {
        currentPage = `Page ${pageMarker[1]}`;
        continue;
      }
      const inlineMarker = trimmed.match(/^\[Page\s+(\d+)\]\s*(.+)$/i);
      if (inlineMarker) {
        currentPage = `Page ${inlineMarker[1]}`;
        out.push({ text: inlineMarker[2].trim(), pageRef: currentPage });
      } else {
        out.push({ text: trimmed, pageRef: currentPage });
      }
    }
    return out;
  };

  const oldLines = parseLinesWithPage(oldRawText);
  const newLines = parseLinesWithPage(newRawText);
  const m = oldLines.length;
  const n = newLines.length;

  if (m === 0 && n === 0) return [];
  if (m * n > 20000) {
    return [
      ...oldLines.map((l, idx) => ({
        type: 'removed' as const,
        text: l.text,
        pageRef: l.pageRef,
        oldLineNumber: idx + 1,
      })),
      ...newLines.map((l, idx) => ({
        type: 'added' as const,
        text: l.text,
        pageRef: l.pageRef,
        newLineNumber: idx + 1,
      })),
    ];
  }

  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (oldLines[i].text === newLines[j].text) {
        dp[i][j] = 1 + dp[i + 1][j + 1];
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const diff: LineDiffItem[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (oldLines[i].text === newLines[j].text) {
      diff.push({
        type: 'same',
        text: newLines[j].text,
        pageRef: newLines[j].pageRef || oldLines[i].pageRef,
        oldLineNumber: i + 1,
        newLineNumber: j + 1,
      });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      diff.push({
        type: 'removed',
        text: oldLines[i].text,
        pageRef: oldLines[i].pageRef,
        oldLineNumber: i + 1,
      });
      i++;
    } else {
      diff.push({
        type: 'added',
        text: newLines[j].text,
        pageRef: newLines[j].pageRef,
        newLineNumber: j + 1,
      });
      j++;
    }
  }
  while (i < m) {
    diff.push({
      type: 'removed',
      text: oldLines[i].text,
      pageRef: oldLines[i].pageRef,
      oldLineNumber: i + 1,
    });
    i++;
  }
  while (j < n) {
    diff.push({
      type: 'added',
      text: newLines[j].text,
      pageRef: newLines[j].pageRef,
      newLineNumber: j + 1,
    });
    j++;
  }

  return diff;
}

/**
 * Extracts structured sections/clauses directly from raw extracted document text,
 * preserving [Page N] markers where present.
 */
export function extractSectionsFromRawText(rawText: string): CircularClause[] {
  const cleaned = rawText.trim();
  if (!cleaned) return [];

  const lines = cleaned.split(/\r?\n/);
  const sections: CircularClause[] = [];

  let currentPage: string | undefined;
  let activeSection: CircularClause | null = null;
  let autoIdx = 1;

  const flushActive = () => {
    if (activeSection && activeSection.text.trim()) {
      sections.push({
        ...activeSection,
        text: activeSection.text.trim(),
      });
    }
    activeSection = null;
  };

  for (const rawLine of lines) {
    let line = rawLine.trim();
    if (!line) continue;

    // Standalone [Page N] marker
    const standalonePage = line.match(/^\[Page\s+(\d+)\]$/i);
    if (standalonePage) {
      currentPage = `Page ${standalonePage[1]}`;
      continue;
    }

    // Inline [Page N] prefix
    const inlinePage = line.match(/^\[Page\s+(\d+)\]\s*(.+)$/i);
    if (inlinePage) {
      currentPage = `Page ${inlinePage[1]}`;
      line = inlinePage[2].trim();
    }

    // Ignore document masthead lines if followed by numbered clauses, or treat first title cleanly
    const numberedClauseMatch = line.match(
      /^(?:(?:Section|Clause)\s+)?(\d+(?:\.\d+)?)[.):\-\s]+(.+)$/i
    );
    if (numberedClauseMatch) {
      flushActive();
      const clauseNum = numberedClauseMatch[1];
      const rest = numberedClauseMatch[2].trim();
      const colonIdx = rest.indexOf(':');
      const dashIdx = rest.indexOf(' - ');
      const splitIdx =
        colonIdx > 1 && colonIdx < 56
          ? colonIdx
          : dashIdx > 1 && dashIdx < 56
          ? dashIdx
          : -1;

      const heading =
        splitIdx > -1
          ? rest.slice(0, splitIdx).trim()
          : rest.split(/\s+/).slice(0, 5).join(' ').replace(/[.,;:]+$/, '');
      const body =
        splitIdx > -1 ? rest.slice(splitIdx + (colonIdx === splitIdx ? 1 : 3)).trim() : rest;

      activeSection = {
        id: `sec-${clauseNum}-${sections.length + 1}`,
        clauseNumber: clauseNum,
        heading: heading || `Section ${clauseNum}`,
        text: body || rest,
        pageReference: currentPage,
      };
      continue;
    }

    // Heading: content pattern without number (e.g., "Attendance Eligibility: Minimum 75%...")
    const namedColonMatch = line.match(/^([A-Z][A-Za-z0-9 &/()-]{2,48}):\s+(.+)$/);
    if (namedColonMatch) {
      flushActive();
      activeSection = {
        id: `sec-auto-${sections.length + 1}`,
        clauseNumber: String(autoIdx++),
        heading: namedColonMatch[1].trim(),
        text: namedColonMatch[2].trim(),
        pageReference: currentPage,
      };
      continue;
    }

    if (activeSection) {
      activeSection.text = `${activeSection.text} ${line}`.trim();
    } else {
      // Standalone paragraph or header line
      const looksLikeCircularHeader =
        /^(PRESIDENCY|CIRCULAR|PCU\/|OFFICE OF|DATE:|REF:)/i.test(line) && line.length < 120;
      if (looksLikeCircularHeader && sections.length === 0) {
        activeSection = {
          id: `sec-header-0`,
          clauseNumber: 'Header',
          heading: 'Circular Header & Reference',
          text: line,
          pageReference: currentPage,
        };
        flushActive();
      } else {
        activeSection = {
          id: `sec-para-${sections.length + 1}`,
          clauseNumber: String(autoIdx++),
          heading: line.split(/\s+/).slice(0, 5).join(' ').replace(/[.,;:]+$/, '') || 'Section',
          text: line,
          pageReference: currentPage,
        };
      }
    }
  }

  flushActive();
  return sections;
}

function tokenJaccard(a: string, b: string): number {
  const norm = (s: string) =>
    new Set(
      s
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length > 2)
    );
  const setA = norm(a);
  const setB = norm(b);
  if (setA.size === 0 && setB.size === 0) return 1;
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  setA.forEach((t) => {
    if (setB.has(t)) intersection++;
  });
  return intersection / (setA.size + setB.size - intersection);
}

function compareDeadlines(
  oldVersion: CircularVersion,
  newVersion: CircularVersion
): DeadlineDiffItem[] {
  const toMap = (v: CircularVersion) => {
    const map = new Map<string, { title: string; date: string; time?: string; pageRef?: string }>();
    (v.extractedDeadlines || []).forEach((d) => {
      map.set(d.title.trim().toLowerCase(), {
        title: d.title,
        date: d.dueDate,
        time: d.dueTime,
        pageRef: d.pageReference,
      });
    });
    (v.importantDates || []).forEach((d) => {
      const k = d.label.trim().toLowerCase();
      if (!map.has(k)) {
        map.set(k, {
          title: d.label,
          date: d.date,
          pageRef: d.pageReference,
        });
      }
    });
    return map;
  };

  const oldMap = toMap(oldVersion);
  const newMap = toMap(newVersion);

  const results: DeadlineDiffItem[] = [];
  const seen = new Set<string>();

  oldMap.forEach((oldEv, key) => {
    seen.add(key);
    const match = newMap.get(key);
    if (!match) {
      results.push({
        title: oldEv.title,
        status: 'removed',
        oldDate: oldEv.date,
        pageRef: oldEv.pageRef,
      });
    } else if (match.date !== oldEv.date || match.time !== oldEv.time) {
      results.push({
        title: match.title,
        status: 'modified',
        oldDate: oldEv.date,
        newDate: match.date,
        pageRef: match.pageRef || oldEv.pageRef,
      });
    } else {
      results.push({
        title: match.title,
        status: 'unchanged',
        oldDate: oldEv.date,
        newDate: match.date,
        pageRef: match.pageRef || oldEv.pageRef,
      });
    }
  });

  newMap.forEach((newEv, key) => {
    if (!seen.has(key)) {
      results.push({
        title: newEv.title,
        status: 'added',
        newDate: newEv.date,
        pageRef: newEv.pageRef,
      });
    }
  });

  return results;
}

function formatVersionSections(version: CircularVersion): {
  sections: CircularClause[];
  fromRawText: boolean;
} {
  if (version.rawDocumentText && version.rawDocumentText.trim().length > 0) {
    const parsed = extractSectionsFromRawText(version.rawDocumentText);
    if (parsed.length > 0) {
      return { sections: parsed, fromRawText: true };
    }
  }
  return {
    sections: version.clauses || [],
    fromRawText: false,
  };
}

export function buildStudentFriendlyDiffExplanation(params: {
  oldVersion: CircularVersion;
  newVersion: CircularVersion;
  clauses: ClauseDiffItem[];
  deadlineChanges: DeadlineDiffItem[];
}): {
  summary: string;
  highlights: string[];
  pageReferencesCited: string[];
} {
  const { oldVersion, newVersion, clauses, deadlineChanges } = params;
  const added = clauses.filter((c) => c.status === 'added');
  const removed = clauses.filter((c) => c.status === 'removed');
  const modified = clauses.filter((c) => c.status === 'modified');
  const changedDeadlines = deadlineChanges.filter((d) => d.status !== 'unchanged');

  const pageRefs = Array.from(
    new Set(
      [
        ...clauses
          .filter((c) => c.status !== 'unchanged')
          .flatMap((c) => [c.pageRefOld, c.pageRefNew]),
        ...changedDeadlines.map((d) => d.pageRef),
      ].filter((p): p is string => Boolean(p))
    )
  );

  if (
    added.length === 0 &&
    removed.length === 0 &&
    modified.length === 0 &&
    changedDeadlines.length === 0
  ) {
    return {
      summary: `No wording or deadline differences were detected between ${oldVersion.versionLabel} and ${newVersion.versionLabel}.`,
      highlights: ['Extracted document text and dates match across both versions.'],
      pageReferencesCited: pageRefs,
    };
  }

  const parts: string[] = [];
  if (modified.length > 0) {
    parts.push(
      `Updated ${modified.length} section${modified.length > 1 ? 's' : ''} (${modified
        .slice(0, 3)
        .map((m) => `${m.heading}${m.pageRefNew ? ` [${m.pageRefNew}]` : ''}`)
        .join(', ')})`
    );
  }
  if (added.length > 0) {
    parts.push(
      `Added ${added.length} new section${added.length > 1 ? 's' : ''} (${added
        .slice(0, 3)
        .map((a) => `${a.heading}${a.pageRefNew ? ` [${a.pageRefNew}]` : ''}`)
        .join(', ')})`
    );
  }
  if (removed.length > 0) {
    parts.push(
      `Removed ${removed.length} section${removed.length > 1 ? 's' : ''} (${removed
        .slice(0, 3)
        .map((r) => `${r.heading}${r.pageRefOld ? ` [${r.pageRefOld}]` : ''}`)
        .join(', ')})`
    );
  }
  if (changedDeadlines.length > 0) {
    parts.push(
      `${changedDeadlines.length} key date${changedDeadlines.length > 1 ? 's' : ''} updated`
    );
  }

  const highlights: string[] = [];
  for (const m of modified) {
    const ref = m.pageRefNew || m.pageRefOld ? ` (${m.pageRefNew || m.pageRefOld})` : '';
    highlights.push(`Modified "${m.heading}"${ref}: check updated wording in ${newVersion.versionLabel}.`);
  }
  for (const a of added) {
    const ref = a.pageRefNew ? ` (${a.pageRefNew})` : '';
    highlights.push(`Added "${a.heading}"${ref}: "${a.newClause?.text.slice(0, 120)}${(a.newClause?.text.length || 0) > 120 ? '...' : ''}"`);
  }
  for (const r of removed) {
    const ref = r.pageRefOld ? ` (${r.pageRefOld})` : '';
    highlights.push(`Removed "${r.heading}"${ref} from ${oldVersion.versionLabel}.`);
  }
  for (const d of changedDeadlines) {
    const ref = d.pageRef ? ` (${d.pageRef})` : '';
    if (d.status === 'modified') {
      highlights.push(`Date change${ref}: ${d.title} moved from ${d.oldDate} to ${d.newDate}.`);
    } else if (d.status === 'added') {
      highlights.push(`New deadline${ref}: ${d.title} on ${d.newDate}.`);
    } else if (d.status === 'removed') {
      highlights.push(`Removed deadline${ref}: ${d.title} (was ${d.oldDate}).`);
    }
  }

  return {
    summary: `Comparing ${oldVersion.versionLabel} to ${newVersion.versionLabel}: ${parts.join('; ')}.${
      pageRefs.length > 0 ? ` Relevant references: ${pageRefs.join(', ')}.` : ''
    }`,
    highlights,
    pageReferencesCited: pageRefs,
  };
}

export function compareCircularVersions(
  oldVersion: CircularVersion,
  newVersion: CircularVersion
): VersionDiffReport {
  const oldParsed = formatVersionSections(oldVersion);
  const newParsed = formatVersionSections(newVersion);

  const oldSections = oldParsed.sections;
  const newSections = newParsed.sections;

  const matchedNewIndices = new Set<number>();
  const pairs: Array<{ oldClause?: CircularClause; newClause?: CircularClause }> = [];

  // Pass 1: Match by exact section/clause number + similar heading, OR exact heading match
  for (const oldSec of oldSections) {
    const exactIdx = newSections.findIndex((newSec, idx) => {
      if (matchedNewIndices.has(idx)) return false;
      const sameHeading =
        oldSec.heading.trim().toLowerCase() === newSec.heading.trim().toLowerCase();
      const sameClauseNum =
        oldSec.clauseNumber.trim().toLowerCase() === newSec.clauseNumber.trim().toLowerCase();
      if (sameHeading) return true;
      if (sameClauseNum && tokenJaccard(oldSec.text, newSec.text) >= 0.25) return true;
      return false;
    });

    if (exactIdx !== -1) {
      matchedNewIndices.add(exactIdx);
      pairs.push({ oldClause: oldSec, newClause: newSections[exactIdx] });
    } else {
      pairs.push({ oldClause: oldSec, newClause: undefined });
    }
  }

  // Pass 2: Align remaining unmatched old sections with unmatched new sections by text similarity
  // (catches renumbered or retitled sections whose body was modified)
  for (const pair of pairs) {
    if (pair.newClause || !pair.oldClause) continue;
    let bestIdx = -1;
    let bestScore = 0;

    newSections.forEach((newSec, idx) => {
      if (matchedNewIndices.has(idx)) return;
      const combinedScore = Math.max(
        tokenJaccard(pair.oldClause!.text, newSec.text),
        tokenJaccard(pair.oldClause!.heading, newSec.heading) * 0.9
      );
      if (combinedScore > bestScore) {
        bestScore = combinedScore;
        bestIdx = idx;
      }
    });

    if (bestIdx !== -1 && bestScore >= 0.42) {
      matchedNewIndices.add(bestIdx);
      pair.newClause = newSections[bestIdx];
    }
  }

  // Remaining unmatched new sections are genuinely added
  newSections.forEach((newSec, idx) => {
    if (!matchedNewIndices.has(idx)) {
      pairs.push({ oldClause: undefined, newClause: newSec });
    }
  });

  let addedCount = 0;
  let removedCount = 0;
  let modifiedCount = 0;
  let unchangedCount = 0;

  const clauses: ClauseDiffItem[] = pairs.map(({ oldClause, newClause }) => {
    if (!oldClause && newClause) {
      addedCount++;
      return {
        clauseNumber: newClause.clauseNumber,
        heading: newClause.heading,
        status: 'added',
        newClause,
        pageRefNew: newClause.pageReference,
      };
    }

    if (oldClause && !newClause) {
      removedCount++;
      return {
        clauseNumber: oldClause.clauseNumber,
        heading: oldClause.heading,
        status: 'removed',
        oldClause,
        pageRefOld: oldClause.pageReference,
      };
    }

    if (oldClause && newClause) {
      const sameHeading = oldClause.heading.trim() === newClause.heading.trim();
      const sameText =
        oldClause.text.replace(/\s+/g, ' ').trim() ===
        newClause.text.replace(/\s+/g, ' ').trim();

      if (sameHeading && sameText) {
        unchangedCount++;
        return {
          clauseNumber: newClause.clauseNumber,
          heading: newClause.heading,
          status: 'unchanged',
          oldClause,
          newClause,
          pageRefOld: oldClause.pageReference,
          pageRefNew: newClause.pageReference,
        };
      }

      modifiedCount++;
      return {
        clauseNumber: newClause.clauseNumber,
        heading:
          oldClause.heading === newClause.heading
            ? newClause.heading
            : `${oldClause.heading} → ${newClause.heading}`,
        status: 'modified',
        oldClause,
        newClause,
        wordTokens: computeWordDiff(oldClause.text, newClause.text),
        pageRefOld: oldClause.pageReference,
        pageRefNew: newClause.pageReference,
      };
    }

    return {
      clauseNumber: '',
      heading: '',
      status: 'unchanged',
    };
  });

  const deadlineChanges = compareDeadlines(oldVersion, newVersion);
  const lineDiff = computeExtractedTextLineDiff(
    oldVersion.rawDocumentText || '',
    newVersion.rawDocumentText || ''
  );

  const studentExplain = buildStudentFriendlyDiffExplanation({
    oldVersion,
    newVersion,
    clauses,
    deadlineChanges,
  });

  return {
    oldVersion,
    newVersion,
    clauses,
    lineDiff,
    deadlineChanges,
    studentFriendlySummary: studentExplain.summary,
    keyHighlights: studentExplain.highlights,
    pageReferencesCited: studentExplain.pageReferencesCited,
    comparedFromRawText: oldParsed.fromRawText && newParsed.fromRawText,
    summary: {
      addedCount,
      removedCount,
      modifiedCount,
      unchangedCount,
    },
  };
}
