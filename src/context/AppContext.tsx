import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { ROLE_HOME_ROUTE, RouteState, useRouter } from '../hooks/useRouter';
import {
  AnalyzedCircularDraft,
  analyzeCircularWithServer,
  askAssistantWithServer,
  checkBackendHealth,
  getLatestVersion,
  processCircularViaEdgeFunction,
  translateCircularWithServer,
  triggerDeadlineRemindersViaEdgeFunction,
} from '../services/circularService';
import { logger } from '../utils/logger';
import { storageService } from '../services/storageService';
import { isSupabaseConfigured, supabase } from '../services/supabaseClient';
import {
  createOrReviseCircularInDb,
  createTaskInDb,
  deleteCircularInDb,
  deleteTaskInDb,
  fetchDepartmentsAndProgrammes,
  fetchOrCreateUserProfile,
  getCircularDocumentSignedUrl,
  incrementCircularViewInDb,
  insertAuditLogInDb,
  insertConflictsInDb,
  insertFeedbackInDb,
  loadWorkspaceStateFromSupabase,
  markNotificationReadInDb,
  respondToFeedbackInDb,
  reviewConflictInDb,
  setCircularReadStatusInDb,
  toggleBookmarkInDb,
  updateCircularMetadataInDb,
  updateCircularStatusInDb,
  updateTaskInDb,
  updateUserProfileInDb,
  updateVersionAndPublishInDb,
  updateVersionProcessingStateInDb,
  uploadCircularFileToStorage,
} from '../services/supabaseDataService';
import {
  AppNotification,
  AssistantMessage,
  AuditLogEntry,
  BackendStatus,
  Circular,
  CircularCategory,
  CircularConflict,
  CircularPriority,
  CircularStatus,
  CircularVersion,
  ConflictResolutionDecision,
  ConflictReviewStatus,
  ExtractedEvent,
  FeedbackStatus,
  ImportantDateItem,
  MvpDataState,
  NotificationSettings,
  NotificationType,
  PreferredLanguage,
  ProcessingStageStatus,
  ReminderDispatchResult,
  StudentFeedback,
  StudentTask,
  UserProfile,
  UserRole,
  VersionComparisonNote,
} from '../types';
import { runRuleBasedConflictCheck } from '../utils/conflictUtils';

export interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'info';
  title: string;
  message?: string;
}

export interface CreateCircularInput {
  title: string;
  referenceNumber: string;
  departmentId: string;
  department: string;
  programmeId?: string;
  programme: string;
  targetSemester: string;
  academicYear: string;
  targetAudience: string;
  category: CircularCategory;
  priority: CircularPriority;
  publicationDate: string;
  effectiveDate: string;
  file?: File;
  fileName: string;
  fileType: 'PDF' | 'DOCX' | 'TEXT';
  fileHash: string;
  fileSizeBytes?: number;
  mimeType?: string;
  fileBlobUrl?: string;
  rawText: string;
  supersedesCircularId?: string;
  changeNote?: string;
  duplicateWarning?: string;
  initialStatus?: 'Processing' | 'Pending Review' | 'Draft';
  analysis?: AnalyzedCircularDraft;
}

interface AppContextValue {
  state: MvpDataState;
  currentUser: UserProfile | null;
  backendStatus: BackendStatus;
  authLoading: boolean;
  dataLoading: boolean;
  dbError: string | null;
  route: RouteState;
  toasts: ToastItem[];
  navigate: (to: string) => void;
  addToast: (toast: Omit<ToastItem, 'id'>) => void;
  dismissToast: (id: string) => void;
  retrySupabaseSync: () => Promise<void>;

  // Auth
  loginWithEmail: (params: {
    email: string;
    password: string;
    role: UserRole;
    name?: string;
    departmentId?: string;
    programmeId?: string;
    semester?: string;
    academicYear?: string;
    isSignUp?: boolean;
  }) => Promise<{ ok: boolean; error?: string; info?: string }>;
  requestPasswordReset: (email: string) => Promise<{ ok: boolean; message: string }>;
  completePasswordReset: (newPassword: string) => Promise<{ ok: boolean; message: string }>;
  loginDemoRole: (role: UserRole) => void;
  logout: () => Promise<void>;
  updateStudentProfile: (updates: {
    name: string;
    departmentId: string;
    programmeId: string;
    semester: string;
    academicYear: string;
    preferredLanguage: PreferredLanguage;
    notificationSettings: NotificationSettings;
  }) => Promise<void>;

  // Admin Circulars & AI Processing
  saveUploadedCircular: (
    input: CreateCircularInput
  ) => Promise<{ circularId: string; versionId: string; storagePath?: string }>;
  runCircularAiProcessing: (params: {
    circularId: string;
    versionId: string;
    title: string;
    referenceNumber: string;
    category: CircularCategory;
    extractedText: string;
  }) => Promise<AnalyzedCircularDraft>;
  applyAiAnalysisToCircular: (circularId: string, analysis: AnalyzedCircularDraft) => Promise<void>;
  getDocumentSignedUrl: (storagePath: string) => Promise<string>;
  updateAndPublishCircular: (
    circularId: string,
    updates: {
      title: string;
      referenceNumber: string;
      targetAudience: string;
      shortSummary: string;
      aiSummary: string;
      studentExplanation: string;
      importantDates: ImportantDateItem[];
      requiredActions: string[];
      importantInstructions: string[];
      extractedDeadlines: ExtractedEvent[];
      action: 'publish' | 'draft' | 'reject';
    }
  ) => Promise<boolean>;
  updateCircularMetadata: (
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
    }
  ) => void;
  setCircularStatus: (circularId: string, status: CircularStatus) => void;
  deleteCircular: (circularId: string) => void;

  // Conflicts & Version Comparisons
  addDetectedConflicts: (newConflicts: CircularConflict[]) => number;
  reviewConflict: (
    conflictId: string,
    status: ConflictReviewStatus,
    adminNotes: string,
    resolutionDecision?: ConflictResolutionDecision,
    authoritativeCircularId?: string
  ) => void;
  saveVersionComparisonNote: (
    circularId: string,
    newVersionId: string,
    note: VersionComparisonNote
  ) => void;

  // Feedback
  submitFeedback: (circularId: string, message: string) => void;
  respondToFeedback: (
    feedbackId: string,
    response: string,
    status: FeedbackStatus
  ) => void;

  // Student interactions
  toggleBookmark: (circularId: string) => void;
  markCircularRead: (circularId: string, incrementView?: boolean, isRead?: boolean) => void;
  markNotificationRead: (notificationId: string) => void;
  markAllNotificationsRead: () => void;
  translateCircularSummary: (
    circularId: string,
    targetLanguage: PreferredLanguage,
    versionNumber?: number
  ) => Promise<void>;
  sendAssistantQuestion: (question: string) => Promise<void>;
  clearAssistantMessages: () => void;

  // Student Tasks
  createTask: (task: Omit<StudentTask, 'id' | 'studentId' | 'createdAt'>) => void;
  updateTask: (task: StudentTask) => void;
  toggleTaskCompletion: (taskId: string) => void;
  deleteTask: (taskId: string) => void;
  triggerReminderJob: () => Promise<ReminderDispatchResult>;
  resetDemoData: () => void;
}

const AppContext = createContext<AppContextValue | undefined>(undefined);

const EMPTY_SUPABASE_STATE: MvpDataState = {
  departments: [],
  programmes: [],
  circulars: [],
  conflicts: [],
  tasks: [],
  bookmarks: [],
  notifications: [],
  feedback: [],
  auditLogs: [],
  readCircularIds: [],
  assistantMessages: [
    {
      id: 'msg-welcome-db',
      role: 'assistant',
      content:
        'Ask any question about published circulars. Responses cite exact circular numbers and page references.',
      timestamp: new Date().toISOString(),
    },
  ],
};

// Local preview profiles are used ONLY when Supabase env vars are not configured.
const PREVIEW_USERS: Record<UserRole, UserProfile> = {
  [UserRole.ADMIN]: {
    id: 'preview-admin',
    name: 'Dr. Priya Nair',
    email: 'p.nair@pcu.edu',
    role: UserRole.ADMIN,
    departmentId: 'dept-cse',
    department: 'Computer Science & Engineering',
    preferredLanguage: 'English',
    notificationSettings: {
      newCirculars: true,
      revisedCirculars: true,
      deadlineReminders: true,
      feedbackReplies: true,
      emailDigest: false,
    },
  },
  [UserRole.STUDENT]: {
    id: 'preview-student',
    name: 'Aarav Mehta',
    email: 'aarav.mehta@pcu.edu',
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
  },
};

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<MvpDataState>(() =>
    isSupabaseConfigured ? EMPTY_SUPABASE_STATE : storageService.loadState()
  );
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(isSupabaseConfigured);
  const [dataLoading, setDataLoading] = useState<boolean>(false);
  const [dbError, setDbError] = useState<string | null>(null);

  const [backendStatus, setBackendStatus] = useState<BackendStatus>({
    supabaseConfigured: isSupabaseConfigured,
    geminiConfigured: false,
    resendConfigured: false,
  });
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const { route, navigate } = useRouter();
  const syncInFlightRef = useRef<Promise<{
    ok: boolean;
    error?: string;
    hasUser: boolean;
  }> | null>(null);
  const syncInFlightUserIdRef = useRef<string | null>(null);

  // Only persist to browser localStorage in unconfigured preview mode
  useEffect(() => {
    if (!isSupabaseConfigured) {
      storageService.saveState(state);
    }
  }, [state]);

  useEffect(() => {
    checkBackendHealth().then(setBackendStatus);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback(
    (toast: Omit<ToastItem, 'id'>) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev, { ...toast, id }]);
      window.setTimeout(() => dismissToast(id), 4500);
    },
    [dismissToast]
  );

  const syncFromSupabase = useCallback(
    async (
      overrideSession?: Session | null
    ): Promise<{ ok: boolean; error?: string; hasUser: boolean }> => {
      if (!isSupabaseConfigured || !supabase) {
        setAuthLoading(false);
        return { ok: true, hasUser: false };
      }
      const client = supabase;

      const incomingUserId = overrideSession?.user?.id ?? null;
      if (
        syncInFlightRef.current &&
        (!incomingUserId || syncInFlightUserIdRef.current === incomingUserId)
      ) {
        return syncInFlightRef.current;
      }

      const run = async (): Promise<{ ok: boolean; error?: string; hasUser: boolean }> => {
        setDbError(null);
        setDataLoading(true);
        try {
          const { departments, programmes } = await fetchDepartmentsAndProgrammes();
          let activeSession = overrideSession ?? null;
          if (!activeSession) {
            const { data: sessionData, error: sessionErr } = await client.auth.getSession();
            if (sessionErr) throw new Error(sessionErr.message);
            activeSession = sessionData.session;
          }

          if (!activeSession?.user) {
            setCurrentUser(null);
            setState((prev) => ({
              ...EMPTY_SUPABASE_STATE,
              assistantMessages: prev.assistantMessages,
              departments,
              programmes,
            }));
            return { ok: true, hasUser: false };
          }

          const profile = await fetchOrCreateUserProfile(
            activeSession.user,
            departments,
            programmes
          );
          setCurrentUser(profile);

          const loaded = await loadWorkspaceStateFromSupabase(profile, departments, programmes);
          setState((prev) => ({
            ...loaded,
            assistantMessages: prev.assistantMessages,
          }));
          return { ok: true, hasUser: true };
        } catch (err) {
          const message =
            err instanceof Error ? err.message : 'Unable to connect to Supabase database.';
          logger.error('AppContext.syncFromSupabase', message);
          setDbError(message);
          return { ok: false, error: message, hasUser: false };
        } finally {
          setAuthLoading(false);
          setDataLoading(false);
        }
      };

      const promise = run().finally(() => {
        if (syncInFlightRef.current === promise) {
          syncInFlightRef.current = null;
          syncInFlightUserIdRef.current = null;
        }
      });
      syncInFlightRef.current = promise;
      syncInFlightUserIdRef.current = incomingUserId;
      return promise;
    },
    []
  );

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;

    syncFromSupabase();

    const { data: subscription } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        navigate('/reset-password');
        return;
      }
      if (event === 'SIGNED_OUT') {
        setCurrentUser(null);
        setDbError(null);
        setState((prev) => ({
          ...EMPTY_SUPABASE_STATE,
          departments: prev.departments,
          programmes: prev.programmes,
        }));
        navigate('/login');
        return;
      }
      if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
        syncFromSupabase(session);
      }
    });

    return () => {
      subscription.subscription.unsubscribe();
    };
  }, [navigate, syncFromSupabase]);

  // Realtime listener for notifications, admin clarification responses, and newly published circulars
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase || !currentUser?.id) return;

    const channel = supabase
      .channel(`circulardiff-user-${currentUser.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'notifications',
          filter: `student_id=eq.${currentUser.id}`,
        },
        (payload) => {
          const row = payload.new as Record<string, unknown>;
          if (!row?.id) return;
          const incoming: AppNotification = {
            id: String(row.id),
            studentId: String(row.student_id || currentUser.id),
            title: String(row.title || ''),
            message: String(row.message || ''),
            notificationType: (row.notification_type as NotificationType) || 'New Circular',
            relatedCircularId: row.related_circular_id
              ? String(row.related_circular_id)
              : undefined,
            isRead: Boolean(row.is_read),
            createdAt: row.created_at ? String(row.created_at) : new Date().toISOString(),
          };
          setState((prev) => {
            if (prev.notifications.some((n) => n.id === incoming.id)) return prev;
            return { ...prev, notifications: [incoming, ...prev.notifications] };
          });
          addToast({
            type: 'info',
            title: incoming.title,
            message: incoming.message,
          });
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'notifications',
          filter: `student_id=eq.${currentUser.id}`,
        },
        (payload) => {
          const row = payload.new as Record<string, unknown>;
          if (!row?.id) return;
          const notifId = String(row.id);
          setState((prev) => ({
            ...prev,
            notifications: prev.notifications.map((n) =>
              n.id === notifId ? { ...n, isRead: Boolean(row.is_read) } : n
            ),
          }));
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'feedback',
        },
        (payload) => {
          const row = payload.new as Record<string, unknown>;
          if (!row?.id) return;
          const fbId = String(row.id);
          setState((prev) => ({
            ...prev,
            feedback: prev.feedback.map((f) =>
              f.id === fbId
                ? {
                    ...f,
                    response: row.response ? String(row.response) : undefined,
                    status: (row.status as FeedbackStatus) || f.status,
                    respondedAt: row.responded_at ? String(row.responded_at) : f.respondedAt,
                  }
                : f
            ),
          }));
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'circulars',
        },
        (payload) => {
          const row = (payload.new || {}) as Record<string, unknown>;
          if (row.status === 'Published') {
            syncFromSupabase();
          }
        }
      )
      .subscribe((status) => {
        logger.info('Realtime', `Channel status: ${status}`);
      });

    return () => {
      supabase?.removeChannel(channel);
    };
  }, [addToast, currentUser?.id, syncFromSupabase]);

  // Protected route guard
  useEffect(() => {
    if (authLoading) return;
    const isAuthCallbackHash =
      route.path.startsWith('access_token=') ||
      route.path.startsWith('error=') ||
      route.path.startsWith('refresh_token=');
    if (isAuthCallbackHash) return;

    const isPublicRoute =
      route.path === '/login' ||
      route.path === '/forgot-password' ||
      route.path === '/reset-password';

    if (!currentUser && !isPublicRoute) {
      navigate('/login');
    } else if (
      currentUser &&
      (route.path === '/login' || route.path === '/forgot-password')
    ) {
      navigate(ROLE_HOME_ROUTE[currentUser.role]);
    }
  }, [authLoading, currentUser, navigate, route.path]);

  const appendAudit = useCallback(
    (
      prev: MvpDataState,
      entry: Omit<AuditLogEntry, 'id' | 'userId' | 'userName' | 'createdAt'>
    ): AuditLogEntry[] => {
      const log: AuditLogEntry = {
        id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        userId: currentUser?.id || 'system',
        userName: currentUser?.name || 'Administrator',
        createdAt: new Date().toISOString(),
        ...entry,
      };
      if (isSupabaseConfigured && currentUser?.id && currentUser.role === UserRole.ADMIN) {
        insertAuditLogInDb({
          userId: currentUser.id,
          userName: currentUser.name,
          action: entry.action,
          entityType: entry.entityType,
          entityId: entry.entityId,
          details: entry.details,
        }).catch((err) => {
          logger.warn('AppContext.appendAudit', 'Audit log insert failed', {
            message: err instanceof Error ? err.message : 'Unknown error',
          });
        });
      }
      return [log, ...prev.auditLogs];
    },
    [currentUser?.id, currentUser?.name, currentUser?.role]
  );

  const loginDemoRole = useCallback(
    (role: UserRole) => {
      if (isSupabaseConfigured) {
        addToast({
          type: 'error',
          title: 'Demo login disabled',
          message: 'Sign in with a real Supabase Auth account.',
        });
        return;
      }
      const user = PREVIEW_USERS[role];
      setCurrentUser(user);
      navigate(ROLE_HOME_ROUTE[role]);
      addToast({
        type: 'info',
        title: `Signed in as ${user.name}`,
        message: `${role === UserRole.ADMIN ? 'Admin' : 'Student'} local preview workspace`,
      });
    },
    [addToast, navigate]
  );

  const loginWithEmail = useCallback(
    async (params: {
      email: string;
      password: string;
      role: UserRole;
      name?: string;
      departmentId?: string;
      programmeId?: string;
      semester?: string;
      academicYear?: string;
      isSignUp?: boolean;
    }): Promise<{ ok: boolean; error?: string; info?: string }> => {
      if (isSupabaseConfigured && supabase) {
        try {
          if (params.isSignUp) {
            const { data, error } = await supabase.auth.signUp({
              email: params.email,
              password: params.password,
              options: {
                data: {
                  full_name: params.name || params.email.split('@')[0],
                  department_id: params.departmentId || null,
                  programme_id: params.programmeId || null,
                  semester: params.semester || 'Semester 6',
                  academic_year: params.academicYear || '2026-27',
                },
              },
            });
            if (error) return { ok: false, error: error.message };
            if (data.user && !data.session) {
              return {
                ok: true,
                info: `Confirmation email sent to ${params.email}. Verify your email in Supabase Auth before signing in.`,
              };
            }
            if (data.session) {
              const syncRes = await syncFromSupabase(data.session);
              if (!syncRes.ok) {
                return {
                  ok: false,
                  error:
                    syncRes.error ||
                    'Account created, but failed to load profile from Supabase.',
                };
              }
              if (!syncRes.hasUser) {
                return {
                  ok: false,
                  error: 'Account created, but your user session could not be established.',
                };
              }
              return { ok: true };
            }
          } else {
            const { data, error } = await supabase.auth.signInWithPassword({
              email: params.email,
              password: params.password,
            });
            if (error) return { ok: false, error: error.message };
            if (data.session) {
              const syncRes = await syncFromSupabase(data.session);
              if (!syncRes.ok) {
                return {
                  ok: false,
                  error:
                    syncRes.error ||
                    'Signed in to Supabase Auth, but failed to load your profile from the database.',
                };
              }
              if (!syncRes.hasUser) {
                return {
                  ok: false,
                  error:
                    'Signed in to Supabase Auth, but the browser session could not be restored.',
                };
              }
              return { ok: true };
            }
          }
        } catch (err) {
          return {
            ok: false,
            error: err instanceof Error ? err.message : 'Supabase authentication failed.',
          };
        }
      }

      if (isSupabaseConfigured) {
        return { ok: false, error: 'Unable to sign in with Supabase Auth.' };
      }

      const previewBase = PREVIEW_USERS[params.role];
      setCurrentUser({
        ...previewBase,
        name: params.name?.trim() || previewBase.name,
        email: params.email.trim(),
        departmentId: params.departmentId || previewBase.departmentId,
        programmeId: params.programmeId || previewBase.programmeId,
        semester: params.semester || previewBase.semester,
        academicYear: params.academicYear || previewBase.academicYear,
      });
      navigate(ROLE_HOME_ROUTE[params.role]);
      addToast({
        type: 'info',
        title: 'Local Preview Session Active',
        message: 'Supabase env vars are not set yet; using browser storage.',
      });
      return { ok: true };
    },
    [addToast, navigate, syncFromSupabase]
  );

  const requestPasswordReset = useCallback(
    async (email: string): Promise<{ ok: boolean; message: string }> => {
      if (isSupabaseConfigured && supabase) {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/#/reset-password`,
        });
        if (error) return { ok: false, message: error.message };
        return {
          ok: true,
          message: `Password reset email sent to ${email} via Supabase Auth. Click the email link to set a new password.`,
        };
      }
      return {
        ok: true,
        message: `Local preview: When Supabase Auth is configured, a password recovery link is emailed to ${email}.`,
      };
    },
    []
  );

  const completePasswordReset = useCallback(
    async (newPassword: string): Promise<{ ok: boolean; message: string }> => {
      if (isSupabaseConfigured && supabase) {
        const { error } = await supabase.auth.updateUser({ password: newPassword });
        if (error) return { ok: false, message: error.message };
        await syncFromSupabase();
        return { ok: true, message: 'Your password has been updated securely.' };
      }
      return {
        ok: true,
        message: 'Local preview: Password updates require Supabase Auth to be configured.',
      };
    },
    [syncFromSupabase]
  );

  const logout = useCallback(async () => {
    if (isSupabaseConfigured && supabase) {
      await supabase.auth.signOut().catch(() => undefined);
    }
    setCurrentUser(null);
    navigate('/login');
  }, [navigate]);

  const updateStudentProfile = useCallback(
    async (updates: {
      name: string;
      departmentId: string;
      programmeId: string;
      semester: string;
      academicYear: string;
      preferredLanguage: PreferredLanguage;
      notificationSettings: NotificationSettings;
    }) => {
      const dept = state.departments.find((d) => d.id === updates.departmentId);
      const prog = state.programmes.find((p) => p.id === updates.programmeId);

      if (isSupabaseConfigured && currentUser?.id) {
        try {
          await updateUserProfileInDb(currentUser.id, updates);
        } catch (err) {
          addToast({
            type: 'error',
            title: 'Could not save profile',
            message: err instanceof Error ? err.message : 'Database error',
          });
          return;
        }
      }

      setCurrentUser((prev) =>
        prev
          ? {
              ...prev,
              name: updates.name,
              departmentId: updates.departmentId,
              department: dept?.departmentName || prev.department,
              programmeId: updates.programmeId,
              programme: prog?.programmeName || prev.programme,
              semester: updates.semester,
              academicYear: updates.academicYear,
              preferredLanguage: updates.preferredLanguage,
              notificationSettings: updates.notificationSettings,
            }
          : prev
      );
      addToast({ type: 'success', title: 'Preferences saved' });
    },
    [addToast, currentUser?.id, state.departments, state.programmes]
  );

  const addDetectedConflicts = useCallback((newConflicts: CircularConflict[]): number => {
    let uniqueToInsert: CircularConflict[] = [];
    setState((prev) => {
      const existingKeys = new Set(
        prev.conflicts.map(
          (c) => `${[c.circularAId, c.circularBId].sort().join('|')}|${c.conflictDescription}`
        )
      );
      uniqueToInsert = newConflicts.filter((nc) => {
        const key = `${[nc.circularAId, nc.circularBId].sort().join('|')}|${nc.conflictDescription}`;
        if (existingKeys.has(key)) return false;
        existingKeys.add(key);
        return true;
      });
      if (uniqueToInsert.length === 0) return prev;
      return { ...prev, conflicts: [...uniqueToInsert, ...prev.conflicts] };
    });

    if (isSupabaseConfigured && uniqueToInsert.length > 0) {
      insertConflictsInDb(uniqueToInsert).catch((err) => {
        addToast({
          type: 'error',
          title: 'Failed to save conflicts',
          message: err instanceof Error ? err.message : 'RLS error',
        });
      });
    }
    return uniqueToInsert.length;
  }, [addToast]);

  const saveUploadedCircular = useCallback(
    async (
      input: CreateCircularInput
    ): Promise<{ circularId: string; versionId: string; storagePath?: string }> => {
      const nowIso = new Date().toISOString();
      const existing = input.supersedesCircularId
        ? state.circulars.find((c) => c.id === input.supersedesCircularId)
        : undefined;

      const tempId = existing?.id || `cir-${Date.now()}`;
      const tempVerId = `ver-${Date.now()}`;
      const nextVersionNum = existing
        ? Math.max(0, ...existing.versions.map((v) => v.versionNumber)) + 1
        : 1;
      const targetStatus: CircularStatus = input.initialStatus || 'Processing';

      let uploadedStoragePath: string | undefined;
      let uploadedFileSize = input.fileSizeBytes;
      let uploadedMimeType = input.mimeType;

      if (isSupabaseConfigured && currentUser?.id && input.file) {
        const uploaded = await uploadCircularFileToStorage({
          file: input.file,
          userId: currentUser.id,
          circularRef: input.referenceNumber,
          versionNumber: nextVersionNum,
        });
        uploadedStoragePath = uploaded.storagePath;
        uploadedFileSize = uploaded.fileSizeBytes;
        uploadedMimeType = uploaded.mimeType;
      }

      const initialAnalysis = input.analysis;
      const mappedEvents: ExtractedEvent[] = (initialAnalysis?.extractedDeadlines || []).map(
        (ev) => ({
          ...ev,
          circularId: tempId,
          circularVersionNumber: nextVersionNum,
        })
      );

      const newVersion: CircularVersion = {
        id: tempVerId,
        versionNumber: nextVersionNum,
        versionLabel: `v${nextVersionNum}.0`,
        publishedAt: nowIso,
        uploadedAt: nowIso,
        uploadedBy: currentUser?.name || 'Admin',
        fileName: input.fileName,
        fileType: input.fileType,
        fileHash: input.fileHash,
        fileSizeBytes: uploadedFileSize,
        mimeType: uploadedMimeType,
        fileBlobUrl: input.fileBlobUrl,
        storagePath: uploadedStoragePath,
        processingStatus: initialAnalysis ? 'Completed' : 'Pending',
        rawDocumentText: input.rawText,
        clauses: initialAnalysis?.clauses || [],
        shortSummary: initialAnalysis?.shortSummary || '',
        aiSummary: initialAnalysis?.aiSummary || '',
        studentExplanation: initialAnalysis?.studentExplanation || '',
        targetAudienceText: initialAnalysis?.targetAudienceText || input.targetAudience,
        importantDates: initialAnalysis?.importantDates || [],
        requiredActions: initialAnalysis?.requiredActions || [],
        importantInstructions: initialAnalysis?.importantInstructions || [],
        changeNote: input.changeNote || 'Initial circular upload.',
        extractedDeadlines: mappedEvents,
        translations: {},
        analysisSource: initialAnalysis?.analysisSource || 'manual',
      };

      const savedCircular: Circular = existing
        ? {
            ...existing,
            title: input.title,
            departmentId: input.departmentId,
            department: input.department,
            programmeId: input.programmeId,
            programme: input.programme,
            targetSemester: input.targetSemester,
            academicYear: input.academicYear,
            targetAudience: input.targetAudience,
            category: input.category,
            priority: input.priority,
            publicationDate: input.publicationDate,
            effectiveDate: input.effectiveDate,
            status: targetStatus,
            currentVersion: nextVersionNum,
            versions: [...existing.versions, newVersion],
            duplicateWarning: input.duplicateWarning,
            updatedAt: nowIso,
          }
        : {
            id: tempId,
            referenceNumber: input.referenceNumber,
            title: input.title,
            departmentId: input.departmentId,
            department: input.department,
            programmeId: input.programmeId,
            programme: input.programme,
            targetSemester: input.targetSemester,
            academicYear: input.academicYear,
            targetAudience: input.targetAudience,
            category: input.category,
            priority: input.priority,
            status: targetStatus,
            publicationDate: input.publicationDate,
            effectiveDate: input.effectiveDate,
            currentVersion: 1,
            versions: [newVersion],
            relatedCircularIds: [],
            duplicateWarning: input.duplicateWarning,
            viewCount: 0,
            createdBy: currentUser?.name || 'Admin',
            createdAt: nowIso,
            updatedAt: nowIso,
          };

      let finalCircularId = tempId;
      let finalVersionId = tempVerId;
      let eventIds: string[] = [];

      if (isSupabaseConfigured && currentUser?.id) {
        const dbResult = await createOrReviseCircularInDb({
          circular: savedCircular,
          version: newVersion,
          isRevision: Boolean(existing),
          uploaderId: currentUser.id,
        });
        finalCircularId = dbResult.circularId;
        finalVersionId = dbResult.versionId;
        eventIds = dbResult.eventIds;
      }

      const persistedVersion: CircularVersion = {
        ...newVersion,
        id: finalVersionId,
        extractedDeadlines: newVersion.extractedDeadlines.map((ev, i) => ({
          ...ev,
          id: eventIds[i] || ev.id,
          circularId: finalCircularId,
        })),
      };

      const persistedCircular: Circular = {
        ...savedCircular,
        id: finalCircularId,
        versions: existing
          ? [...existing.versions, persistedVersion]
          : [persistedVersion],
      };

      const aiConflicts: CircularConflict[] = (initialAnalysis?.potentialConflicts || []).map(
        (pc, idx) => ({
          id: `conf-ai-${Date.now()}-${idx}`,
          circularAId: finalCircularId,
          circularBId: pc.otherCircularId,
          conflictDescription: pc.conflictDescription,
          severity: pc.severity,
          statementA: pc.statementA,
          statementB: pc.statementB,
          pageRefA: pc.pageRefA,
          pageRefB: pc.pageRefB,
          reviewStatus: 'Pending Review',
          adminNotes: '',
          detectedBy: 'gemini',
          createdAt: nowIso,
        })
      );
      const ruleConflicts = runRuleBasedConflictCheck(persistedCircular, state.circulars);
      const freshConflicts = [...aiConflicts, ...ruleConflicts];

      setState((prev) => {
        const circulars = existing
          ? prev.circulars.map((c) => (c.id === existing.id ? persistedCircular : c))
          : [persistedCircular, ...prev.circulars];

        const existingKeys = new Set(
          prev.conflicts.map(
            (c) => `${[c.circularAId, c.circularBId].sort().join('|')}|${c.conflictDescription}`
          )
        );
        const dedupedConflicts = freshConflicts.filter((nc) => {
          const key = `${[nc.circularAId, nc.circularBId].sort().join('|')}|${nc.conflictDescription}`;
          if (existingKeys.has(key)) return false;
          existingKeys.add(key);
          return true;
        });

        return {
          ...prev,
          circulars,
          conflicts: [...dedupedConflicts, ...prev.conflicts],
          auditLogs: appendAudit(prev, {
            action: existing
              ? `Uploaded Revised Version ${newVersion.versionLabel}`
              : 'Uploaded Circular',
            entityType: 'circular',
            entityId: input.referenceNumber,
            details: uploadedStoragePath
              ? `${input.fileName} stored privately (${uploadedStoragePath})`
              : `${input.fileName} (${newVersion.analysisSource})`,
          }),
        };
      });

      if (isSupabaseConfigured && freshConflicts.length > 0) {
        await insertConflictsInDb(freshConflicts).catch(() => undefined);
      }

      return {
        circularId: finalCircularId,
        versionId: finalVersionId,
        storagePath: uploadedStoragePath,
      };
    },
    [appendAudit, currentUser?.id, currentUser?.name, state.circulars]
  );

  const applyAiAnalysisToCircular = useCallback(
    async (circularId: string, analysis: AnalyzedCircularDraft) => {
      const nowIso = new Date().toISOString();
      let updatedCir: Circular | undefined;
      let updatedVersion: CircularVersion | undefined;

      setState((prev) => {
        const circulars = prev.circulars.map((c) => {
          if (c.id !== circularId) return c;
          const latestIdx = c.versions.length - 1;
          const latest = c.versions[latestIdx];
          const mappedEvents = analysis.extractedDeadlines.map((ev) => ({
            ...ev,
            circularId,
            circularVersionNumber: latest.versionNumber,
          }));
          const nextVersions = c.versions.map((v, idx) => {
            if (idx !== latestIdx) return v;
            updatedVersion = {
              ...v,
              clauses: analysis.clauses.length > 0 ? analysis.clauses : v.clauses,
              shortSummary: analysis.shortSummary || v.shortSummary,
              aiSummary: analysis.aiSummary || v.aiSummary,
              studentExplanation: analysis.studentExplanation || v.studentExplanation,
              targetAudienceText: analysis.targetAudienceText || v.targetAudienceText,
              importantDates: analysis.importantDates || v.importantDates || [],
              requiredActions: analysis.requiredActions,
              importantInstructions: analysis.importantInstructions,
              extractedDeadlines: mappedEvents,
              analysisSource: analysis.analysisSource,
              processingStatus: 'Completed',
              processingError: undefined,
            };
            return updatedVersion;
          });
          updatedCir = {
            ...c,
            status: 'Pending Review',
            versions: nextVersions,
            updatedAt: nowIso,
          };
          return updatedCir;
        });

        const ruleConflicts = updatedCir
          ? runRuleBasedConflictCheck(updatedCir, prev.circulars)
          : [];
        const aiConflicts: CircularConflict[] = analysis.potentialConflicts.map((pc, idx) => ({
          id: `conf-ai-${Date.now()}-${idx}`,
          circularAId: circularId,
          circularBId: pc.otherCircularId,
          conflictDescription: pc.conflictDescription,
          severity: pc.severity,
          statementA: pc.statementA,
          statementB: pc.statementB,
          pageRefA: pc.pageRefA,
          pageRefB: pc.pageRefB,
          reviewStatus: 'Pending Review',
          adminNotes: '',
          detectedBy: 'gemini',
          createdAt: nowIso,
        }));

        return {
          ...prev,
          circulars,
          conflicts: [...aiConflicts, ...ruleConflicts, ...prev.conflicts],
          auditLogs: appendAudit(prev, {
            action: 'Completed AI Extraction',
            entityType: 'circular',
            entityId: updatedCir?.referenceNumber || circularId,
            details: `Extracted ${analysis.extractedDeadlines.length} event(s) via ${analysis.analysisSource}.`,
          }),
        };
      });

      if (isSupabaseConfigured && updatedCir && updatedVersion) {
        await updateVersionAndPublishInDb({
          circularId: updatedCir.id,
          versionId: updatedVersion.id,
          title: updatedCir.title,
          referenceNumber: updatedCir.referenceNumber,
          status: 'Pending Review',
          publicationDate: updatedCir.publicationDate,
          version: updatedVersion,
        });
      }

      addToast({ type: 'success', title: 'Extraction ready for verification' });
    },
    [addToast, appendAudit]
  );

  const runCircularAiProcessing = useCallback(
    async (params: {
      circularId: string;
      versionId: string;
      title: string;
      referenceNumber: string;
      category: CircularCategory;
      extractedText: string;
    }): Promise<AnalyzedCircularDraft> => {
      const setVersionStage = (
        processingStatus: ProcessingStageStatus,
        processingError?: string
      ) => {
        setState((prev) => ({
          ...prev,
          circulars: prev.circulars.map((c) => {
            if (c.id !== params.circularId) return c;
            const lastIdx = c.versions.length - 1;
            return {
              ...c,
              versions: c.versions.map((v, idx) =>
                idx === lastIdx || v.id === params.versionId
                  ? { ...v, processingStatus, processingError }
                  : v
              ),
            };
          }),
        }));
      };

      setVersionStage('AI Processing', undefined);

      const existingCirculars = state.circulars
        .filter((c) => c.id !== params.circularId && c.status === 'Published')
        .map((c) => {
          const latest = getLatestVersion(c);
          return {
            id: c.id,
            circularNumber: c.referenceNumber,
            title: c.title,
            summary: latest.shortSummary || latest.aiSummary,
            rawText: latest.rawDocumentText,
          };
        });

      try {
        if (isSupabaseConfigured) {
          const { draft, persisted } = await processCircularViaEdgeFunction({
            circularId: params.circularId,
            circularVersionId: params.versionId,
            title: params.title,
            circularNumber: params.referenceNumber,
            category: params.category,
            extractedText: params.extractedText,
            existingCirculars,
          });

          if (persisted) {
            await syncFromSupabase();
          } else {
            await applyAiAnalysisToCircular(params.circularId, draft);
          }

          addToast({
            type: 'success',
            title: 'AI processing complete',
            message: `${params.referenceNumber} saved for administrator review.`,
          });
          return draft;
        }

        const draft = await analyzeCircularWithServer({
          title: params.title,
          circularNumber: params.referenceNumber,
          category: params.category,
          rawText: params.extractedText,
          existingCirculars,
        });
        await applyAiAnalysisToCircular(params.circularId, draft);
        return draft;
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Circular AI processing failed.';
        setVersionStage('Failed', message);
        if (isSupabaseConfigured) {
          await updateVersionProcessingStateInDb(
            params.versionId,
            'Failed',
            message
          ).catch(() => undefined);
        }
        throw err;
      }
    },
    [addToast, applyAiAnalysisToCircular, state.circulars, syncFromSupabase]
  );

  const getDocumentSignedUrl = useCallback(async (storagePath: string): Promise<string> => {
    return getCircularDocumentSignedUrl(storagePath);
  }, []);

  const updateAndPublishCircular = useCallback(
    async (
      circularId: string,
      updates: {
        title: string;
        referenceNumber: string;
        targetAudience: string;
        shortSummary: string;
        aiSummary: string;
        studentExplanation: string;
        importantDates: ImportantDateItem[];
        requiredActions: string[];
        importantInstructions: string[];
        extractedDeadlines: ExtractedEvent[];
        action: 'publish' | 'draft' | 'reject';
      }
    ): Promise<boolean> => {
      const nowIso = new Date().toISOString();
      const nextStatus: CircularStatus =
        updates.action === 'publish'
          ? 'Published'
          : updates.action === 'reject'
          ? 'Rejected'
          : 'Draft';

      const existing = state.circulars.find((c) => c.id === circularId);
      if (!existing) return false;
      const latestIdx = existing.versions.length - 1;
      const currentVer = existing.versions[latestIdx];
      if (!currentVer) return false;

      const updatedVersion: CircularVersion = {
        ...currentVer,
        shortSummary: updates.shortSummary,
        aiSummary: updates.aiSummary,
        studentExplanation: updates.studentExplanation,
        targetAudienceText: updates.targetAudience || currentVer.targetAudienceText,
        importantDates: updates.importantDates,
        requiredActions: updates.requiredActions,
        importantInstructions: updates.importantInstructions,
        extractedDeadlines: updates.extractedDeadlines.map((ev) => ({
          ...ev,
          circularId: existing.id,
          circularVersionNumber: currentVer.versionNumber,
          approvalStatus: ev.approvalStatus,
        })),
        publishedAt: updates.action === 'publish' ? nowIso : currentVer.publishedAt,
      };

      const updatedCircular: Circular = {
        ...existing,
        title: updates.title,
        referenceNumber: updates.referenceNumber,
        targetAudience: updates.targetAudience || existing.targetAudience,
        status: nextStatus,
        publicationDate:
          updates.action === 'publish' ? nowIso.slice(0, 10) : existing.publicationDate,
        versions: existing.versions.map((v, idx) => (idx === latestIdx ? updatedVersion : v)),
        updatedAt: nowIso,
      };

      if (isSupabaseConfigured) {
        try {
          await updateVersionAndPublishInDb({
            circularId: updatedCircular.id,
            versionId: updatedVersion.id,
            title: updates.title,
            referenceNumber: updates.referenceNumber,
            status: nextStatus,
            publicationDate: updatedCircular.publicationDate,
            version: updatedVersion,
          });
        } catch (err) {
          addToast({
            type: 'error',
            title: 'Supabase save failed',
            message: err instanceof Error ? err.message : 'Admin permission required.',
          });
          return false;
        }
      }

      setState((prev) => {
        let nextNotifications = prev.notifications;
        if (updates.action === 'publish' && !isSupabaseConfigured) {
          const isRevision = updatedCircular.versions.length > 1;
          nextNotifications = [
            {
              id: `notif-${Date.now()}`,
              studentId: 'preview-student',
              title: isRevision
                ? `Revised Circular: ${updatedCircular.referenceNumber} (v${updatedCircular.currentVersion}.0)`
                : `New Circular Published: ${updatedCircular.title}`,
              message: updates.studentExplanation || updates.shortSummary,
              notificationType: isRevision ? 'Revised Circular' : 'New Circular',
              relatedCircularId: updatedCircular.id,
              isRead: false,
              createdAt: nowIso,
            },
            ...prev.notifications,
          ];
        }

        return {
          ...prev,
          circulars: prev.circulars.map((c) => (c.id === circularId ? updatedCircular : c)),
          notifications: nextNotifications,
          auditLogs: appendAudit(prev, {
            action:
              updates.action === 'publish'
                ? 'Approved & Published Circular'
                : updates.action === 'reject'
                ? 'Rejected Circular Draft'
                : 'Saved Review Draft',
            entityType: 'circular',
            entityId: updates.referenceNumber,
            details:
              updates.action === 'publish'
                ? `Published v${updatedCircular.currentVersion}.0 with ${
                    updatedVersion.extractedDeadlines.filter((e) => e.approvalStatus === 'Approved')
                      .length
                  } approved event(s).`
                : `Marked as ${nextStatus}.`,
          }),
        };
      });

      addToast({
        type: 'success',
        title:
          updates.action === 'publish'
            ? 'Circular published'
            : updates.action === 'reject'
            ? 'Circular rejected'
            : 'Draft saved',
      });
      return true;
    },
    [addToast, appendAudit, state.circulars]
  );

  const updateCircularMetadata = useCallback(
    (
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
      }
    ) => {
      const dept = state.departments.find((d) => d.id === updates.departmentId);
      const prog = state.programmes.find((p) => p.id === updates.programmeId);
      const targetAudience = `${prog?.programmeName || 'All Programmes'} · ${updates.targetSemester}`;
      const nowIso = new Date().toISOString();

      setState((prev) => ({
        ...prev,
        circulars: prev.circulars.map((c) =>
          c.id === circularId
            ? {
                ...c,
                title: updates.title,
                referenceNumber: updates.referenceNumber,
                category: updates.category,
                priority: updates.priority,
                departmentId: updates.departmentId,
                department: dept?.departmentName || c.department,
                programmeId: updates.programmeId,
                programme: prog?.programmeName || c.programme,
                targetSemester: updates.targetSemester,
                academicYear: updates.academicYear,
                targetAudience,
                updatedAt: nowIso,
              }
            : c
        ),
        auditLogs: appendAudit(prev, {
          action: 'Updated Circular Metadata',
          entityType: 'circular',
          entityId: updates.referenceNumber,
          details: `Updated category (${updates.category}), audience (${updates.targetSemester}).`,
        }),
      }));

      if (isSupabaseConfigured) {
        updateCircularMetadataInDb(circularId, {
          ...updates,
          targetAudience,
        }).catch((err) => {
          addToast({
            type: 'error',
            title: 'Metadata update failed',
            message: err instanceof Error ? err.message : 'Database error',
          });
        });
      }

      addToast({ type: 'success', title: 'Circular metadata updated' });
    },
    [addToast, appendAudit, state.departments, state.programmes]
  );

  const setCircularStatus = useCallback(
    (circularId: string, status: CircularStatus) => {
      setState((prev) => {
        const target = prev.circulars.find((c) => c.id === circularId);
        return {
          ...prev,
          circulars: prev.circulars.map((c) =>
            c.id === circularId ? { ...c, status, updatedAt: new Date().toISOString() } : c
          ),
          auditLogs: appendAudit(prev, {
            action: `Changed Status to ${status}`,
            entityType: 'circular',
            entityId: target?.referenceNumber || circularId,
            details: target?.title || '',
          }),
        };
      });

      if (isSupabaseConfigured) {
        updateCircularStatusInDb(circularId, status).catch((err) => {
          addToast({
            type: 'error',
            title: 'Status update failed',
            message: err instanceof Error ? err.message : 'Database error',
          });
        });
      }

      addToast({ type: 'info', title: `Circular marked ${status}` });
    },
    [addToast, appendAudit]
  );

  const deleteCircular = useCallback(
    (circularId: string) => {
      setState((prev) => {
        const target = prev.circulars.find((c) => c.id === circularId);
        return {
          ...prev,
          circulars: prev.circulars.filter((c) => c.id !== circularId),
          conflicts: prev.conflicts.filter(
            (cf) => cf.circularAId !== circularId && cf.circularBId !== circularId
          ),
          auditLogs: appendAudit(prev, {
            action: 'Deleted Circular',
            entityType: 'circular',
            entityId: target?.referenceNumber || circularId,
            details: target?.title || '',
          }),
        };
      });

      if (isSupabaseConfigured) {
        deleteCircularInDb(circularId).catch((err) => {
          addToast({
            type: 'error',
            title: 'Delete failed',
            message: err instanceof Error ? err.message : 'Database error',
          });
        });
      }

      addToast({ type: 'info', title: 'Circular deleted' });
    },
    [addToast, appendAudit]
  );

  const reviewConflict = useCallback(
    (
      conflictId: string,
      status: ConflictReviewStatus,
      adminNotes: string,
      resolutionDecision: ConflictResolutionDecision = 'None',
      authoritativeCircularId?: string
    ) => {
      const nowIso = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        conflicts: prev.conflicts.map((cf) =>
          cf.id === conflictId
            ? {
                ...cf,
                reviewStatus: status,
                adminNotes,
                resolutionDecision,
                authoritativeCircularId,
                reviewedAt: nowIso,
              }
            : cf
        ),
        auditLogs: appendAudit(prev, {
          action: `Conflict Marked ${status}`,
          entityType: 'conflict',
          entityId: conflictId,
          details: [
            resolutionDecision && resolutionDecision !== 'None'
              ? `Decision: ${resolutionDecision}`
              : '',
            adminNotes || `Conflict status updated to ${status}.`,
          ]
            .filter(Boolean)
            .join(' · '),
        }),
      }));

      if (isSupabaseConfigured) {
        reviewConflictInDb(
          conflictId,
          status,
          adminNotes,
          resolutionDecision,
          authoritativeCircularId
        ).catch((err) => {
          addToast({
            type: 'error',
            title: 'Conflict update failed',
            message: err instanceof Error ? err.message : 'Database error',
          });
        });
      }

      addToast({ type: 'success', title: `Conflict marked ${status}` });
    },
    [addToast, appendAudit]
  );

  const saveVersionComparisonNote = useCallback(
    (circularId: string, newVersionId: string, note: VersionComparisonNote) => {
      const pairKey = `${note.oldVersionNumber}->${note.newVersionNumber}`;
      setState((prev) => ({
        ...prev,
        circulars: prev.circulars.map((c) => {
          if (c.id !== circularId) return c;
          return {
            ...c,
            versions: c.versions.map((v) =>
              v.id === newVersionId
                ? {
                    ...v,
                    versionComparisons: {
                      ...(v.versionComparisons || {}),
                      [pairKey]: note,
                    },
                  }
                : v
            ),
          };
        }),
      }));
    },
    []
  );

  const submitFeedback = useCallback(
    (circularId: string, message: string) => {
      const tempId = `fb-${Date.now()}`;
      const studentId = currentUser?.id || 'preview-student';
      const studentName = currentUser?.name || 'Student';
      const studentEmail = currentUser?.email || '';

      const fb: StudentFeedback = {
        id: tempId,
        studentId,
        studentName,
        studentEmail,
        circularId,
        message: message.trim(),
        status: 'Open',
        createdAt: new Date().toISOString(),
      };
      setState((prev) => ({
        ...prev,
        feedback: [fb, ...prev.feedback],
      }));

      if (isSupabaseConfigured && currentUser?.id) {
        insertFeedbackInDb({
          studentId,
          studentName,
          studentEmail,
          circularId,
          message: message.trim(),
        })
          .then((realId) => {
            setState((prev) => ({
              ...prev,
              feedback: prev.feedback.map((f) => (f.id === tempId ? { ...f, id: realId } : f)),
            }));
          })
          .catch((err) => {
            addToast({
              type: 'error',
              title: 'Failed to submit feedback',
              message: err instanceof Error ? err.message : 'Database error',
            });
          });
      }

      addToast({
        type: 'success',
        title: 'Clarification request sent',
        message: 'An administrator will review and respond in-app.',
      });
    },
    [addToast, currentUser?.email, currentUser?.id, currentUser?.name]
  );

  const respondToFeedback = useCallback(
    (feedbackId: string, response: string, status: FeedbackStatus) => {
      const nowIso = new Date().toISOString();
      setState((prev) => {
        const target = prev.feedback.find((f) => f.id === feedbackId);
        const relatedCir = prev.circulars.find((c) => c.id === target?.circularId);
        return {
          ...prev,
          feedback: prev.feedback.map((f) =>
            f.id === feedbackId
              ? { ...f, response: response.trim(), status, respondedAt: nowIso }
              : f
          ),
          notifications:
            target && !isSupabaseConfigured
              ? [
                  {
                    id: `notif-fb-${Date.now()}`,
                    studentId: target.studentId,
                    title: `Clarification Response: ${relatedCir?.referenceNumber || 'Circular'}`,
                    message: response.trim(),
                    notificationType: 'Clarification Response',
                    relatedCircularId: target.circularId,
                    isRead: false,
                    createdAt: nowIso,
                  },
                  ...prev.notifications,
                ]
              : prev.notifications,
          auditLogs: appendAudit(prev, {
            action: `Feedback ${status}`,
            entityType: 'feedback',
            entityId: feedbackId,
            details: `Replied on ${relatedCir?.referenceNumber || 'circular'}.`,
          }),
        };
      });

      if (isSupabaseConfigured) {
        respondToFeedbackInDb(feedbackId, response.trim(), status).catch((err) => {
          addToast({
            type: 'error',
            title: 'Failed to save response',
            message: err instanceof Error ? err.message : 'Database error',
          });
        });
      }

      addToast({ type: 'success', title: 'Response sent to student' });
    },
    [addToast, appendAudit]
  );

  const toggleBookmark = useCallback(
    (circularId: string) => {
      const studentId = currentUser?.id || 'preview-student';
      const previousBookmarks = state.bookmarks;
      const currentlySaved = previousBookmarks.some((b) => b.circularId === circularId);
      const saved = !currentlySaved;
      const tempId = `bm-${Date.now()}`;

      setState((prev) => ({
        ...prev,
        bookmarks: currentlySaved
          ? prev.bookmarks.filter((b) => b.circularId !== circularId)
          : [
              {
                id: tempId,
                studentId,
                circularId,
                createdAt: new Date().toISOString(),
              },
              ...prev.bookmarks,
            ],
      }));

      if (isSupabaseConfigured && currentUser?.id) {
        toggleBookmarkInDb(currentUser.id, circularId, currentlySaved)
          .then((realId) => {
            if (realId) {
              setState((prev) => ({
                ...prev,
                bookmarks: prev.bookmarks.map((b) =>
                  b.id === tempId ? { ...b, id: realId } : b
                ),
              }));
            }
          })
          .catch((err) => {
            setState((prev) => ({ ...prev, bookmarks: previousBookmarks }));
            addToast({
              type: 'error',
              title: 'Bookmark sync failed',
              message: err instanceof Error ? err.message : 'Database error',
            });
          });
      }

      addToast({
        type: 'info',
        title: saved ? 'Circular bookmarked' : 'Bookmark removed',
      });
    },
    [addToast, currentUser?.id, state.bookmarks]
  );

  const markCircularRead = useCallback(
    (circularId: string, incrementView = false, isRead = true) => {
      const targetCircular = state.circulars.find((c) => c.id === circularId);
      const latestVersionNumber = targetCircular ? getLatestVersion(targetCircular)?.versionNumber || 1 : 1;

      setState((prev) => {
        const alreadyRead = prev.readCircularIds.includes(circularId);
        const nextReadIds = isRead
          ? alreadyRead
            ? prev.readCircularIds
            : [...prev.readCircularIds, circularId]
          : prev.readCircularIds.filter((id) => id !== circularId);

        return {
          ...prev,
          readCircularIds: nextReadIds,
          circulars:
            incrementView && isRead
              ? prev.circulars.map((c) =>
                  c.id === circularId ? { ...c, viewCount: c.viewCount + 1 } : c
                )
              : prev.circulars,
        };
      });

      if (isSupabaseConfigured && currentUser?.id) {
        setCircularReadStatusInDb(currentUser.id, circularId, latestVersionNumber, isRead).catch(
          () => undefined
        );
        if (incrementView && isRead) {
          incrementCircularViewInDb(circularId).catch(() => undefined);
        }
      }
    },
    [currentUser?.id, state.circulars]
  );

  const markNotificationRead = useCallback(
    (notificationId: string) => {
      setState((prev) => ({
        ...prev,
        notifications: prev.notifications.map((n) =>
          n.id === notificationId ? { ...n, isRead: true } : n
        ),
      }));
      if (isSupabaseConfigured && currentUser?.id) {
        markNotificationReadInDb(currentUser.id, notificationId).catch(() => undefined);
      }
    },
    [currentUser?.id]
  );

  const markAllNotificationsRead = useCallback(() => {
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => ({ ...n, isRead: true })),
    }));
    if (isSupabaseConfigured && currentUser?.id) {
      markNotificationReadInDb(currentUser.id).catch(() => undefined);
    }
  }, [currentUser?.id]);

  const translateCircularSummary = useCallback(
    async (circularId: string, targetLanguage: PreferredLanguage, versionNumber?: number) => {
      const cir = state.circulars.find((c) => c.id === circularId);
      if (!cir) return;
      const targetVersion =
        (versionNumber
          ? cir.versions.find((v) => v.versionNumber === versionNumber)
          : undefined) || getLatestVersion(cir);
      if (
        !targetVersion ||
        targetLanguage === 'English' ||
        targetVersion.translations[targetLanguage]
      ) {
        return;
      }

      const translated = await translateCircularWithServer({
        circularId: cir.id,
        versionId: targetVersion.id,
        title: cir.title,
        summary: targetVersion.aiSummary,
        studentExplanation: targetVersion.studentExplanation,
        requiredActions: targetVersion.requiredActions,
        targetLanguage,
      });

      setState((prev) => ({
        ...prev,
        circulars: prev.circulars.map((c) => {
          if (c.id !== circularId) return c;
          return {
            ...c,
            versions: c.versions.map((v) =>
              v.id === targetVersion.id || v.versionNumber === targetVersion.versionNumber
                ? {
                    ...v,
                    translations: {
                      ...v.translations,
                      [targetLanguage]: translated,
                    },
                  }
                : v
            ),
          };
        }),
      }));
    },
    [state.circulars]
  );

  const sendAssistantQuestion = useCallback(
    async (question: string) => {
      const trimmed = question.trim();
      if (!trimmed) return;

      const userMsg: AssistantMessage = {
        id: `msg-u-${Date.now()}`,
        role: 'user',
        content: trimmed,
        timestamp: new Date().toISOString(),
      };

      setState((prev) => ({
        ...prev,
        assistantMessages: [...prev.assistantMessages, userMsg],
      }));

      const publishedCirculars = state.circulars.filter((c) => c.status === 'Published');
      const result = await askAssistantWithServer({
        question: trimmed,
        preferredLanguage: currentUser?.preferredLanguage || 'English',
        circulars: publishedCirculars,
      });

      const assistantMsg: AssistantMessage = {
        id: `msg-a-${Date.now()}`,
        role: 'assistant',
        content: result.answer,
        citations: result.citations,
        unableToVerify: result.unableToVerify,
        timestamp: new Date().toISOString(),
      };

      setState((prev) => ({
        ...prev,
        assistantMessages: [...prev.assistantMessages, assistantMsg],
      }));
    },
    [currentUser?.preferredLanguage, state.circulars]
  );

  const clearAssistantMessages = useCallback(() => {
    setState((prev) => ({
      ...prev,
      assistantMessages: [
        {
          id: `msg-welcome-${Date.now()}`,
          role: 'assistant',
          content:
            'Ask any question about published circulars. Responses cite exact official circulars and page references.',
          timestamp: new Date().toISOString(),
        },
      ],
    }));
  }, []);

  const createTask = useCallback(
    (task: Omit<StudentTask, 'id' | 'studentId' | 'createdAt'>) => {
      const tempId = `task-${Date.now()}`;
      const studentId = currentUser?.id || 'preview-student';
      const created: StudentTask = {
        ...task,
        id: tempId,
        studentId,
        createdAt: new Date().toISOString(),
      };
      setState((prev) => ({ ...prev, tasks: [created, ...prev.tasks] }));

      if (isSupabaseConfigured && currentUser?.id) {
        createTaskInDb(currentUser.id, task)
          .then((realId) => {
            setState((prev) => ({
              ...prev,
              tasks: prev.tasks.map((t) => (t.id === tempId ? { ...t, id: realId } : t)),
            }));
          })
          .catch((err) => {
            addToast({
              type: 'error',
              title: 'Task sync failed',
              message: err instanceof Error ? err.message : 'Database error',
            });
          });
      }

      addToast({ type: 'success', title: 'Task added', message: created.title });
    },
    [addToast, currentUser?.id]
  );

  const updateTask = useCallback(
    (task: StudentTask) => {
      setState((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) => (t.id === task.id ? task : t)),
      }));
      if (isSupabaseConfigured && currentUser?.id) {
        updateTaskInDb(task).catch((err) => {
          addToast({
            type: 'error',
            title: 'Task update failed',
            message: err instanceof Error ? err.message : 'Database error',
          });
        });
      }
      addToast({ type: 'success', title: 'Task updated' });
    },
    [addToast, currentUser?.id]
  );

  const toggleTaskCompletion = useCallback(
    (taskId: string) => {
      let updated: StudentTask | undefined;
      setState((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) => {
          if (t.id !== taskId) return t;
          updated = { ...t, completed: !t.completed };
          return updated;
        }),
      }));
      if (isSupabaseConfigured && currentUser?.id && updated) {
        updateTaskInDb(updated).catch(() => undefined);
      }
    },
    [currentUser?.id]
  );

  const deleteTask = useCallback(
    (taskId: string) => {
      setState((prev) => ({
        ...prev,
        tasks: prev.tasks.filter((t) => t.id !== taskId),
      }));
      if (isSupabaseConfigured && currentUser?.id) {
        deleteTaskInDb(taskId, currentUser.id).catch((err) => {
          addToast({
            type: 'error',
            title: 'Task deletion failed',
            message: err instanceof Error ? err.message : 'Database error',
          });
        });
      }
      addToast({ type: 'info', title: 'Task removed' });
    },
    [addToast, currentUser?.id]
  );

  const triggerReminderJob = useCallback(async (): Promise<ReminderDispatchResult> => {
    const res = await triggerDeadlineRemindersViaEdgeFunction();
    await syncFromSupabase();
    addToast({
      type: 'success',
      title: 'Deadline reminders executed',
      message: `${res.inAppCreated} in-app reminder(s), ${res.emailsSent} email(s) dispatched.`,
    });
    return res;
  }, [addToast, syncFromSupabase]);

  const resetDemoData = useCallback(() => {
    if (isSupabaseConfigured) {
      syncFromSupabase();
      addToast({ type: 'info', title: 'Refreshed data from Supabase' });
      return;
    }
    const fresh = storageService.resetState();
    setState(fresh);
    addToast({ type: 'info', title: 'Local preview data restored' });
  }, [addToast, syncFromSupabase]);

  const retrySupabaseSync = useCallback(async () => {
    await syncFromSupabase();
  }, [syncFromSupabase]);

  return (
    <AppContext.Provider
      value={{
        state,
        currentUser,
        backendStatus,
        authLoading,
        dataLoading,
        dbError,
        route,
        toasts,
        navigate,
        addToast,
        dismissToast,
        retrySupabaseSync,
        loginWithEmail,
        requestPasswordReset,
        completePasswordReset,
        loginDemoRole,
        logout,
        updateStudentProfile,
        saveUploadedCircular,
        runCircularAiProcessing,
        applyAiAnalysisToCircular,
        getDocumentSignedUrl,
        updateAndPublishCircular,
        updateCircularMetadata,
        setCircularStatus,
        deleteCircular,
        addDetectedConflicts,
        reviewConflict,
        saveVersionComparisonNote,
        submitFeedback,
        respondToFeedback,
        toggleBookmark,
        markCircularRead,
        markNotificationRead,
        markAllNotificationsRead,
        translateCircularSummary,
        sendAssistantQuestion,
        clearAssistantMessages,
        createTask,
        updateTask,
        toggleTaskCompletion,
        deleteTask,
        triggerReminderJob,
        resetDemoData,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}

export { getLatestVersion };
