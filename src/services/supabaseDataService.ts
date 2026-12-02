import { User as SupabaseAuthUser } from '@supabase/supabase-js';
import {
  AdminAnalyticsSummary,
  AppNotification,
  AuditLogEntry,
  BookmarkItem,
  Circular,
  CircularCategory,
  CircularClause,
  CircularConflict,
  CircularPriority,
  CircularStatus,
  CircularVersion,
  ConflictResolutionDecision,
  ConflictReviewStatus,
  Department,
  EventCategory,
  ExtractedEvent,
  FeedbackStatus,
  ImportantDateItem,
  MvpDataState,
  NotificationSettings,
  NotificationType,
  PreferredLanguage,
  ProcessingStageStatus,
  Programme,
  StudentFeedback,
  StudentTask,
  TranslatedSummary,
  UserProfile,
  UserRole,
  VersionComparisonNote,
} from '../types';
import { buildImmutableStoragePath } from '../utils/documentValidation';
import { supabase } from './supabaseClient';

const DEFAULT_NOTIF_SETTINGS: NotificationSettings = {
  newCirculars: true,
  revisedCirculars: true,
  deadlineReminders: true,
  feedbackReplies: true,
  emailDigest: false,
};

interface VersionMetadataJson {
  clauses?: CircularClause[];
  shortSummary?: string;
  studentExplanation?: string;
  targetAudienceText?: string;
  importantDates?: ImportantDateItem[];
  requiredActions?: string[];
  importantInstructions?: string[];
  translations?: Partial<Record<PreferredLanguage, TranslatedSummary>>;
  versionComparisons?: Record<string, VersionComparisonNote>;
  analysisSource?: 'gemini' | 'manual' | 'demo';
}

function mapRowToDepartment(row: Record<string, unknown>): Department {
  return {
    id: String(row.id),
    departmentName: String(row.department_name || ''),
    departmentCode: String(row.department_code || ''),
  };
}

function mapRowToProgramme(row: Record<string, unknown>): Programme {
  return {
    id: String(row.id),
    departmentId: String(row.department_id || ''),
    programmeName: String(row.programme_name || ''),
    programmeCode: String(row.programme_code || ''),
  };
}

export async function fetchDepartmentsAndProgrammes(): Promise<{
  departments: Department[];
  programmes: Programme[];
}> {
  if (!supabase) return { departments: [], programmes: [] };

  const [deptRes, progRes] = await Promise.all([
    supabase
      .from('departments')
      .select('id, department_name, department_code')
      .order('department_name', { ascending: true }),
    supabase
      .from('programmes')
      .select('id, department_id, programme_name, programme_code')
      .order('programme_name', { ascending: true }),
  ]);

  if (deptRes.error) throw new Error(deptRes.error.message);
  if (progRes.error) throw new Error(progRes.error.message);

  return {
    departments: (deptRes.data || []).map((r) => mapRowToDepartment(r as Record<string, unknown>)),
    programmes: (progRes.data || []).map((r) => mapRowToProgramme(r as Record<string, unknown>)),
  };
}

export async function fetchOrCreateUserProfile(
  authUser: SupabaseAuthUser,
  departments: Department[],
  programmes: Programme[]
): Promise<UserProfile> {
  if (!supabase) {
    throw new Error('Supabase client is not initialized.');
  }

  const { data: existing, error: fetchErr } = await supabase
    .from('profiles')
    .select(
      'id, full_name, email, role, department_id, programme_id, semester, academic_year, preferred_language, notification_settings'
    )
    .eq('id', authUser.id)
    .maybeSingle();

  if (fetchErr) {
    throw new Error(
      `Failed to load profile from Supabase (${fetchErr.message}). Ensure supabase/schema.sql has been executed.`
    );
  }

  let row = existing as Record<string, unknown> | null;

  if (!row) {
    const meta = (authUser.user_metadata || {}) as Record<string, unknown>;
    const defaultDept =
      departments.find((d) => d.departmentCode !== 'ALL' && d.departmentCode !== 'REG') ||
      departments[0];
    const deptId =
      typeof meta.department_id === 'string' && meta.department_id
        ? meta.department_id
        : defaultDept?.id || null;
    const defaultProg =
      programmes.find((p) => p.departmentId === deptId) || programmes[0];
    const progId =
      typeof meta.programme_id === 'string' && meta.programme_id
        ? meta.programme_id
        : defaultProg?.id || null;

    // Always insert as 'student' — admin role must be granted in PostgreSQL.
    const { data: inserted, error: insertErr } = await supabase
      .from('profiles')
      .insert({
        id: authUser.id,
        full_name:
          (typeof meta.full_name === 'string' && meta.full_name.trim()) ||
          authUser.email?.split('@')[0] ||
          'Student',
        email: authUser.email || '',
        role: 'student',
        department_id: deptId,
        programme_id: progId,
        semester:
          (typeof meta.semester === 'string' && meta.semester.trim()) || 'Semester 6',
        academic_year:
          (typeof meta.academic_year === 'string' && meta.academic_year.trim()) || '2026-27',
      })
      .select(
        'id, full_name, email, role, department_id, programme_id, semester, academic_year, preferred_language, notification_settings'
      )
      .single();

    if (insertErr) {
      throw new Error(`Could not initialize user profile: ${insertErr.message}`);
    }
    row = inserted as Record<string, unknown>;
  }

  const dept = departments.find((d) => d.id === row!.department_id);
  const prog = programmes.find((p) => p.id === row!.programme_id);
  const rawSettings = (row.notification_settings || {}) as Partial<NotificationSettings>;

  return {
    id: String(row.id),
    name: String(row.full_name || authUser.email?.split('@')[0] || 'User'),
    email: String(row.email || authUser.email || ''),
    role: row.role === 'admin' ? UserRole.ADMIN : UserRole.STUDENT,
    departmentId: row.department_id ? String(row.department_id) : '',
    department: dept?.departmentName || 'Unassigned Department',
    programmeId: row.programme_id ? String(row.programme_id) : undefined,
    programme: prog?.programmeName || 'All Programmes',
    semester: row.semester ? String(row.semester) : 'Semester 6',
    academicYear: row.academic_year ? String(row.academic_year) : '2026-27',
    preferredLanguage:
      row.preferred_language === 'Kannada' || row.preferred_language === 'Hindi'
        ? row.preferred_language
        : 'English',
    notificationSettings: {
      ...DEFAULT_NOTIF_SETTINGS,
      ...rawSettings,
    },
  };
}

export async function updateUserProfileInDb(
  userId: string,
  updates: {
    name: string;
    departmentId: string;
    programmeId: string;
    semester: string;
    academicYear: string;
    preferredLanguage: PreferredLanguage;
    notificationSettings: NotificationSettings;
  }
): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase
    .from('profiles')
    .update({
      full_name: updates.name,
      department_id: updates.departmentId || null,
      programme_id: updates.programmeId || null,
      semester: updates.semester,
      academic_year: updates.academicYear,
      preferred_language: updates.preferredLanguage,
      notification_settings: updates.notificationSettings,
    })
    .eq('id', userId);

  if (error) throw new Error(error.message);
}

export async function loadWorkspaceStateFromSupabase(
  profile: UserProfile,
  departments: Department[],
  programmes: Programme[]
): Promise<Omit<MvpDataState, 'assistantMessages'>> {
  if (!supabase) {
    throw new Error('Supabase client is not initialized.');
  }

  const isAdmin = profile.role === UserRole.ADMIN;

  const [
    cirRes,
    verRes,
    evRes,
    taskRes,
    bmRes,
    notifRes,
    fbRes,
    confRes,
    auditRes,
    readsRes,
  ] = await Promise.all([
    supabase
      .from('circulars')
      .select(
        'id, title, circular_number, category, priority, department_id, programme_id, target_semester, academic_year, target_audience, status, publication_date, effective_date, duplicate_warning, view_count, related_circular_ids, created_by_name, created_at, updated_at'
      )
      .order('updated_at', { ascending: false }),
    supabase
      .from('circular_versions')
      .select(
        'id, circular_id, version_number, version_label, file_path, file_name, file_type, file_hash, file_size_bytes, mime_type, processing_status, processing_error, extracted_text, ai_summary, change_note, extracted_metadata, uploaded_by_name, published_at, uploaded_at'
      )
      .order('version_number', { ascending: true }),
    supabase
      .from('extracted_events')
      .select(
        'id, circular_id, circular_version_id, event_title, event_type, event_date, event_time, location, page_reference, description, approval_status'
      )
      .order('event_date', { ascending: true }),
    supabase
      .from('student_tasks')
      .select(
        'id, student_id, circular_id, linked_circular_ref, title, description, due_date, due_time, category, priority, status, created_at'
      )
      .eq('student_id', profile.id)
      .order('due_date', { ascending: true }),
    supabase
      .from('bookmarks')
      .select('id, student_id, circular_id, created_at')
      .eq('student_id', profile.id)
      .order('created_at', { ascending: false }),
    supabase
      .from('notifications')
      .select(
        'id, student_id, title, message, notification_type, related_circular_id, is_read, created_at'
      )
      .eq('student_id', profile.id)
      .order('created_at', { ascending: false }),
    supabase
      .from('feedback')
      .select(
        'id, student_id, student_name, student_email, circular_id, message, response, status, created_at, responded_at'
      )
      .order('created_at', { ascending: false }),
    isAdmin
      ? supabase
          .from('circular_conflicts')
          .select(
            'id, circular_a_id, circular_b_id, conflict_description, severity, statement_a, statement_b, page_ref_a, page_ref_b, review_status, authoritative_circular_id, resolution_decision, admin_notes, detected_by, created_at, reviewed_at'
          )
          .order('created_at', { ascending: false })
      : Promise.resolve({ data: [], error: null }),
    isAdmin
      ? supabase
          .from('audit_logs')
          .select('id, user_id, user_name, action, entity_type, entity_id, details, created_at')
          .order('created_at', { ascending: false })
          .limit(100)
      : Promise.resolve({ data: [], error: null }),
    supabase
      .from('circular_reads')
      .select('circular_id, last_read_version')
      .eq('student_id', profile.id),
  ]);

  if (cirRes.error) throw new Error(cirRes.error.message);
  if (verRes.error) throw new Error(verRes.error.message);
  if (evRes.error) throw new Error(evRes.error.message);
  if (taskRes.error) throw new Error(taskRes.error.message);
  if (bmRes.error) throw new Error(bmRes.error.message);
  if (notifRes.error) throw new Error(notifRes.error.message);
  if (fbRes.error) throw new Error(fbRes.error.message);
  if (confRes.error) throw new Error(confRes.error.message);
  if (auditRes.error) throw new Error(auditRes.error.message);
  // Gracefully tolerate missing circular_reads table if Migration 005 has not been applied yet
  const readVersionByCircular = new Map<string, number>();
  if (!readsRes.error && Array.isArray(readsRes.data)) {
    for (const r of readsRes.data as Array<Record<string, unknown>>) {
      readVersionByCircular.set(String(r.circular_id), Number(r.last_read_version || 1));
    }
  }

  // Index events by version id
  const eventsByVersion = new Map<string, ExtractedEvent[]>();
  const versionsList = (verRes.data || []) as Array<Record<string, unknown>>;
  const versionNumberById = new Map<string, number>();
  versionsList.forEach((v) => {
    versionNumberById.set(String(v.id), Number(v.version_number || 1));
  });

  (evRes.data || []).forEach((raw) => {
    const r = raw as Record<string, unknown>;
    const verId = String(r.circular_version_id);
    const list = eventsByVersion.get(verId) || [];
    list.push({
      id: String(r.id),
      circularId: String(r.circular_id),
      circularVersionNumber: versionNumberById.get(verId) || 1,
      title: String(r.event_title || ''),
      eventType: (r.event_type as EventCategory) || 'Academic Event',
      dueDate: String(r.event_date || ''),
      dueTime: r.event_time ? String(r.event_time) : undefined,
      location: r.location ? String(r.location) : undefined,
      pageReference: r.page_reference ? String(r.page_reference) : 'Page 1',
      description: String(r.description || ''),
      approvalStatus: (r.approval_status as ExtractedEvent['approvalStatus']) || 'Pending',
    });
    eventsByVersion.set(verId, list);
  });

  // Index versions by circular id
  const versionsByCircular = new Map<string, CircularVersion[]>();
  versionsList.forEach((v) => {
    const verId = String(v.id);
    const cirId = String(v.circular_id);
    const meta = (v.extracted_metadata || {}) as VersionMetadataJson;
    const list = versionsByCircular.get(cirId) || [];
    list.push({
      id: verId,
      versionNumber: Number(v.version_number || 1),
      versionLabel: String(v.version_label || `v${v.version_number || 1}.0`),
      publishedAt: String(v.published_at || v.uploaded_at || new Date().toISOString()),
      uploadedAt: String(v.uploaded_at || new Date().toISOString()),
      uploadedBy: String(v.uploaded_by_name || 'Administrator'),
      fileName: String(v.file_name || 'circular.pdf'),
      fileType: (v.file_type as CircularVersion['fileType']) || 'PDF',
      fileHash: String(v.file_hash || ''),
      fileSizeBytes: v.file_size_bytes ? Number(v.file_size_bytes) : undefined,
      mimeType: v.mime_type ? String(v.mime_type) : undefined,
      storagePath: v.file_path ? String(v.file_path) : undefined,
      processingStatus: (v.processing_status as ProcessingStageStatus) || 'Completed',
      processingError: v.processing_error ? String(v.processing_error) : undefined,
      rawDocumentText: String(v.extracted_text || ''),
      clauses: Array.isArray(meta.clauses) ? meta.clauses : [],
      shortSummary: meta.shortSummary || '',
      aiSummary: String(v.ai_summary || ''),
      studentExplanation: meta.studentExplanation || '',
      targetAudienceText: meta.targetAudienceText || 'All Students',
      importantDates: Array.isArray(meta.importantDates) ? meta.importantDates : [],
      requiredActions: Array.isArray(meta.requiredActions) ? meta.requiredActions : [],
      importantInstructions: Array.isArray(meta.importantInstructions)
        ? meta.importantInstructions
        : [],
      changeNote: String(v.change_note || 'Initial circular upload.'),
      extractedDeadlines: eventsByVersion.get(verId) || [],
      translations: meta.translations || {},
      versionComparisons: meta.versionComparisons || {},
      analysisSource: meta.analysisSource || 'manual',
    });
    versionsByCircular.set(cirId, list);
  });

  const circulars: Circular[] = (cirRes.data || [])
    .map((raw): Circular | null => {
      const r = raw as Record<string, unknown>;
      const id = String(r.id);
      const dept = departments.find((d) => d.id === r.department_id);
      const prog = programmes.find((p) => p.id === r.programme_id);
      const versions = versionsByCircular.get(id) || [];
      if (versions.length === 0) return null;
      const latestNum = versions[versions.length - 1].versionNumber;

      const mapped: Circular = {
        id,
        referenceNumber: String(r.circular_number || ''),
        title: String(r.title || ''),
        departmentId: r.department_id ? String(r.department_id) : '',
        department: dept?.departmentName || 'All Departments',
        programmeId: r.programme_id ? String(r.programme_id) : undefined,
        programme: prog?.programmeName || 'All Programmes',
        targetSemester: String(r.target_semester || 'All Semesters'),
        academicYear: String(r.academic_year || '2026-27'),
        targetAudience: String(r.target_audience || 'All Students'),
        category: (r.category as CircularCategory) || 'Academic',
        priority: (r.priority as CircularPriority) || 'Standard',
        status: (r.status as CircularStatus) || 'Pending Review',
        publicationDate: String(r.publication_date || ''),
        effectiveDate: String(r.effective_date || ''),
        currentVersion: latestNum,
        versions,
        relatedCircularIds: Array.isArray(r.related_circular_ids)
          ? (r.related_circular_ids as string[])
          : [],
        duplicateWarning: r.duplicate_warning ? String(r.duplicate_warning) : undefined,
        viewCount: Number(r.view_count || 0),
        createdBy: String(r.created_by_name || 'Administrator'),
        createdAt: String(r.created_at || new Date().toISOString()),
        updatedAt: String(r.updated_at || new Date().toISOString()),
      };
      return mapped;
    })
    .filter((c): c is Circular => Boolean(c));

  const tasks: StudentTask[] = (taskRes.data || []).map((raw) => {
    const r = raw as Record<string, unknown>;
    return {
      id: String(r.id),
      studentId: String(r.student_id),
      title: String(r.title || ''),
      description: String(r.description || ''),
      dueDate: String(r.due_date || ''),
      dueTime: r.due_time ? String(r.due_time) : undefined,
      category: (r.category as StudentTask['category']) || 'Submission',
      priority: (r.priority as StudentTask['priority']) || 'Medium',
      completed: r.status === 'Completed',
      linkedCircularId: r.circular_id ? String(r.circular_id) : undefined,
      linkedCircularRef: r.linked_circular_ref ? String(r.linked_circular_ref) : undefined,
      createdAt: String(r.created_at || new Date().toISOString()),
    };
  });

  const bookmarks: BookmarkItem[] = (bmRes.data || []).map((raw) => {
    const r = raw as Record<string, unknown>;
    return {
      id: String(r.id),
      studentId: String(r.student_id),
      circularId: String(r.circular_id),
      createdAt: String(r.created_at || new Date().toISOString()),
    };
  });

  const notifications: AppNotification[] = (notifRes.data || []).map((raw) => {
    const r = raw as Record<string, unknown>;
    return {
      id: String(r.id),
      studentId: String(r.student_id),
      title: String(r.title || ''),
      message: String(r.message || ''),
      notificationType: (r.notification_type as NotificationType) || 'New Circular',
      relatedCircularId: r.related_circular_id ? String(r.related_circular_id) : undefined,
      isRead: Boolean(r.is_read),
      createdAt: String(r.created_at || new Date().toISOString()),
    };
  });

  const feedback: StudentFeedback[] = (fbRes.data || []).map((raw) => {
    const r = raw as Record<string, unknown>;
    return {
      id: String(r.id),
      studentId: String(r.student_id),
      studentName: String(r.student_name || 'Student'),
      studentEmail: String(r.student_email || ''),
      circularId: String(r.circular_id),
      message: String(r.message || ''),
      response: r.response ? String(r.response) : undefined,
      status: (r.status as FeedbackStatus) || 'Open',
      createdAt: String(r.created_at || new Date().toISOString()),
      respondedAt: r.responded_at ? String(r.responded_at) : undefined,
    };
  });

  const conflicts: CircularConflict[] = (confRes.data || []).map((raw) => {
    const r = raw as Record<string, unknown>;
    return {
      id: String(r.id),
      circularAId: String(r.circular_a_id),
      circularBId: String(r.circular_b_id),
      conflictDescription: String(r.conflict_description || ''),
      severity: (r.severity as CircularConflict['severity']) || 'Medium',
      statementA: String(r.statement_a || ''),
      statementB: String(r.statement_b || ''),
      pageRefA: String(r.page_ref_a || 'Page 1'),
      pageRefB: String(r.page_ref_b || 'Page 1'),
      reviewStatus: (r.review_status as ConflictReviewStatus) || 'Pending Review',
      authoritativeCircularId: r.authoritative_circular_id
        ? String(r.authoritative_circular_id)
        : undefined,
      resolutionDecision:
        (r.resolution_decision as ConflictResolutionDecision) || 'None',
      adminNotes: String(r.admin_notes || ''),
      detectedBy: r.detected_by === 'gemini' ? 'gemini' : 'rule',
      createdAt: String(r.created_at || new Date().toISOString()),
      reviewedAt: r.reviewed_at ? String(r.reviewed_at) : undefined,
    };
  });

  const auditLogs: AuditLogEntry[] = (auditRes.data || []).map((raw) => {
    const r = raw as Record<string, unknown>;
    return {
      id: String(r.id),
      userId: r.user_id ? String(r.user_id) : 'system',
      userName: String(r.user_name || 'System'),
      action: String(r.action || ''),
      entityType: (r.entity_type as AuditLogEntry['entityType']) || 'circular',
      entityId: String(r.entity_id || ''),
      details: String(r.details || ''),
      createdAt: String(r.created_at || new Date().toISOString()),
    };
  });

  const readCircularIds = circulars
    .filter((c) => {
      const readVer = readVersionByCircular.get(c.id);
      return readVer !== undefined && readVer >= c.currentVersion;
    })
    .map((c) => c.id);

  return {
    departments,
    programmes,
    circulars,
    conflicts,
    tasks,
    bookmarks,
    notifications,
    feedback,
    auditLogs,
    readCircularIds,
  };
}

export async function createOrReviseCircularInDb(params: {
  circular: Circular;
  version: CircularVersion;
  isRevision: boolean;
  uploaderId: string;
}): Promise<{ circularId: string; versionId: string; eventIds: string[] }> {
  if (!supabase) throw new Error('Supabase not configured');
  const { circular, version, isRevision, uploaderId } = params;

  let circularId = circular.id;

  if (!isRevision) {
    const { data: cirRow, error: cirErr } = await supabase
      .from('circulars')
      .insert({
        title: circular.title,
        circular_number: circular.referenceNumber,
        category: circular.category,
        priority: circular.priority,
        department_id: circular.departmentId || null,
        programme_id: circular.programmeId || null,
        target_semester: circular.targetSemester,
        academic_year: circular.academicYear,
        target_audience: circular.targetAudience,
        status: circular.status,
        publication_date: circular.publicationDate,
        effective_date: circular.effectiveDate,
        duplicate_warning: circular.duplicateWarning || null,
        created_by: uploaderId,
        created_by_name: circular.createdBy,
      })
      .select('id')
      .single();

    if (cirErr) throw new Error(cirErr.message);
    circularId = String(cirRow.id);
  } else {
    const { error: updErr } = await supabase
      .from('circulars')
      .update({
        title: circular.title,
        category: circular.category,
        priority: circular.priority,
        department_id: circular.departmentId || null,
        programme_id: circular.programmeId || null,
        target_semester: circular.targetSemester,
        academic_year: circular.academicYear,
        target_audience: circular.targetAudience,
        status: circular.status,
        publication_date: circular.publicationDate,
        effective_date: circular.effectiveDate,
        duplicate_warning: circular.duplicateWarning || null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', circularId);
    if (updErr) throw new Error(updErr.message);
  }

  const metadataJson: VersionMetadataJson = {
    clauses: version.clauses,
    shortSummary: version.shortSummary,
    studentExplanation: version.studentExplanation,
    targetAudienceText: version.targetAudienceText,
    importantDates: version.importantDates || [],
    requiredActions: version.requiredActions,
    importantInstructions: version.importantInstructions,
    translations: version.translations,
    versionComparisons: version.versionComparisons || {},
    analysisSource: version.analysisSource,
  };

  const { data: verRow, error: verErr } = await supabase
    .from('circular_versions')
    .insert({
      circular_id: circularId,
      version_number: version.versionNumber,
      version_label: version.versionLabel,
      file_path: version.storagePath || `uploads/${circularId}/${version.fileName}`,
      file_name: version.fileName,
      file_type: version.fileType,
      file_hash: version.fileHash,
      file_size_bytes: version.fileSizeBytes ?? null,
      mime_type: version.mimeType ?? null,
      processing_status: version.processingStatus || 'Pending',
      processing_error: version.processingError ?? null,
      extracted_text: version.rawDocumentText,
      ai_summary: version.aiSummary,
      change_note: version.changeNote,
      extracted_metadata: metadataJson,
      uploaded_by: uploaderId,
      uploaded_by_name: version.uploadedBy,
    })
    .select('id')
    .single();

  if (verErr) throw new Error(verErr.message);
  const versionId = String(verRow.id);

  await supabase
    .from('circulars')
    .update({ current_version_id: versionId, updated_at: new Date().toISOString() })
    .eq('id', circularId);

  let eventIds: string[] = [];
  if (version.extractedDeadlines.length > 0) {
    const { data: evRows, error: evErr } = await supabase
      .from('extracted_events')
      .insert(
        version.extractedDeadlines.map((ev) => ({
          circular_id: circularId,
          circular_version_id: versionId,
          event_title: ev.title,
          event_type: ev.eventType,
          event_date: ev.dueDate,
          event_time: ev.dueTime || null,
          location: ev.location || null,
          page_reference: ev.pageReference || 'Page 1',
          description: ev.description || ev.title,
          approval_status: ev.approvalStatus,
        }))
      )
      .select('id');

    if (evErr) throw new Error(evErr.message);
    eventIds = (evRows || []).map((r) => String(r.id));
  }

  return { circularId, versionId, eventIds };
}

export async function updateVersionAndPublishInDb(params: {
  circularId: string;
  versionId: string;
  title: string;
  referenceNumber: string;
  status: CircularStatus;
  publicationDate: string;
  version: CircularVersion;
}): Promise<void> {
  if (!supabase) return;

  const metadataJson: VersionMetadataJson = {
    clauses: params.version.clauses,
    shortSummary: params.version.shortSummary,
    studentExplanation: params.version.studentExplanation,
    targetAudienceText: params.version.targetAudienceText,
    importantDates: params.version.importantDates || [],
    requiredActions: params.version.requiredActions,
    importantInstructions: params.version.importantInstructions,
    translations: params.version.translations,
    versionComparisons: params.version.versionComparisons || {},
    analysisSource: params.version.analysisSource,
  };

  const { error: verErr } = await supabase
    .from('circular_versions')
    .update({
      ai_summary: params.version.aiSummary,
      extracted_metadata: metadataJson,
      processing_status: params.version.processingStatus || 'Completed',
      processing_error: params.version.processingError ?? null,
      published_at: params.status === 'Published' ? new Date().toISOString() : null,
    })
    .eq('id', params.versionId);
  if (verErr) throw new Error(verErr.message);

  // Sync extracted events for this version cleanly
  const { error: delEvErr } = await supabase
    .from('extracted_events')
    .delete()
    .eq('circular_version_id', params.versionId);
  if (delEvErr) throw new Error(delEvErr.message);

  if (params.version.extractedDeadlines.length > 0) {
    const { error: insEvErr } = await supabase.from('extracted_events').insert(
      params.version.extractedDeadlines.map((ev) => ({
        circular_id: params.circularId,
        circular_version_id: params.versionId,
        event_title: ev.title,
        event_type: ev.eventType,
        event_date: ev.dueDate,
        event_time: ev.dueTime || null,
        location: ev.location || null,
        page_reference: ev.pageReference || 'Page 1',
        description: ev.description || ev.title,
        approval_status: ev.approvalStatus,
      }))
    );
    if (insEvErr) throw new Error(insEvErr.message);
  }

  const { error: cirErr } = await supabase
    .from('circulars')
    .update({
      title: params.title,
      circular_number: params.referenceNumber,
      status: params.status,
      publication_date: params.publicationDate,
      published_at: params.status === 'Published' ? new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', params.circularId);
  if (cirErr) throw new Error(cirErr.message);
}

export async function updateCircularMetadataInDb(
  circularId: string,
  updates: {
    title: string;
    referenceNumber: string;
    category: CircularCategory;
    priority: CircularPriority;
    departmentId: string;
    programmeId?: string;
    targetSemester: string;
    academicYear: string;
    targetAudience: string;
  }
): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase
    .from('circulars')
    .update({
      title: updates.title,
      circular_number: updates.referenceNumber,
      category: updates.category,
      priority: updates.priority,
      department_id: updates.departmentId || null,
      programme_id: updates.programmeId || null,
      target_semester: updates.targetSemester,
      academic_year: updates.academicYear,
      target_audience: updates.targetAudience,
      updated_at: new Date().toISOString(),
    })
    .eq('id', circularId);
  if (error) throw new Error(error.message);
}

export async function updateCircularStatusInDb(
  circularId: string,
  status: CircularStatus
): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase
    .from('circulars')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('id', circularId);
  if (error) throw new Error(error.message);
}

export async function deleteCircularInDb(circularId: string): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('circulars').delete().eq('id', circularId);
  if (error) throw new Error(error.message);
}

export async function incrementCircularViewInDb(circularId: string): Promise<void> {
  if (!supabase) return;
  await supabase.rpc('increment_circular_view', { target_circular_id: circularId });
}

export async function createTaskInDb(
  studentId: string,
  task: Omit<StudentTask, 'id' | 'studentId' | 'createdAt'>
): Promise<string> {
  if (!supabase) throw new Error('Supabase not configured');
  const { data, error } = await supabase
    .from('student_tasks')
    .insert({
      student_id: studentId,
      circular_id: task.linkedCircularId || null,
      linked_circular_ref: task.linkedCircularRef || null,
      title: task.title,
      description: task.description,
      due_date: task.dueDate,
      due_time: task.dueTime || null,
      category: task.category,
      priority: task.priority,
      status: task.completed ? 'Completed' : 'Pending',
    })
    .select('id')
    .single();
  if (error) throw new Error(error.message);
  return String(data.id);
}

export async function updateTaskInDb(task: StudentTask): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase
    .from('student_tasks')
    .update({
      title: task.title,
      description: task.description,
      due_date: task.dueDate,
      due_time: task.dueTime || null,
      category: task.category,
      priority: task.priority,
      status: task.completed ? 'Completed' : 'Pending',
      circular_id: task.linkedCircularId || null,
      linked_circular_ref: task.linkedCircularRef || null,
    })
    .eq('id', task.id)
    .eq('student_id', task.studentId);
  if (error) throw new Error(error.message);
}

export async function deleteTaskInDb(taskId: string, studentId: string): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase
    .from('student_tasks')
    .delete()
    .eq('id', taskId)
    .eq('student_id', studentId);
  if (error) throw new Error(error.message);
}

export async function toggleBookmarkInDb(
  studentId: string,
  circularId: string,
  currentlySaved: boolean
): Promise<string | null> {
  if (!supabase) return null;
  if (currentlySaved) {
    const { error } = await supabase
      .from('bookmarks')
      .delete()
      .eq('student_id', studentId)
      .eq('circular_id', circularId);
    if (error) throw new Error(error.message);
    return null;
  }
  const { data, error } = await supabase
    .from('bookmarks')
    .insert({ student_id: studentId, circular_id: circularId })
    .select('id')
    .single();
  if (error) throw new Error(error.message);
  return String(data.id);
}

export async function setCircularReadStatusInDb(
  studentId: string,
  circularId: string,
  versionNumber: number,
  isRead: boolean
): Promise<void> {
  if (!supabase) return;
  if (!isRead) {
    const { error } = await supabase
      .from('circular_reads')
      .delete()
      .eq('student_id', studentId)
      .eq('circular_id', circularId);
    if (error && !error.message.includes('circular_reads')) {
      throw new Error(error.message);
    }
    return;
  }

  const { error } = await supabase.from('circular_reads').upsert(
    {
      student_id: studentId,
      circular_id: circularId,
      last_read_version: versionNumber,
      read_at: new Date().toISOString(),
    },
    { onConflict: 'student_id,circular_id' }
  );
  if (error && !error.message.includes('circular_reads')) {
    throw new Error(error.message);
  }
}

export async function searchPublishedCircularsInDb(query: string): Promise<string[] | null> {
  if (!supabase) return null;
  const trimmed = query.trim();
  if (!trimmed) return null;
  const { data, error } = await supabase.rpc('search_published_circulars', {
    search_query: trimmed,
  });
  if (error || !Array.isArray(data)) return null;
  return data.map((r) => String((r as Record<string, unknown>).circular_id));
}

export async function markNotificationReadInDb(
  studentId: string,
  notificationId?: string
): Promise<void> {
  if (!supabase) return;
  let q = supabase
    .from('notifications')
    .update({ is_read: true })
    .eq('student_id', studentId);
  if (notificationId) {
    q = q.eq('id', notificationId);
  }
  const { error } = await q;
  if (error) throw new Error(error.message);
}

export async function insertFeedbackInDb(fb: {
  studentId: string;
  studentName: string;
  studentEmail: string;
  circularId: string;
  message: string;
}): Promise<string> {
  if (!supabase) throw new Error('Supabase not configured');
  const { data, error } = await supabase
    .from('feedback')
    .insert({
      student_id: fb.studentId,
      student_name: fb.studentName,
      student_email: fb.studentEmail,
      circular_id: fb.circularId,
      message: fb.message,
      status: 'Open',
    })
    .select('id')
    .single();
  if (error) throw new Error(error.message);
  return String(data.id);
}

export async function respondToFeedbackInDb(
  feedbackId: string,
  response: string,
  status: FeedbackStatus
): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase
    .from('feedback')
    .update({
      response,
      status,
      responded_at: new Date().toISOString(),
    })
    .eq('id', feedbackId);
  if (error) throw new Error(error.message);
}

export async function insertConflictsInDb(
  conflicts: CircularConflict[]
): Promise<CircularConflict[]> {
  if (!supabase || conflicts.length === 0) return [];
  const { data, error } = await supabase
    .from('circular_conflicts')
    .insert(
      conflicts.map((c) => ({
        circular_a_id: c.circularAId,
        circular_b_id: c.circularBId,
        conflict_description: c.conflictDescription,
        severity: c.severity,
        statement_a: c.statementA,
        statement_b: c.statementB,
        page_ref_a: c.pageRefA,
        page_ref_b: c.pageRefB,
        review_status: c.reviewStatus,
        authoritative_circular_id: c.authoritativeCircularId || null,
        resolution_decision: c.resolutionDecision || 'None',
        admin_notes: c.adminNotes,
        detected_by: c.detectedBy,
      }))
    )
    .select('id, created_at');
  if (error) throw new Error(error.message);

  return conflicts.map((c, idx) => ({
    ...c,
    id: data?.[idx]?.id ? String(data[idx].id) : c.id,
    createdAt: data?.[idx]?.created_at ? String(data[idx].created_at) : c.createdAt,
  }));
}

export async function reviewConflictInDb(
  conflictId: string,
  status: ConflictReviewStatus,
  adminNotes: string,
  resolutionDecision: ConflictResolutionDecision = 'None',
  authoritativeCircularId?: string
): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase
    .from('circular_conflicts')
    .update({
      review_status: status,
      admin_notes: adminNotes,
      resolution_decision: resolutionDecision,
      authoritative_circular_id: authoritativeCircularId || null,
      reviewed_at: new Date().toISOString(),
    })
    .eq('id', conflictId);
  if (error) throw new Error(error.message);
}

export async function insertAuditLogInDb(entry: {
  userId: string;
  userName: string;
  action: string;
  entityType: AuditLogEntry['entityType'];
  entityId: string;
  details: string;
}): Promise<void> {
  if (!supabase) return;
  await supabase.from('audit_logs').insert({
    user_id: entry.userId,
    user_name: entry.userName,
    action: entry.action,
    entity_type: entry.entityType,
    entity_id: entry.entityId,
    details: entry.details,
  });
}

export async function uploadCircularFileToStorage(params: {
  file: File;
  userId: string;
  circularRef: string;
  versionNumber: number;
}): Promise<{ storagePath: string; fileSizeBytes: number; mimeType: string }> {
  if (!supabase) {
    throw new Error('Supabase Storage is not configured.');
  }

  const storagePath = buildImmutableStoragePath({
    userId: params.userId,
    circularRef: params.circularRef,
    versionNumber: params.versionNumber,
    fileName: params.file.name,
  });

  const mimeType =
    params.file.type ||
    (params.file.name.toLowerCase().endsWith('.pdf')
      ? 'application/pdf'
      : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');

  const { error } = await supabase.storage
    .from('circular-documents')
    .upload(storagePath, params.file, {
      contentType: mimeType,
      upsert: false,
    });

  if (error) {
    throw new Error(
      `Private Storage upload failed: ${error.message}. Verify the "circular-documents" bucket and admin Storage policies exist.`
    );
  }

  return {
    storagePath,
    fileSizeBytes: params.file.size,
    mimeType,
  };
}

export async function getCircularDocumentSignedUrl(storagePath: string): Promise<string> {
  if (!supabase) {
    throw new Error('Supabase Storage is not configured.');
  }

  const { data, error } = await supabase.storage
    .from('circular-documents')
    .createSignedUrl(storagePath, 3600);

  if (error || !data?.signedUrl) {
    throw new Error(
      error?.message || 'Unable to generate a temporary signed URL for this document.'
    );
  }

  return data.signedUrl;
}

export async function updateVersionProcessingStateInDb(
  versionId: string,
  processingStatus: ProcessingStageStatus,
  processingError?: string | null
): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase
    .from('circular_versions')
    .update({
      processing_status: processingStatus,
      processing_error: processingError ?? null,
    })
    .eq('id', versionId);

  if (error) {
    throw new Error(error.message);
  }
}

export async function fetchAdminAnalyticsFromDb(): Promise<AdminAnalyticsSummary | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('get_admin_analytics');
  if (error) {
    throw new Error(error.message);
  }
  return (data as AdminAnalyticsSummary) || null;
}
