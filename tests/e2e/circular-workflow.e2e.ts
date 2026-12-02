import assert from 'node:assert/strict';
import test from 'node:test';
import JSZip from 'jszip';
import {
  buildCalendarEvents,
  extractSearchSnippet,
  filterRelevantCircularsForStudent,
  mapRawAiResultToDraft,
} from '../../src/services/circularService';
import {
  Circular,
  CircularStatus,
  CircularVersion,
  UserProfile,
  UserRole,
} from '../../src/types';
import { scanPublishedCircularConflicts } from '../../src/utils/conflictUtils';
import { compareCircularVersions } from '../../src/utils/diffUtils';
import {
  buildImmutableStoragePath,
  computeSha256Hex,
  extractDocxFromArrayBuffer,
  validateExtractedPdfText,
  validateUploadFileMeta,
} from '../../src/utils/documentValidation';
import { findDuplicateCandidates } from '../../src/utils/duplicateUtils';
import { buildIcsCalendarString } from '../../src/utils/icsExport';

async function createSampleDocxBuffer(paragraphs: string[]): Promise<ArrayBuffer> {
  const zip = new JSZip();
  const bodyXml = paragraphs
    .map((p) => {
      const escaped = p
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
      return `<w:p><w:r><w:t>${escaped}</w:t></w:r></w:p>`;
    })
    .join('');

  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>${bodyXml}</w:body>
</w:document>`
  );

  return zip.generateAsync({ type: 'arraybuffer' });
}

test('Stage 3 E2E: validates file formats, rejects scanned PDFs without OCR, and extracts DOCX text', async () => {
  assert.equal(
    validateUploadFileMeta({
      name: 'Exam_Notice_2026.pdf',
      type: 'application/pdf',
      size: 2048,
    }),
    'PDF'
  );
  assert.equal(
    validateUploadFileMeta({
      name: 'Lab_Schedule_2026.docx',
      type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      size: 4096,
    }),
    'DOCX'
  );

  assert.throws(
    () =>
      validateUploadFileMeta({
        name: 'scan.png',
        type: 'image/png',
        size: 1024,
      }),
    /Unsupported file format/
  );

  assert.throws(
    () =>
      validateUploadFileMeta({
        name: 'huge.pdf',
        type: 'application/pdf',
        size: 12 * 1024 * 1024,
      }),
    /10 MB/
  );

  // Scanned PDF with no selectable text must fail honestly rather than pretending OCR works
  assert.throws(
    () => validateExtractedPdfText('[Page 1]\n   \n[Page 2]\n', 'scanned_notice.pdf'),
    /Scanned or image-only PDFs are not supported without OCR/
  );

  const textPdfResult = validateExtractedPdfText(
    '[Page 1]\n1. Final Exam Registration closes on December 14, 2026 at 5:00 PM on the student portal.',
    'text_notice.pdf'
  );
  assert.match(textPdfResult, /December 14, 2026/);

  const docxBuffer = await createSampleDocxBuffer([
    'PRESIDENCY UNIVERSITY CIRCULAR PCU/CSE/2026/099',
    '1. Semester 6 Practical Evaluation will take place on December 18, 2026 in Lab 204.',
    '2. Students must submit lab records by December 15, 2026 at 4:00 PM.',
    '3. Minimum 75% attendance is mandatory for appearing in practical examinations.',
  ]);

  const extracted = await extractDocxFromArrayBuffer(docxBuffer, 'Lab_Schedule_2026.docx');
  assert.match(extracted.text, /December 18, 2026/);
  assert.match(extracted.text, /75% attendance/);

  const sha = await computeSha256Hex(docxBuffer);
  assert.equal(sha.length, 64);

  const storagePath = buildImmutableStoragePath({
    userId: 'admin-user-123',
    circularRef: 'PCU/CSE/2026/099',
    versionNumber: 1,
    fileName: 'Lab Schedule 2026.docx',
  });
  assert.match(storagePath, /^admin-user-123\/PCU_CSE_2026_099\/v1-\d+-Lab_Schedule_2026\.docx$/);
});

test('Stage 3 E2E: full upload -> processing failure & retry -> human review -> edit -> publish workflow', async () => {
  const docxBuffer = await createSampleDocxBuffer([
    'PCU/CSE/2026/105 - End Semester Project Evaluation Schedule',
    '1. Project Report Submission Deadline: Submit final PDF report by December 16, 2026 at 5:00 PM.',
    '2. Viva Voce Examination: Scheduled for December 20, 2026 in Seminar Hall B.',
    '3. Target Audience: B.Tech CSE Semester 6 Final Year Track students.',
  ]);
  const extracted = await extractDocxFromArrayBuffer(docxBuffer, 'Project_Viva_2026.docx');
  const fileHash = await computeSha256Hex(docxBuffer);
  const storagePath = buildImmutableStoragePath({
    userId: 'admin-1',
    circularRef: 'PCU/CSE/2026/105',
    versionNumber: 1,
    fileName: 'Project_Viva_2026.docx',
  });

  // Step 1: Initial upload saved in DB with status = 'Processing' (never auto-published)
  let version: CircularVersion = {
    id: 'ver-e2e-1',
    versionNumber: 1,
    versionLabel: 'v1.0',
    publishedAt: '',
    uploadedAt: '2026-12-02T09:00:00.000Z',
    uploadedBy: 'Dr. Priya Nair',
    fileName: 'Project_Viva_2026.docx',
    fileType: 'DOCX',
    fileHash,
    fileSizeBytes: docxBuffer.byteLength,
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    storagePath,
    processingStatus: 'AI Processing',
    rawDocumentText: extracted.text,
    clauses: [],
    shortSummary: '',
    aiSummary: '',
    studentExplanation: '',
    targetAudienceText: 'B.Tech CSE Semester 6 students',
    importantDates: [],
    requiredActions: [],
    importantInstructions: [],
    changeNote: 'Initial circular upload.',
    extractedDeadlines: [],
    translations: {},
    analysisSource: 'manual',
  };

  let circular: Circular = {
    id: 'cir-e2e-1',
    referenceNumber: 'PCU/CSE/2026/105',
    title: 'End Semester Project Evaluation Schedule',
    departmentId: 'dept-cse',
    department: 'Computer Science & Engineering',
    programmeId: 'prog-btech-cse',
    programme: 'B.Tech Computer Science',
    targetSemester: 'Semester 6',
    academicYear: '2026-27',
    targetAudience: 'B.Tech CSE Semester 6 students',
    category: 'Examination',
    priority: 'High',
    status: 'Processing',
    publicationDate: '2026-12-02',
    effectiveDate: '2026-12-02',
    currentVersion: 1,
    versions: [version],
    relatedCircularIds: [],
    viewCount: 0,
    createdBy: 'Dr. Priya Nair',
    createdAt: '2026-12-02T09:00:00.000Z',
    updatedAt: '2026-12-02T09:00:00.000Z',
  };

  // Step 2: Simulate transient Edge Function error -> original document stays preserved & status stays unpublished
  version = {
    ...version,
    processingStatus: 'Failed',
    processingError: 'Gemini upstream timeout (503). Retry processing.',
  };
  circular = { ...circular, versions: [version] };
  assert.equal(circular.status, 'Processing');
  assert.equal(circular.versions[0].storagePath, storagePath);
  assert.equal(buildCalendarEvents([circular], []).length, 0);

  // Step 3: Retry Edge Function -> receives structured JSON -> saves results -> moves to 'Pending Review' (STILL NOT PUBLISHED)
  const edgeJsonPayload = {
    detectedTitle: 'End Semester Project Evaluation Schedule',
    detectedCircularNumber: 'PCU/CSE/2026/105',
    shortSummary: 'Final project PDF reports are due December 16, 2026 before viva on December 20.',
    detailedSummary:
      'B.Tech CSE Semester 6 students must submit final project reports by December 16, 2026 at 5:00 PM and attend viva voce on December 20, 2026 in Seminar Hall B.',
    studentExplanation:
      'Upload your final project PDF by December 16 and report to Seminar Hall B on December 20 for your viva.',
    targetAudience: 'B.Tech CSE Semester 6 Final Year Track students',
    importantDates: [
      { label: 'Project Report Submission Deadline', date: '2026-12-16', pageReference: 'Page 1' },
      { label: 'Viva Voce Examination', date: '2026-12-20', pageReference: 'Page 1' },
    ],
    extractedEvents: [
      {
        eventTitle: 'Project Report PDF Submission',
        eventType: 'Assignment Submission',
        eventDate: '2026-12-16',
        eventTime: '17:00',
        description: 'Submit final project PDF report',
        pageReference: 'Page 1',
      },
      {
        eventTitle: 'Project Viva Voce Examination',
        eventType: 'Project Review',
        eventDate: '2026-12-20',
        location: 'Seminar Hall B',
        description: 'End semester viva voce evaluation',
        pageReference: 'Page 1',
      },
    ],
    requiredActions: ['Submit final project PDF report before 5:00 PM on Dec 16'],
    importantInstructions: ['Bring two bound copies to Seminar Hall B on Dec 20'],
    clauses: [
      {
        clauseNumber: '1',
        heading: 'Project Report Submission',
        text: 'Submit final PDF report by December 16, 2026 at 5:00 PM.',
        pageReference: 'Page 1',
      },
    ],
    potentialConflicts: [],
  };

  const draft = mapRawAiResultToDraft(
    edgeJsonPayload,
    circular.title,
    circular.referenceNumber
  );

  // Verify AI extraction leaves events Pending and never auto-publishes
  assert.equal(draft.importantDates.length, 2);
  assert.equal(draft.extractedDeadlines.length, 2);
  assert.ok(draft.extractedDeadlines.every((ev) => ev.approvalStatus === 'Pending'));

  const pendingStatus: CircularStatus = 'Pending Review';
  version = {
    ...version,
    processingStatus: 'Completed',
    processingError: undefined,
    shortSummary: draft.shortSummary,
    aiSummary: draft.aiSummary,
    studentExplanation: draft.studentExplanation,
    targetAudienceText: draft.targetAudienceText,
    importantDates: draft.importantDates,
    requiredActions: draft.requiredActions,
    importantInstructions: draft.importantInstructions,
    clauses: draft.clauses,
    extractedDeadlines: draft.extractedDeadlines.map((ev) => ({
      ...ev,
      circularId: circular.id,
      circularVersionNumber: 1,
    })),
    analysisSource: 'gemini',
  };
  circular = { ...circular, status: pendingStatus, versions: [version] };

  // Unapproved circular & unapproved events MUST NOT appear on student calendar yet
  assert.equal(circular.status, 'Pending Review');
  assert.equal(buildCalendarEvents([circular], []).length, 0);

  // Step 4: Admin reviews, edits summary, rejects 1 event, approves 1 event, saves Draft, then publishes
  const reviewedDeadlines = version.extractedDeadlines.map((ev, idx) => ({
    ...ev,
    approvalStatus: (idx === 0 ? 'Approved' : 'Rejected') as 'Approved' | 'Rejected',
  }));
  version = {
    ...version,
    shortSummary: `${version.shortSummary} Verified by CSE Coordinator.`,
    extractedDeadlines: reviewedDeadlines,
    publishedAt: '2026-12-02T10:00:00.000Z',
  };
  circular = {
    ...circular,
    status: 'Published',
    versions: [version],
  };

  // Original private Storage path must remain intact across review & publish
  assert.equal(circular.versions[0].storagePath, storagePath);
  assert.equal(circular.versions[0].fileHash, fileHash);

  // Only the Admin-approved event appears on student calendar
  const calendarEvents = buildCalendarEvents([circular], []);
  assert.equal(calendarEvents.length, 1);
  assert.equal(calendarEvents[0].title, 'Project Report PDF Submission');
  assert.equal(calendarEvents[0].date, '2026-12-16');
});

test('Stage 4 E2E: preserves historical versions, compares extracted text from real sample documents, detects SHA-256 & metadata/content duplicates, and flags published conflicts', async () => {
  // Build two real sample DOCX documents representing v1.0 and revised v2.0
  const v1DocxBuffer = await createSampleDocxBuffer([
    '[Page 1]',
    '1. Exam Registration Deadline: Complete Semester 6 online exam registration by December 10, 2026 at 5:00 PM on Banner Portal.',
    '2. Practical Venue: Conduct practical exams in Turing Block Lab 201.',
    '[Page 2]',
    '3. Printed Hall Ticket Fee: Pay Rs. 200 counter fee for duplicate hall tickets.',
    '4. Attendance Eligibility: Minimum 75% attendance is mandatory for practical clearance.',
  ]);

  const v2DocxBuffer = await createSampleDocxBuffer([
    '[Page 1]',
    '1. Exam Registration Deadline: Complete Semester 6 online exam registration by December 14, 2026 at 5:00 PM on Banner Portal.',
    '2. Practical Venue: Conduct practical exams in Turing Block Lab 204 and Lab 205.',
    '[Page 2]',
    '4. Attendance Eligibility: Minimum 75% attendance is mandatory for practical clearance.',
    '5. Online Hall Ticket Verification: Download QR-verified digital hall ticket directly from Student Portal before December 15, 2026.',
  ]);

  const v1Extracted = await extractDocxFromArrayBuffer(v1DocxBuffer, 'Exam_Schedule_v1.docx');
  const v2Extracted = await extractDocxFromArrayBuffer(v2DocxBuffer, 'Exam_Schedule_v2.docx');
  const v1Hash = await computeSha256Hex(v1DocxBuffer);
  const v2Hash = await computeSha256Hex(v2DocxBuffer);
  assert.notEqual(v1Hash, v2Hash);

  const v1StoragePath = buildImmutableStoragePath({
    userId: 'admin-1',
    circularRef: 'PCU/CSE/2026/201',
    versionNumber: 1,
    fileName: 'Exam_Schedule_v1.docx',
  });
  const v2StoragePath = buildImmutableStoragePath({
    userId: 'admin-1',
    circularRef: 'PCU/CSE/2026/201',
    versionNumber: 2,
    fileName: 'Exam_Schedule_v2.docx',
  });

  const v1: CircularVersion = {
    id: 'ver-s4-1',
    versionNumber: 1,
    versionLabel: 'v1.0',
    publishedAt: '2026-12-01T10:00:00.000Z',
    uploadedAt: '2026-12-01T09:30:00.000Z',
    uploadedBy: 'Dr. Priya Nair',
    fileName: 'Exam_Schedule_v1.docx',
    fileType: 'DOCX',
    fileHash: v1Hash,
    storagePath: v1StoragePath,
    processingStatus: 'Completed',
    rawDocumentText: v1Extracted.text,
    clauses: [],
    shortSummary: 'Original v1 schedule.',
    aiSummary: 'Original v1 schedule.',
    studentExplanation: 'Register by Dec 10.',
    targetAudienceText: 'B.Tech CSE Semester 6',
    importantDates: [],
    requiredActions: [],
    importantInstructions: [],
    changeNote: 'Initial release.',
    extractedDeadlines: [
      {
        id: 'ev-v1-1',
        circularId: 'cir-s4-1',
        circularVersionNumber: 1,
        title: 'Exam Registration',
        eventType: 'Examination Registration',
        dueDate: '2026-12-10',
        pageReference: 'Page 1',
        description: 'Register on Banner Portal',
        approvalStatus: 'Approved',
      },
    ],
    translations: {},
    analysisSource: 'gemini',
  };

  const v2: CircularVersion = {
    ...v1,
    id: 'ver-s4-2',
    versionNumber: 2,
    versionLabel: 'v2.0',
    publishedAt: '2026-12-02T11:00:00.000Z',
    uploadedAt: '2026-12-02T10:45:00.000Z',
    fileName: 'Exam_Schedule_v2.docx',
    fileHash: v2Hash,
    storagePath: v2StoragePath,
    changeNote: 'Extended registration deadline to Dec 14, updated lab rooms, replaced counter ticket fee with digital QR hall ticket.',
    rawDocumentText: v2Extracted.text,
    extractedDeadlines: [
      {
        id: 'ev-v2-1',
        circularId: 'cir-s4-1',
        circularVersionNumber: 2,
        title: 'Exam Registration',
        eventType: 'Examination Registration',
        dueDate: '2026-12-14',
        pageReference: 'Page 1',
        description: 'Register on Banner Portal',
        approvalStatus: 'Approved',
      },
    ],
  };

  const circularV2: Circular = {
    id: 'cir-s4-1',
    referenceNumber: 'PCU/CSE/2026/201',
    title: 'Semester 6 Examination Registration & Practical Venue Schedule',
    departmentId: 'dept-cse',
    department: 'Computer Science & Engineering',
    programmeId: 'prog-btech-cse',
    programme: 'B.Tech Computer Science',
    targetSemester: 'Semester 6',
    academicYear: '2026-27',
    targetAudience: 'B.Tech CSE Semester 6 students',
    category: 'Examination',
    priority: 'High',
    status: 'Published',
    publicationDate: '2026-12-02',
    effectiveDate: '2026-12-02',
    currentVersion: 2,
    versions: [v1, v2],
    relatedCircularIds: [],
    viewCount: 0,
    createdBy: 'Dr. Priya Nair',
    createdAt: '2026-12-01T09:30:00.000Z',
    updatedAt: '2026-12-02T11:00:00.000Z',
  };

  // 1. Verify historical v1.0 & v2.0 are both preserved with distinct immutable files & hashes
  assert.equal(circularV2.versions.length, 2);
  assert.equal(circularV2.versions[0].fileHash, v1Hash);
  assert.equal(circularV2.versions[0].storagePath, v1StoragePath);
  assert.equal(circularV2.versions[1].fileHash, v2Hash);
  assert.equal(circularV2.versions[1].storagePath, v2StoragePath);

  // 2. Compare extracted texts directly -> verify added, removed, modified, unchanged & page refs
  const diff = compareCircularVersions(circularV2.versions[0], circularV2.versions[1]);
  assert.equal(diff.comparedFromRawText, true);
  assert.equal(diff.summary.modifiedCount, 2); // Exam Registration Deadline + Practical Venue
  assert.equal(diff.summary.removedCount, 1); // Printed Hall Ticket Fee (Page 2)
  assert.equal(diff.summary.addedCount, 1); // Online Hall Ticket Verification (Page 2)
  assert.equal(diff.summary.unchangedCount, 1); // Attendance Eligibility (Page 2)

  // Verify word-level tokens reflect exact changed text from extracted DOCX documents
  const regMod = diff.clauses.find((c) => c.heading.includes('Exam Registration Deadline'));
  assert.ok(regMod && regMod.status === 'modified');
  assert.equal(regMod.pageRefNew, 'Page 1');
  assert.ok(regMod.wordTokens?.some((t) => t.type === 'removed' && t.text.includes('10,')));
  assert.ok(regMod.wordTokens?.some((t) => t.type === 'added' && t.text.includes('14,')));

  const removedFee = diff.clauses.find((c) => c.status === 'removed');
  assert.equal(removedFee?.pageRefOld, 'Page 2');
  assert.match(removedFee?.oldClause?.text || '', /Rs\. 200 counter fee/);

  const addedQr = diff.clauses.find((c) => c.status === 'added');
  assert.equal(addedQr?.pageRefNew, 'Page 2');
  assert.match(addedQr?.newClause?.text || '', /QR-verified digital hall ticket/);

  // Verify student-friendly explanation & page references match extracted text
  assert.match(diff.studentFriendlySummary, /v1\.0 to v2\.0/);
  assert.ok(diff.pageReferencesCited.includes('Page 1'));
  assert.ok(diff.pageReferencesCited.includes('Page 2'));
  assert.ok(diff.lineDiff.some((l) => l.type === 'added' && l.text.includes('December 14, 2026')));
  assert.ok(diff.lineDiff.some((l) => l.type === 'removed' && l.text.includes('Rs. 200 counter fee')));

  // 3. Duplicate detection via SHA-256 hash against preserved historical version
  const exactHashDuplicates = findDuplicateCandidates({
    fileHash: v1Hash,
    referenceNumber: 'PCU/CSE/2026/999',
    title: 'Completely Different Upload Name',
    rawText: 'Different header text',
    existingCirculars: [circularV2],
  });
  assert.equal(exactHashDuplicates.length, 1);
  assert.equal(exactHashDuplicates[0].matchType, 'exact_hash');
  assert.equal(exactHashDuplicates[0].similarityScore, 100);
  assert.equal(exactHashDuplicates[0].matchedVersionLabel, 'v1.0');

  // Re-uploading exact same file onto the same circular in revision mode is caught
  const selfHashDuplicates = findDuplicateCandidates({
    fileHash: v2Hash,
    referenceNumber: 'PCU/CSE/2026/201',
    title: circularV2.title,
    supersedingCircularId: circularV2.id,
    existingCirculars: [circularV2],
  });
  assert.equal(selfHashDuplicates[0].matchType, 'same_circular_hash');

  // 4. Duplicate detection via metadata + content similarity (even with new hash & slightly altered ref/title)
  const nearDuplicateBuffer = await createSampleDocxBuffer([
    '[Page 1]',
    '1. Exam Registration Deadline: Complete Semester 6 online exam registration by December 14, 2026 at 5:00 PM on Banner Portal.',
    '2. Practical Venue: Conduct practical exams in Turing Block Lab 204 and Lab 205.',
    '[Page 2]',
    '4. Attendance Eligibility: Minimum 75% attendance is mandatory for practical clearance.',
    '5. Online Hall Ticket Verification: Download QR-verified digital hall ticket directly from Student Portal before December 15, 2026.',
    '6. Note: Bring University ID Card.',
  ]);
  const nearText = (await extractDocxFromArrayBuffer(nearDuplicateBuffer, 'Copy_Notice.docx')).text;
  const nearHash = await computeSha256Hex(nearDuplicateBuffer);

  const likelyDuplicates = findDuplicateCandidates({
    fileHash: nearHash,
    referenceNumber: 'PCU/CSE/2026/205',
    title: 'Sem 6 Examination Registration and Practical Venue Schedule',
    departmentId: 'dept-cse',
    category: 'Examination',
    targetSemester: 'Semester 6',
    rawText: nearText,
    existingCirculars: [circularV2],
  });
  assert.ok(likelyDuplicates.length >= 1);
  assert.equal(likelyDuplicates[0].circularId, circularV2.id);
  assert.ok(likelyDuplicates[0].similarityScore >= 55);

  // 5. Conflict detection across published circulars (conflicting attendance % + conflicting exam registration date)
  const conflictingDocBuffer = await createSampleDocxBuffer([
    '[Page 1]',
    '1. Exam Registration Deadline: Complete Semester 6 online exam registration by December 18, 2026.',
    '[Page 2]',
    '2. Attendance Eligibility: Minimum 85% attendance is mandatory for practical examination clearance.',
  ]);
  const conflictExtracted = await extractDocxFromArrayBuffer(
    conflictingDocBuffer,
    'Academic_Policy_Override.docx'
  );
  const conflictingCircular: Circular = {
    ...circularV2,
    id: 'cir-s4-2',
    referenceNumber: 'PCU/REG/2026/088',
    title: 'University Attendance & Registration Policy Addendum',
    departmentId: 'dept-reg',
    department: 'Registrar & Examination Office',
    targetSemester: 'All Semesters',
    versions: [
      {
        ...v2,
        id: 'ver-s4-other',
        versionNumber: 1,
        versionLabel: 'v1.0',
        fileName: 'Academic_Policy_Override.docx',
        fileHash: await computeSha256Hex(conflictingDocBuffer),
        rawDocumentText: conflictExtracted.text,
        extractedDeadlines: [
          {
            id: 'ev-other-1',
            circularId: 'cir-s4-2',
            circularVersionNumber: 1,
            title: 'Semester 6 Exam Registration',
            eventType: 'Examination Registration',
            dueDate: '2026-12-18',
            pageReference: 'Page 1',
            description: 'Registration deadline',
            approvalStatus: 'Approved',
          },
        ],
      },
    ],
  };

  const flaggedConflicts = scanPublishedCircularConflicts([circularV2, conflictingCircular]);
  assert.ok(flaggedConflicts.length >= 2);
  assert.ok(flaggedConflicts.some((c) => c.conflictDescription.includes('Conflicting attendance')));
  assert.ok(flaggedConflicts.some((c) => c.conflictDescription.includes('Conflicting Examination Registration dates')));
  // AI/rule engine must NEVER decide which circular is authoritative
  assert.ok(flaggedConflicts.every((c) => c.reviewStatus === 'Pending Review'));
  assert.ok(flaggedConflicts.every((c) => c.resolutionDecision === 'None'));
  assert.ok(flaggedConflicts.every((c) => c.authoritativeCircularId === undefined));
});

test('Stage 5 E2E: personalized feed (dept/prog/sem/year), unpublished exclusion, full-text search snippet, approved event gating, and valid RFC 5545 .ics export', () => {
  const studentProfile: UserProfile = {
    id: 'student-cse-s6',
    name: 'Aarav Mehta',
    email: 'aarav@pcu.edu',
    role: UserRole.STUDENT,
    departmentId: 'dept-cse',
    department: 'Computer Science & Engineering',
    programmeId: 'prog-btech-cse',
    programme: 'B.Tech Computer Science',
    semester: 'Semester 6',
    academicYear: '2026-27',
    preferredLanguage: 'English',
    notificationSettings: {
      newCirculars: true,
      revisedCirculars: true,
      deadlineReminders: true,
      feedbackReplies: true,
      emailDigest: false,
    },
  };

  const departments = [
    { id: 'dept-all', departmentCode: 'ALL' },
    { id: 'dept-reg', departmentCode: 'REG' },
    { id: 'dept-cse', departmentCode: 'CSE' },
    { id: 'dept-ece', departmentCode: 'ECE' },
  ];
  const programmes = [
    { id: 'prog-all', programmeCode: 'ALL' },
    { id: 'prog-btech-cse', programmeCode: 'BTCSE' },
    { id: 'prog-btech-ece', programmeCode: 'BTECE' },
  ];

  const baseVer: CircularVersion = {
    id: 'ver-s5-1',
    versionNumber: 1,
    versionLabel: 'v1.0',
    publishedAt: '2026-12-01T10:00:00Z',
    uploadedAt: '2026-12-01T09:00:00Z',
    uploadedBy: 'Admin',
    fileName: 'notice.pdf',
    fileType: 'PDF',
    fileHash: 'abc',
    rawDocumentText:
      '[Page 1]\n1. Capstone Project Viva: All Semester 6 students must submit biometric attendance sheet at Lab 302.\n[Page 2]\n2. Evaluation Rubric: Carry two signed spiral-bound project reports.',
    clauses: [],
    shortSummary: 'Capstone project evaluation dates.',
    aiSummary: 'Capstone project evaluation details.',
    studentExplanation: 'Submit attendance sheet at Lab 302.',
    targetAudienceText: 'B.Tech CSE Semester 6',
    importantDates: [],
    requiredActions: [],
    importantInstructions: [],
    changeNote: 'Initial',
    extractedDeadlines: [
      {
        id: 'ev-approved',
        circularId: 'cir-cse-pub',
        circularVersionNumber: 1,
        title: 'Capstone Viva Review',
        eventType: 'Project Review',
        dueDate: '2026-12-31',
        dueTime: '23:30',
        location: 'Lab 302, Innovation Block',
        description: 'Present final capstone project; bring 2 copies',
        pageReference: 'Page 1',
        approvalStatus: 'Approved',
      },
      {
        id: 'ev-pending',
        circularId: 'cir-cse-pub',
        circularVersionNumber: 1,
        title: 'Unverified Draft Event',
        eventType: 'Academic Event',
        dueDate: '2026-12-29',
        pageReference: 'Page 2',
        description: 'Should stay hidden until approved',
        approvalStatus: 'Pending',
      },
    ],
    translations: {},
    analysisSource: 'gemini',
  };

  const publishedMatching: Circular = {
    id: 'cir-cse-pub',
    referenceNumber: 'PCU/CSE/2026/301',
    title: 'Capstone Project Viva Guidelines',
    departmentId: 'dept-cse',
    department: 'Computer Science & Engineering',
    programmeId: 'prog-btech-cse',
    programme: 'B.Tech Computer Science',
    targetSemester: 'Semester 6',
    academicYear: '2026-27',
    targetAudience: 'B.Tech CSE Semester 6',
    category: 'Academic',
    priority: 'High',
    status: 'Published',
    publicationDate: '2026-12-01',
    effectiveDate: '2026-12-01',
    currentVersion: 1,
    versions: [baseVer],
    relatedCircularIds: [],
    viewCount: 0,
    createdBy: 'Admin',
    createdAt: '2026-12-01T09:00:00Z',
    updatedAt: '2026-12-01T10:00:00Z',
  };

  const unpublishedDraft: Circular = {
    ...publishedMatching,
    id: 'cir-cse-draft',
    referenceNumber: 'PCU/CSE/2026/302',
    status: 'Draft',
  };

  const wrongYearPublished: Circular = {
    ...publishedMatching,
    id: 'cir-cse-old-year',
    referenceNumber: 'PCU/CSE/2025/101',
    academicYear: '2025-26',
    status: 'Published',
  };

  const wrongDeptPublished: Circular = {
    ...publishedMatching,
    id: 'cir-ece-pub',
    departmentId: 'dept-ece',
    programmeId: 'prog-btech-ece',
    status: 'Published',
  };

  const globalPublished: Circular = {
    ...publishedMatching,
    id: 'cir-all-pub',
    referenceNumber: 'PCU/REG/2026/001',
    departmentId: 'dept-reg',
    programmeId: 'prog-all',
    targetSemester: 'All Semesters',
    academicYear: '2026-27',
    status: 'Published',
  };

  // 1. Verify personalized feed enforces published status + dept/prog/sem/academicYear
  const feed = filterRelevantCircularsForStudent(
    [publishedMatching, unpublishedDraft, wrongYearPublished, wrongDeptPublished, globalPublished],
    studentProfile,
    departments,
    programmes
  );
  assert.deepEqual(
    feed.map((c) => c.id),
    ['cir-cse-pub', 'cir-all-pub']
  );

  // 2. Verify extracted text search snippet identifies exact page reference
  const snippet = extractSearchSnippet(publishedMatching, 'spiral-bound');
  assert.ok(snippet !== null);
  assert.equal(snippet.location, 'Page 2');
  assert.match(snippet.snippet, /spiral-bound project reports/);

  // 3. Verify calendar events include only Admin-Approved events from Published circulars
  const calEvents = buildCalendarEvents(
    [publishedMatching, unpublishedDraft],
    [
      {
        id: 'task-1',
        studentId: studentProfile.id,
        title: 'Submit Spiral Bound Copies',
        description: 'Deliver to Lab 302',
        dueDate: '2026-12-30',
        category: 'Submission',
        priority: 'High',
        completed: false,
        createdAt: '2026-12-01T12:00:00Z',
      },
    ]
  );
  assert.equal(calEvents.length, 2);
  assert.ok(calEvents.every((e) => e.title !== 'Unverified Draft Event'));

  // 4. Verify RFC 5545 .ics export: CRLF endings, UTC month/year rollover, escaped commas/semicolons, 75-char folding
  const ics = buildIcsCalendarString(calEvents);
  assert.ok(ics.includes('BEGIN:VCALENDAR\r\n'));
  assert.ok(ics.includes('END:VCALENDAR\r\n'));
  // Timed 23:30 on 2026-12-31 rolls cleanly over to 2027-01-01T00:30:00
  assert.ok(ics.includes('DTSTART:20261231T233000\r\n'));
  assert.ok(ics.includes('DTEND:20270101T003000\r\n'));
  // All-day task on 2026-12-30 ends cleanly on 2026-12-31
  assert.ok(ics.includes('DTSTART;VALUE=DATE:20261230\r\n'));
  assert.ok(ics.includes('DTEND;VALUE=DATE:20261231\r\n'));
  // Verify every physical line obeys RFC 5545 <= 75 chars, then unfold continuations to inspect text
  const physicalLines = ics.split('\r\n').filter(Boolean);
  assert.ok(physicalLines.every((line) => line.length <= 75));
  const unfoldedIcs = ics.replace(/\r\n /g, '');
  assert.ok(unfoldedIcs.includes('Lab 302\\, Innovation Block'));
  assert.ok(unfoldedIcs.includes('\\; bring 2 copies'));
});


