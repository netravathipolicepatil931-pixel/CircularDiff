export enum UserRole {
  ADMIN = 'ADMIN',
  STUDENT = 'STUDENT',
}

export type PreferredLanguage = 'English' | 'Kannada' | 'Hindi';

export interface Department {
  id: string;
  departmentName: string;
  departmentCode: string;
}

export interface Programme {
  id: string;
  departmentId: string;
  programmeName: string;
  programmeCode: string;
}

export interface NotificationSettings {
  newCirculars: boolean;
  revisedCirculars: boolean;
  deadlineReminders: boolean;
  feedbackReplies: boolean;
  emailDigest: boolean;
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  departmentId: string;
  department: string;
  programmeId?: string;
  programme?: string;
  semester?: string;
  academicYear?: string;
  preferredLanguage: PreferredLanguage;
  notificationSettings: NotificationSettings;
}

export type CircularCategory =
  | 'Examination'
  | 'Academic'
  | 'Fee & Scholarship'
  | 'Research & Labs'
  | 'Hostel & Campus';

export type CircularStatus =
  | 'Draft'
  | 'Processing'
  | 'Pending Review'
  | 'Published'
  | 'Rejected'
  | 'Archived';

export type CircularPriority = 'Standard' | 'High' | 'Urgent';

export interface CircularClause {
  id: string;
  clauseNumber: string;
  heading: string;
  text: string;
  pageReference?: string;
}

export type EventCategory =
  | 'Examination Registration'
  | 'Internal Assessment'
  | 'Assignment Submission'
  | 'Project Review'
  | 'Fee Payment'
  | 'Holiday'
  | 'Academic Event'
  | 'Exam'
  | 'Submission'
  | 'Fee Deadline'
  | 'Event';

export type ApprovalStatus = 'Pending' | 'Approved' | 'Rejected';

export interface ExtractedEvent {
  id: string;
  circularId: string;
  circularVersionNumber: number;
  title: string;
  eventType: EventCategory;
  dueDate: string; // YYYY-MM-DD
  dueTime?: string;
  description: string;
  location?: string;
  pageReference?: string;
  approvalStatus: ApprovalStatus;
}

export interface TranslatedSummary {
  language: PreferredLanguage;
  translatedTitle: string;
  summary: string;
  studentExplanation: string;
  requiredActions: string[];
  generatedAt: string;
}

export interface ImportantDateItem {
  label: string;
  date: string;
  pageReference?: string;
}

export type ProcessingStageStatus =
  | 'Pending'
  | 'Uploading'
  | 'Extracting Text'
  | 'AI Processing'
  | 'Completed'
  | 'Failed';

export interface VersionComparisonNote {
  oldVersionNumber: number;
  newVersionNumber: number;
  studentExplanation: string;
  keyHighlights: string[];
  generatedAt: string;
  source: 'gemini' | 'rule';
}

export interface CircularVersion {
  id: string;
  versionNumber: number;
  versionLabel: string;
  publishedAt: string;
  uploadedAt: string;
  uploadedBy: string;
  fileName: string;
  fileType: 'PDF' | 'DOCX' | 'TEXT';
  fileHash: string;
  fileSizeBytes?: number;
  mimeType?: string;
  fileBlobUrl?: string;
  storagePath?: string;
  processingStatus?: ProcessingStageStatus;
  processingError?: string;
  rawDocumentText: string;
  clauses: CircularClause[];
  shortSummary: string;
  aiSummary: string;
  studentExplanation: string;
  targetAudienceText: string;
  importantDates?: ImportantDateItem[];
  requiredActions: string[];
  importantInstructions: string[];
  changeNote: string;
  extractedDeadlines: ExtractedEvent[];
  translations: Partial<Record<PreferredLanguage, TranslatedSummary>>;
  versionComparisons?: Record<string, VersionComparisonNote>;
  analysisSource: 'gemini' | 'manual' | 'demo';
}

export interface Circular {
  id: string;
  referenceNumber: string;
  title: string;
  departmentId: string;
  department: string;
  programmeId?: string;
  programme: string;
  targetSemester: string;
  academicYear: string;
  targetAudience: string;
  category: CircularCategory;
  priority: CircularPriority;
  status: CircularStatus;
  publicationDate: string;
  effectiveDate: string;
  currentVersion: number;
  versions: CircularVersion[];
  relatedCircularIds: string[];
  duplicateWarning?: string;
  viewCount: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export type ConflictSeverity = 'Low' | 'Medium' | 'High';
export type ConflictReviewStatus = 'Pending Review' | 'Confirmed' | 'Dismissed' | 'Resolved';
export type ConflictResolutionDecision =
  | 'None'
  | 'Circular A Authoritative'
  | 'Circular B Authoritative'
  | 'Clarification Issued'
  | 'Superseded'
  | 'False Positive';

export interface CircularConflict {
  id: string;
  circularAId: string;
  circularBId: string;
  conflictDescription: string;
  severity: ConflictSeverity;
  statementA: string;
  statementB: string;
  pageRefA: string;
  pageRefB: string;
  reviewStatus: ConflictReviewStatus;
  authoritativeCircularId?: string;
  resolutionDecision?: ConflictResolutionDecision;
  adminNotes: string;
  detectedBy: 'rule' | 'gemini';
  createdAt: string;
  reviewedAt?: string;
}

export type TaskPriority = 'Low' | 'Medium' | 'High';

export interface StudentTask {
  id: string;
  studentId: string;
  title: string;
  description: string;
  dueDate: string; // YYYY-MM-DD
  dueTime?: string;
  category: 'Exam' | 'Submission' | 'Fee Deadline' | 'Event' | 'Personal';
  priority: TaskPriority;
  completed: boolean;
  linkedCircularId?: string;
  linkedCircularRef?: string;
  createdAt: string;
}

export interface BookmarkItem {
  id: string;
  studentId: string;
  circularId: string;
  createdAt: string;
}

export type NotificationType =
  | 'New Circular'
  | 'Revised Circular'
  | 'Deadline Reminder'
  | 'Task Reminder'
  | 'Clarification Response';

export interface AppNotification {
  id: string;
  studentId: string;
  title: string;
  message: string;
  notificationType: NotificationType;
  relatedCircularId?: string;
  isRead: boolean;
  createdAt: string;
}

export type FeedbackStatus = 'Open' | 'Replied' | 'Resolved';

export interface StudentFeedback {
  id: string;
  studentId: string;
  studentName: string;
  studentEmail: string;
  circularId: string;
  message: string;
  response?: string;
  status: FeedbackStatus;
  createdAt: string;
  respondedAt?: string;
}

export interface AuditLogEntry {
  id: string;
  userId: string;
  userName: string;
  action: string;
  entityType: 'circular' | 'version' | 'conflict' | 'feedback' | 'event' | 'auth';
  entityId: string;
  details: string;
  createdAt: string;
}

export interface AssistantCitation {
  circularId: string;
  circularNumber: string;
  circularTitle: string;
  pageOrSection: string;
  relevantExcerpt: string;
}

export interface AssistantMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  citations?: AssistantCitation[];
  unableToVerify?: boolean;
  timestamp: string;
}

export interface CalendarEvent {
  id: string;
  title: string;
  date: string;
  startTime?: string;
  category: string;
  location?: string;
  description: string;
  sourceType: 'circular' | 'task';
  circularId?: string;
  circularRef?: string;
  taskId?: string;
  completed?: boolean;
}

export interface BackendStatus {
  supabaseConfigured: boolean;
  geminiConfigured: boolean;
  resendConfigured?: boolean;
  checkedAt?: string;
}

export interface AdminAnalyticsSummary {
  totalCirculars: number;
  publishedCirculars: number;
  pendingReview: number;
  draftCirculars: number;
  totalViews: number;
  totalStudents: number;
  uniqueStudentReaders: number;
  totalReadEvents: number;
  engagementRatePercent: number;
  approvedEvents: number;
  totalLinkedTasks: number;
  completedLinkedTasks: number;
  openFeedback: number;
  resolvedFeedback: number;
  pendingConflicts: number;
  departmentBreakdown: Array<{ department: string; count: number }>;
  categoryBreakdown: Array<{ category: string; count: number; views: number }>;
  monthlyPublished: Array<{ month: string; count: number }>;
  topCirculars: Array<{
    id: string;
    title: string;
    referenceNumber: string;
    viewCount: number;
    readCount: number;
  }>;
  computedAt: string;
}

export interface ReminderDispatchResult {
  ok: boolean;
  reminderDate: string;
  emailConfigured: boolean;
  inAppCreated: number;
  emailsSent: number;
  emailsFailed: number;
  skippedDuplicate: number;
}

export interface MvpDataState {
  departments: Department[];
  programmes: Programme[];
  circulars: Circular[];
  conflicts: CircularConflict[];
  tasks: StudentTask[];
  bookmarks: BookmarkItem[];
  notifications: AppNotification[];
  feedback: StudentFeedback[];
  auditLogs: AuditLogEntry[];
  readCircularIds: string[];
  assistantMessages: AssistantMessage[];
}
