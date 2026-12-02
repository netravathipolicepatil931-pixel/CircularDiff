import { createClient } from '@supabase/supabase-js';

function getCorsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('Origin') || '';
  const configured = (Deno.env.get('ALLOWED_ORIGINS') || Deno.env.get('APP_URL') || '')
    .split(',')
    .map((s: string) => s.trim())
    .filter(Boolean);

  let allowedOrigin = '';
  if (configured.length > 0) {
    if (origin && configured.includes(origin)) {
      allowedOrigin = origin;
    }
  } else if (
    origin &&
    (origin.startsWith('http://localhost:') || origin.startsWith('http://127.0.0.1:'))
  ) {
    allowedOrigin = origin;
  }

  const headers: Record<string, string> = {
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
  if (allowedOrigin) {
    headers['Access-Control-Allow-Origin'] = allowedOrigin;
  }
  return headers;
}

function jsonResponse(
  body: Record<string, unknown>,
  status: number,
  corsHeaders: Record<string, string>
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function constantTimeEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function formatYmdUtc(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function addDaysYmd(baseYmd: string, days: number): string {
  const dt = new Date(`${baseYmd}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return formatYmdUtc(dt);
}

async function sendResendEmail(params: {
  apiKey: string;
  from: string;
  to: string;
  subject: string;
  text: string;
  html: string;
}): Promise<{ ok: boolean; error?: string }> {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: params.from,
      to: [params.to],
      subject: params.subject,
      text: params.text,
      html: params.html,
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => `HTTP ${res.status}`);
    return { ok: false, error: errText.slice(0, 240) };
  }
  return { ok: true };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

Deno.serve(async (req: Request) => {
  const corsHeaders = getCorsHeaders(req);

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed.' }, 405, corsHeaders);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

  if (!supabaseUrl || !supabaseAnonKey || !supabaseServiceKey) {
    return jsonResponse(
      { error: 'Supabase Edge Function environment variables are incomplete.' },
      500,
      corsHeaders
    );
  }

  const adminClient = createClient(supabaseUrl, supabaseServiceKey);

  // Dual auth mode: scheduled cron secret OR authenticated admin Bearer JWT
  const cronSecretExpected = (Deno.env.get('REMINDER_CRON_SECRET') || '').trim();
  const cronSecretProvided = (req.headers.get('x-cron-secret') || '').trim();
  const authHeader = req.headers.get('Authorization');

  let authorizedActorId: string | null = null;
  let authorizedActorName = 'Scheduled Reminder Job';

  if (
    cronSecretExpected.length >= 16 &&
    cronSecretProvided.length > 0 &&
    constantTimeEquals(cronSecretProvided, cronSecretExpected)
  ) {
    authorizedActorName = 'Scheduled Cron Job';
  } else if (authHeader && authHeader.startsWith('Bearer ')) {
    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const {
      data: { user },
      error: userErr,
    } = await userClient.auth.getUser();
    if (userErr || !user) {
      return jsonResponse({ error: 'Invalid or expired authentication session.' }, 401, corsHeaders);
    }
    const { data: profile } = await adminClient
      .from('profiles')
      .select('id, role, full_name')
      .eq('id', user.id)
      .maybeSingle();

    if (!profile || profile.role !== 'admin') {
      return jsonResponse(
        { error: 'Forbidden: Administrator role required to run reminder dispatches.' },
        403,
        corsHeaders
      );
    }
    authorizedActorId = String(profile.id);
    authorizedActorName = String(profile.full_name || 'Administrator');
  } else {
    return jsonResponse(
      { error: 'Unauthorized: Provide valid Admin Bearer token or configured x-cron-secret.' },
      401,
      corsHeaders
    );
  }

  const todayYmd = formatYmdUtc(new Date());
  const eventWindowEndYmd = addDaysYmd(todayYmd, 3);
  const taskWindowEndYmd = addDaysYmd(todayYmd, 2);

  const resendApiKey = (Deno.env.get('RESEND_API_KEY') || '').trim();
  const emailFrom = (Deno.env.get('EMAIL_FROM') || 'CircularDiff <noreply@circulardiff.local>').trim();
  const emailConfigured = resendApiKey.length > 0;

  try {
    const [eventsRes, tasksRes, studentsRes, deptsRes, progsRes, dispatchesRes] = await Promise.all([
      adminClient
        .from('extracted_events')
        .select(
          'id, circular_id, event_title, event_type, event_date, event_time, location, circulars!inner(id, title, circular_number, status, department_id, programme_id, target_semester, academic_year)'
        )
        .eq('approval_status', 'Approved')
        .eq('circulars.status', 'Published')
        .gte('event_date', todayYmd)
        .lte('event_date', eventWindowEndYmd),
      adminClient
        .from('student_tasks')
        .select('id, student_id, circular_id, linked_circular_ref, title, due_date, due_time, status')
        .eq('status', 'Pending')
        .gte('due_date', todayYmd)
        .lte('due_date', taskWindowEndYmd),
      adminClient
        .from('profiles')
        .select(
          'id, full_name, email, department_id, programme_id, semester, academic_year, notification_settings'
        )
        .eq('role', 'student'),
      adminClient.from('departments').select('id, department_code'),
      adminClient.from('programmes').select('id, programme_code'),
      adminClient
        .from('reminder_dispatches')
        .select('recipient_id, source_kind, source_id')
        .eq('reminder_date', todayYmd),
    ]);

    if (eventsRes.error) throw new Error(eventsRes.error.message);
    if (tasksRes.error) throw new Error(tasksRes.error.message);
    if (studentsRes.error) throw new Error(studentsRes.error.message);

    const globalDeptIds = new Set(
      (deptsRes.data || [])
        .filter((d) => d.department_code === 'ALL' || d.department_code === 'REG')
        .map((d) => String(d.id))
    );
    const globalProgIds = new Set(
      (progsRes.data || [])
        .filter((p) => p.programme_code === 'ALL')
        .map((p) => String(p.id))
    );

    const alreadySentKeys = new Set(
      (dispatchesRes.data || []).map(
        (d) => `${d.recipient_id}:${d.source_kind}:${d.source_id}`
      )
    );

    const students = (studentsRes.data || []) as Array<Record<string, unknown>>;
    const studentById = new Map<string, Record<string, unknown>>(
      students.map((s) => [String(s.id), s])
    );

    let inAppCreated = 0;
    let emailsSent = 0;
    let emailsFailed = 0;
    let skippedDuplicate = 0;

    // A. Process approved circular deadline events for eligible students
    for (const evRaw of (eventsRes.data || []) as Array<Record<string, unknown>>) {
      const cir = evRaw.circulars as Record<string, unknown>;
      const eventId = String(evRaw.id);
      const circularId = String(evRaw.circular_id);
      const title = `Deadline Reminder: ${String(evRaw.event_title)}`;
      const msg = `${String(cir.circular_number)} — Due ${String(evRaw.event_date)}${
        evRaw.event_time ? ` at ${String(evRaw.event_time)}` : ''
      }${evRaw.location ? ` (${String(evRaw.location)})` : ''}.`;

      for (const student of students) {
        const settings = (student.notification_settings || {}) as Record<string, unknown>;
        if (settings.deadlineReminders === false) continue;

        const cirDeptId = cir.department_id ? String(cir.department_id) : '';
        const cirProgId = cir.programme_id ? String(cir.programme_id) : '';
        const cirSem = String(cir.target_semester || '');
        const cirYear = String(cir.academic_year || '');

        const deptOk =
          !cirDeptId ||
          globalDeptIds.has(cirDeptId) ||
          !student.department_id ||
          String(student.department_id) === cirDeptId;
        const progOk =
          !cirProgId ||
          globalProgIds.has(cirProgId) ||
          !student.programme_id ||
          String(student.programme_id) === cirProgId;
        const semOk =
          !cirSem ||
          cirSem === 'All Semesters' ||
          !student.semester ||
          String(student.semester) === cirSem;
        const yearOk =
          !cirYear ||
          cirYear === 'All' ||
          cirYear === 'All Academic Years' ||
          !student.academic_year ||
          String(student.academic_year) === cirYear;

        if (!deptOk || !progOk || !semOk || !yearOk) continue;

        const studentId = String(student.id);
        const dedupeKey = `${studentId}:event:${eventId}`;
        if (alreadySentKeys.has(dedupeKey)) {
          skippedDuplicate += 1;
          continue;
        }
        alreadySentKeys.add(dedupeKey);

        const { error: notifErr } = await adminClient.from('notifications').insert({
          student_id: studentId,
          title,
          message: msg,
          notification_type: 'Deadline Reminder',
          related_circular_id: circularId,
          is_read: false,
        });

        let emailSent = false;
        let emailStatus: 'sent' | 'skipped' | 'failed' | 'unconfigured' = emailConfigured
          ? 'skipped'
          : 'unconfigured';
        let emailError: string | null = null;

        if (!notifErr) {
          inAppCreated += 1;
        }

        const studentEmail = String(student.email || '').trim();
        if (emailConfigured && settings.emailDigest === true && studentEmail) {
          const emailRes = await sendResendEmail({
            apiKey: resendApiKey,
            from: emailFrom,
            to: studentEmail,
            subject: `[CircularDiff] ${title}`,
            text: `Hello ${String(student.full_name || 'Student')},\n\n${msg}\n\nLog in to CircularDiff to inspect the official circular.`,
            html: `<p>Hello ${escapeHtml(String(student.full_name || 'Student'))},</p><p><strong>${escapeHtml(title)}</strong></p><p>${escapeHtml(msg)}</p>`,
          });
          if (emailRes.ok) {
            emailSent = true;
            emailStatus = 'sent';
            emailsSent += 1;
          } else {
            emailStatus = 'failed';
            emailError = emailRes.error || 'Email delivery failed';
            emailsFailed += 1;
          }
        }

        await adminClient.from('reminder_dispatches').upsert(
          {
            recipient_id: studentId,
            source_kind: 'event',
            source_id: eventId,
            reminder_date: todayYmd,
            in_app_sent: !notifErr,
            email_sent: emailSent,
            email_status: emailStatus,
            error_message: emailError || (notifErr ? notifErr.message : null),
          },
          { onConflict: 'recipient_id,source_kind,source_id,reminder_date' }
        );
      }
    }

    // B. Process upcoming incomplete personal/circular-linked student tasks
    for (const taskRaw of (tasksRes.data || []) as Array<Record<string, unknown>>) {
      const studentId = String(taskRaw.student_id);
      const student = studentById.get(studentId);
      if (!student) continue;

      const settings = (student.notification_settings || {}) as Record<string, unknown>;
      if (settings.deadlineReminders === false) continue;

      const taskId = String(taskRaw.id);
      const dedupeKey = `${studentId}:task:${taskId}`;
      if (alreadySentKeys.has(dedupeKey)) {
        skippedDuplicate += 1;
        continue;
      }
      alreadySentKeys.add(dedupeKey);

      const title = `Task Due Soon: ${String(taskRaw.title)}`;
      const msg = `Due ${String(taskRaw.due_date)}${
        taskRaw.due_time ? ` at ${String(taskRaw.due_time)}` : ''
      }${taskRaw.linked_circular_ref ? ` (Linked to ${String(taskRaw.linked_circular_ref)})` : ''}.`;

      const { error: notifErr } = await adminClient.from('notifications').insert({
        student_id: studentId,
        title,
        message: msg,
        notification_type: 'Task Reminder',
        related_circular_id: taskRaw.circular_id ? String(taskRaw.circular_id) : null,
        is_read: false,
      });

      let emailSent = false;
      let emailStatus: 'sent' | 'skipped' | 'failed' | 'unconfigured' = emailConfigured
        ? 'skipped'
        : 'unconfigured';
      let emailError: string | null = null;

      if (!notifErr) {
        inAppCreated += 1;
      }

      const studentEmail = String(student.email || '').trim();
      if (emailConfigured && settings.emailDigest === true && studentEmail) {
        const emailRes = await sendResendEmail({
          apiKey: resendApiKey,
          from: emailFrom,
          to: studentEmail,
          subject: `[CircularDiff] ${title}`,
          text: `Hello ${String(student.full_name || 'Student')},\n\n${msg}\n\nOpen My Tasks in CircularDiff to update completion status.`,
          html: `<p>Hello ${escapeHtml(String(student.full_name || 'Student'))},</p><p><strong>${escapeHtml(title)}</strong></p><p>${escapeHtml(msg)}</p>`,
        });
        if (emailRes.ok) {
          emailSent = true;
          emailStatus = 'sent';
          emailsSent += 1;
        } else {
          emailStatus = 'failed';
          emailError = emailRes.error || 'Email delivery failed';
          emailsFailed += 1;
        }
      }

      await adminClient.from('reminder_dispatches').upsert(
        {
          recipient_id: studentId,
          source_kind: 'task',
          source_id: taskId,
          reminder_date: todayYmd,
          in_app_sent: !notifErr,
          email_sent: emailSent,
          email_status: emailStatus,
          error_message: emailError || (notifErr ? notifErr.message : null),
        },
        { onConflict: 'recipient_id,source_kind,source_id,reminder_date' }
      );
    }

    if (authorizedActorId) {
      await adminClient.from('audit_logs').insert({
        user_id: authorizedActorId,
        user_name: authorizedActorName,
        action: 'Ran Deadline Reminder Job',
        entity_type: 'event',
        entity_id: todayYmd,
        details: `Created ${inAppCreated} in-app reminder(s), sent ${emailsSent} email(s), skipped ${skippedDuplicate} duplicate(s).`,
      });
    }

    console.log(
      JSON.stringify({
        event: 'deadline_reminders_completed',
        reminderDate: todayYmd,
        emailConfigured,
        inAppCreated,
        emailsSent,
        emailsFailed,
        skippedDuplicate,
      })
    );

    return jsonResponse(
      {
        ok: true,
        reminderDate: todayYmd,
        emailConfigured,
        inAppCreated,
        emailsSent,
        emailsFailed,
        skippedDuplicate,
      },
      200,
      corsHeaders
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Deadline reminder execution failed.';
    console.error(JSON.stringify({ event: 'deadline_reminders_failed', message }));
    return jsonResponse({ error: message }, 500, corsHeaders);
  }
});
