import { Circular, CircularConflict } from '../types';

const TOPIC_KEYWORDS = [
  'registration',
  'practical',
  'examination',
  'exam',
  'viva',
  'submission',
  'project',
  'lab',
  'fee',
  'scholarship',
  'attendance',
  'hall ticket',
  'assessment',
  'internal',
  'internship',
];

function findSentenceAndPage(
  rawText: string,
  pattern: RegExp | string
): { statement: string; pageRef: string } {
  const lines = rawText.split(/\r?\n/);
  let currentPage = 'Page 1';

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    const pageOnly = trimmed.match(/^\[Page\s+(\d+)\]$/i);
    if (pageOnly) {
      currentPage = `Page ${pageOnly[1]}`;
      continue;
    }

    const inlinePage = trimmed.match(/^\[Page\s+(\d+)\]\s*(.+)$/i);
    const content = inlinePage ? inlinePage[2].trim() : trimmed;
    if (inlinePage) {
      currentPage = `Page ${inlinePage[1]}`;
    }

    const matched =
      typeof pattern === 'string'
        ? content.toLowerCase().includes(pattern.toLowerCase())
        : pattern.test(content);

    if (matched) {
      return {
        statement: content.slice(0, 260),
        pageRef: currentPage,
      };
    }
  }

  return {
    statement: '',
    pageRef: 'Page 1',
  };
}

function sharedTopicKeywords(a: string, b: string): string[] {
  const lowerA = a.toLowerCase();
  const lowerB = b.toLowerCase();
  return TOPIC_KEYWORDS.filter((kw) => lowerA.includes(kw) && lowerB.includes(kw));
}

function audiencesPotentiallyOverlap(a: Circular, b: Circular): boolean {
  const isGlobal = (c: Circular) =>
    c.targetSemester === 'All Semesters' ||
    c.department.toLowerCase().includes('all') ||
    c.department.toLowerCase().includes('registrar');

  if (isGlobal(a) || isGlobal(b)) return true;
  if (a.departmentId && b.departmentId && a.departmentId !== b.departmentId) return false;
  if (
    a.targetSemester &&
    b.targetSemester &&
    a.targetSemester !== b.targetSemester
  ) {
    return false;
  }
  return true;
}

/**
 * Deterministic rule-based conflict check across university circulars.
 * Flags potential date, threshold, and instruction contradictions only;
 * administrators always review source documents and decide which circular is authoritative.
 */
export function runRuleBasedConflictCheck(
  target: Circular,
  others: Circular[],
  options: { publishedOnly?: boolean } = {}
): CircularConflict[] {
  const detected: CircularConflict[] = [];
  const targetVer = target.versions[target.versions.length - 1];
  if (!targetVer) return detected;

  if (options.publishedOnly && target.status !== 'Published') {
    return detected;
  }

  const targetText = targetVer.rawDocumentText || '';
  const targetLower = targetText.toLowerCase();
  const targetAttendance = targetLower.match(
    /(\d{2})%\s*(?:mandatory|minimum|lab|overall)?\s*attendance/
  );
  const targetFine = targetLower.match(
    /(?:late\s*(?:fee|fine|penalty)|fine\s*of)\s*(?:rs\.?|inr|₹)?\s*(\d[\d,]*)/
  );

  for (const other of others) {
    if (other.id === target.id || other.status === 'Archived' || other.status === 'Rejected') {
      continue;
    }
    if (options.publishedOnly && other.status !== 'Published') {
      continue;
    }

    const otherVer = other.versions[other.versions.length - 1];
    if (!otherVer) continue;
    if (!audiencesPotentiallyOverlap(target, other)) continue;

    // 1. Overlapping dates on the same date for different exam/category events
    for (const evA of targetVer.extractedDeadlines) {
      for (const evB of otherVer.extractedDeadlines) {
        if (evA.dueDate === evB.dueDate && evA.title.toLowerCase() !== evB.title.toLowerCase()) {
          const bothExams =
            evA.eventType.toLowerCase().includes('exam') &&
            evB.eventType.toLowerCase().includes('exam');
          if (bothExams || target.category === other.category) {
            detected.push({
              id: `conf-rule-${target.id}-${other.id}-${evA.dueDate}`,
              circularAId: target.id,
              circularBId: other.id,
              conflictDescription: `Overlapping ${evA.eventType} / academic schedule on ${evA.dueDate}: "${evA.title}" (${target.referenceNumber}) overlaps with "${evB.title}" (${other.referenceNumber}).`,
              severity: bothExams ? 'High' : 'Medium',
              statementA: `${evA.title} scheduled on ${evA.dueDate}${evA.dueTime ? ` at ${evA.dueTime}` : ''}.`,
              statementB: `${evB.title} scheduled on ${evB.dueDate}${evB.dueTime ? ` at ${evB.dueTime}` : ''}.`,
              pageRefA: evA.pageReference || 'Page 1',
              pageRefB: evB.pageReference || 'Page 1',
              reviewStatus: 'Pending Review',
              resolutionDecision: 'None',
              adminNotes: '',
              detectedBy: 'rule',
              createdAt: new Date().toISOString(),
            });
          }
        }

        // 2. Conflicting dates for the same/highly similar milestone or deadline
        const shared = sharedTopicKeywords(evA.title, evB.title);
        if (
          evA.dueDate !== evB.dueDate &&
          shared.length >= 1 &&
          evA.eventType === evB.eventType
        ) {
          detected.push({
            id: `conf-date-${target.id}-${other.id}-${shared.join('-')}`,
            circularAId: target.id,
            circularBId: other.id,
            conflictDescription: `Conflicting ${evA.eventType} dates for ${shared.join('/')}: ${target.referenceNumber} specifies ${evA.dueDate} while ${other.referenceNumber} specifies ${evB.dueDate}.`,
            severity: 'High',
            statementA: `${evA.title}: due ${evA.dueDate}${evA.dueTime ? ` at ${evA.dueTime}` : ''}.`,
            statementB: `${evB.title}: due ${evB.dueDate}${evB.dueTime ? ` at ${evB.dueTime}` : ''}.`,
            pageRefA: evA.pageReference || 'Page 1',
            pageRefB: evB.pageReference || 'Page 1',
            reviewStatus: 'Pending Review',
            resolutionDecision: 'None',
            adminNotes: '',
            detectedBy: 'rule',
            createdAt: new Date().toISOString(),
          });
        }
      }
    }

    // 3. Conflicting attendance requirement percentages
    const otherText = otherVer.rawDocumentText || '';
    const otherLower = otherText.toLowerCase();
    const otherAttendance = otherLower.match(
      /(\d{2})%\s*(?:mandatory|minimum|lab|overall)?\s*attendance/
    );
    if (targetAttendance && otherAttendance && targetAttendance[1] !== otherAttendance[1]) {
      const locA = findSentenceAndPage(targetText, /(\d{2})%.*attendance/i);
      const locB = findSentenceAndPage(otherText, /(\d{2})%.*attendance/i);
      const clauseA =
        targetVer.clauses.find((c) => c.text.toLowerCase().includes('attendance')) ||
        targetVer.clauses[0];
      const clauseB =
        otherVer.clauses.find((c) => c.text.toLowerCase().includes('attendance')) ||
        otherVer.clauses[0];

      detected.push({
        id: `conf-att-${target.id}-${other.id}`,
        circularAId: target.id,
        circularBId: other.id,
        conflictDescription: `Conflicting attendance requirement: ${targetAttendance[1]}% in ${target.referenceNumber} vs ${otherAttendance[1]}% in ${other.referenceNumber}.`,
        severity: 'High',
        statementA:
          locA.statement || clauseA?.text || `Mentions ${targetAttendance[1]}% attendance.`,
        statementB:
          locB.statement || clauseB?.text || `Mentions ${otherAttendance[1]}% attendance.`,
        pageRefA: locA.statement ? locA.pageRef : clauseA?.pageReference || 'Page 1',
        pageRefB: locB.statement ? locB.pageRef : clauseB?.pageReference || 'Page 1',
        reviewStatus: 'Pending Review',
        resolutionDecision: 'None',
        adminNotes: '',
        detectedBy: 'rule',
        createdAt: new Date().toISOString(),
      });
    }

    // 4. Conflicting late fee / fine amounts
    const otherFine = otherLower.match(
      /(?:late\s*(?:fee|fine|penalty)|fine\s*of)\s*(?:rs\.?|inr|₹)?\s*(\d[\d,]*)/
    );
    if (
      targetFine &&
      otherFine &&
      targetFine[1].replace(/,/g, '') !== otherFine[1].replace(/,/g, '')
    ) {
      const locA = findSentenceAndPage(targetText, /(late\s*(?:fee|fine|penalty)|fine\s*of)/i);
      const locB = findSentenceAndPage(otherText, /(late\s*(?:fee|fine|penalty)|fine\s*of)/i);

      detected.push({
        id: `conf-fee-${target.id}-${other.id}`,
        circularAId: target.id,
        circularBId: other.id,
        conflictDescription: `Conflicting late fee/penalty amount: Rs. ${targetFine[1]} in ${target.referenceNumber} vs Rs. ${otherFine[1]} in ${other.referenceNumber}.`,
        severity: 'Medium',
        statementA: locA.statement || `Specifies late fee/penalty Rs. ${targetFine[1]}.`,
        statementB: locB.statement || `Specifies late fee/penalty Rs. ${otherFine[1]}.`,
        pageRefA: locA.pageRef,
        pageRefB: locB.pageRef,
        reviewStatus: 'Pending Review',
        resolutionDecision: 'None',
        adminNotes: '',
        detectedBy: 'rule',
        createdAt: new Date().toISOString(),
      });
    }

    // 5. Contradictory operational instructions on shared topics (e.g. mandatory/offline vs optional/online/exempted)
    const instructionPairs: Array<{
      topic: RegExp;
      topicLabel: string;
      posA: RegExp;
      posB: RegExp;
      summary: string;
    }> = [
      {
        topic: /\b(submission|report|records?|assignment|form)\b/i,
        topicLabel: 'Submission Mode',
        posA: /\b(in-person|physical\s+copy|hard\s+copy|offline\s+only|printed\s+copy)\b/i,
        posB: /\b(online\s+only|digital\s+only|portal\s+upload\s+only|no\s+hard\s+copy)\b/i,
        summary: 'Conflicting submission mode instructions (physical/hard-copy vs online-only)',
      },
      {
        topic: /\b(exam|examination|viva|practical|lab|assessment)\b/i,
        topicLabel: 'Requirement / Exemption',
        posA: /\b(mandatory|compulsory|strictly\s+required|no\s+exemption)\b/i,
        posB: /\b(exempted|optional|waived|not\s+required|cancelled)\b/i,
        summary: 'Contradictory requirement instructions (mandatory/compulsory vs exempted/optional)',
      },
    ];

    for (const rule of instructionPairs) {
      if (rule.topic.test(targetText) && rule.topic.test(otherText)) {
        const aMatchesPosA = rule.posA.test(targetText) && rule.posB.test(otherText);
        const bMatchesPosA = rule.posB.test(targetText) && rule.posA.test(otherText);
        if (aMatchesPosA || bMatchesPosA) {
          const locA = findSentenceAndPage(targetText, aMatchesPosA ? rule.posA : rule.posB);
          const locB = findSentenceAndPage(otherText, aMatchesPosA ? rule.posB : rule.posA);
          if (locA.statement && locB.statement) {
            detected.push({
              id: `conf-inst-${target.id}-${other.id}-${rule.topicLabel.replace(/\s+/g, '')}`,
              circularAId: target.id,
              circularBId: other.id,
              conflictDescription: `${rule.summary} between ${target.referenceNumber} and ${other.referenceNumber}.`,
              severity: 'Medium',
              statementA: locA.statement,
              statementB: locB.statement,
              pageRefA: locA.pageRef,
              pageRefB: locB.pageRef,
              reviewStatus: 'Pending Review',
              resolutionDecision: 'None',
              adminNotes: '',
              detectedBy: 'rule',
              createdAt: new Date().toISOString(),
            });
          }
        }
      }
    }
  }

  return detected;
}

/**
 * Scans all published circulars pairwise and returns deduplicated potential conflicts.
 */
export function scanPublishedCircularConflicts(circulars: Circular[]): CircularConflict[] {
  const published = circulars.filter((c) => c.status === 'Published');
  const seenKeys = new Set<string>();
  const results: CircularConflict[] = [];

  for (let i = 0; i < published.length; i++) {
    const matches = runRuleBasedConflictCheck(published[i], published.slice(i + 1), {
      publishedOnly: true,
    });
    for (const m of matches) {
      const pairKey = `${[m.circularAId, m.circularBId].sort().join('|')}|${m.conflictDescription}`;
      if (!seenKeys.has(pairKey)) {
        seenKeys.add(pairKey);
        results.push(m);
      }
    }
  }

  return results;
}
