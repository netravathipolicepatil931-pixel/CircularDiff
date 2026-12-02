import React, { useMemo, useState } from 'react';
import { Bell, CheckCircle2, Globe2, GraduationCap, Save, User } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { NotificationSettings, PreferredLanguage } from '../../types';

const SEMESTERS = [
  'Semester 1',
  'Semester 2',
  'Semester 3',
  'Semester 4',
  'Semester 5',
  'Semester 6',
  'Semester 7',
  'Semester 8',
];

const LANGUAGES: PreferredLanguage[] = ['English', 'Kannada', 'Hindi'];
const ACADEMIC_YEARS = ['2025-26', '2026-27', '2027-28'];

export const StudentProfilePage: React.FC = () => {
  const { state, currentUser, navigate, updateStudentProfile } = useApp();

  const [name, setName] = useState(currentUser?.name || '');
  const [departmentId, setDepartmentId] = useState(
    currentUser?.departmentId || state.departments[0]?.id || ''
  );
  const [programmeId, setProgrammeId] = useState(currentUser?.programmeId || '');
  const [semester, setSemester] = useState(currentUser?.semester || 'Semester 6');
  const [academicYear, setAcademicYear] = useState(currentUser?.academicYear || '2026-27');
  const [preferredLanguage, setPreferredLanguage] = useState<PreferredLanguage>(
    currentUser?.preferredLanguage || 'English'
  );
  const [notificationSettings, setNotificationSettings] = useState<NotificationSettings>(
    currentUser?.notificationSettings || {
      newCirculars: true,
      revisedCirculars: true,
      deadlineReminders: true,
      feedbackReplies: true,
      emailDigest: false,
    }
  );
  const [errorMsg, setErrorMsg] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);

  const availableDepartments = useMemo(
    () =>
      state.departments.filter(
        (d) => d.departmentCode !== 'ALL' && d.departmentCode !== 'REG'
      ),
    [state.departments]
  );

  const availableProgrammes = useMemo(
    () => state.programmes.filter((p) => p.departmentId === departmentId),
    [departmentId, state.programmes]
  );

  const handleDepartmentChange = (nextDeptId: string) => {
    setDepartmentId(nextDeptId);
    const matching = state.programmes.filter((p) => p.departmentId === nextDeptId);
    setProgrammeId(matching[0]?.id || '');
  };

  const toggleSetting = (key: keyof NotificationSettings) => {
    setNotificationSettings((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSavedNotice(false);

    if (name.trim().length < 2) {
      setErrorMsg('Please enter your full name.');
      return;
    }

    updateStudentProfile({
      name: name.trim(),
      departmentId,
      programmeId: programmeId || availableProgrammes[0]?.id || '',
      semester,
      academicYear,
      preferredLanguage,
      notificationSettings,
    });
    setSavedNotice(true);
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 tracking-tight">
            Profile & Preferences
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Personalize your department, programme, semester, academic year, summary language, and notifications.
          </p>
        </div>

        <button
          type="button"
          onClick={() => navigate('/student/feed')}
          className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
        >
          View Personalized Feed
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-5">
        {errorMsg && (
          <div className="p-3 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl">
            {errorMsg}
          </div>
        )}

        {savedNotice && (
          <div className="p-3 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>
              Preferences saved. Your Circular Feed and AI translations now reflect these settings.
            </span>
          </div>
        )}

        {/* Academic Identity */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
            <User className="w-4 h-4 text-slate-500" />
            <span>Academic Profile</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                University Email
              </label>
              <input
                type="email"
                value={currentUser?.email || ''}
                disabled
                className="w-full px-3 py-2 text-xs bg-slate-50 text-slate-500 border border-slate-200 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Department</label>
              <select
                value={departmentId}
                onChange={(e) => handleDepartmentChange(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              >
                {availableDepartments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.departmentName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Programme</label>
              <select
                value={programmeId}
                onChange={(e) => setProgrammeId(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              >
                {availableProgrammes.length === 0 ? (
                  <option value="">All Programmes</option>
                ) : (
                  availableProgrammes.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.programmeName}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Current Semester
              </label>
              <div className="relative">
                <GraduationCap className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <select
                  value={semester}
                  onChange={(e) => setSemester(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg"
                >
                  {SEMESTERS.map((sem) => (
                    <option key={sem} value={sem}>
                      {sem}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Academic Year
              </label>
              <select
                value={academicYear}
                onChange={(e) => setAcademicYear(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              >
                {ACADEMIC_YEARS.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Preferred Summary Language
              </label>
              <div className="relative">
                <Globe2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <select
                  value={preferredLanguage}
                  onChange={(e) => setPreferredLanguage(e.target.value as PreferredLanguage)}
                  className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg"
                >
                  {LANGUAGES.map((lang) => (
                    <option key={lang} value={lang}>
                      {lang}
                    </option>
                  ))}
                </select>
              </div>
              <p className="text-[11px] text-slate-400 mt-1">
                Used automatically when opening Circular Details or asking the AI Assistant.
              </p>
            </div>
          </div>
        </section>

        {/* Notification Preferences */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
            <Bell className="w-4 h-4 text-slate-500" />
            <span>Notification Preferences</span>
          </div>

          <div className="divide-y divide-slate-100">
            {[
              {
                key: 'newCirculars' as const,
                label: 'New Circular Publications',
                desc: 'Alert me when a circular matching my department and semester is published.',
              },
              {
                key: 'revisedCirculars' as const,
                label: 'Circular Revisions & Updates',
                desc: 'Notify me when an existing circular gets a new version with modified instructions.',
              },
              {
                key: 'deadlineReminders' as const,
                label: 'Upcoming Deadline Reminders',
                desc: 'Show reminders for approved examination, registration, and fee dates.',
              },
              {
                key: 'feedbackReplies' as const,
                label: 'Admin Clarification Responses',
                desc: 'Notify me when an administrator replies to my circular question.',
              },
              {
                key: 'emailDigest' as const,
                label: 'Daily Email Summary Digest',
                desc: 'Receive a daily digest of official circular updates when email delivery is enabled.',
              },
            ].map((item) => (
              <label
                key={item.key}
                className="py-3 flex items-start justify-between gap-4 cursor-pointer"
              >
                <div>
                  <div className="text-xs font-medium text-slate-900">{item.label}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">{item.desc}</div>
                </div>
                <input
                  type="checkbox"
                  checked={notificationSettings[item.key]}
                  onChange={() => toggleSetting(item.key)}
                  className="mt-0.5 w-4 h-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
                />
              </label>
            ))}
          </div>
        </section>

        <div className="flex justify-end">
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Save Preferences</span>
          </button>
        </div>
      </form>
    </div>
  );
};
