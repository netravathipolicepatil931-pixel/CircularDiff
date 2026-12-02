import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, CheckCircle2, GitCompare, GraduationCap, Shield } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { UserRole } from '../types';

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

const ACADEMIC_YEARS = ['2025-26', '2026-27', '2027-28'];

export const LoginPage: React.FC = () => {
  const { state, backendStatus, dbError, loginWithEmail, loginDemoRole, navigate } = useApp();

  const [role, setRole] = useState<UserRole>(UserRole.STUDENT);
  const [isSignUp, setIsSignUp] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [programmeId, setProgrammeId] = useState('');
  const [semester, setSemester] = useState('Semester 6');
  const [academicYear, setAcademicYear] = useState('2026-27');
  const [error, setError] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const selectableDepartments = useMemo(
    () =>
      state.departments.filter(
        (d) => d.departmentCode !== 'ALL' && d.departmentCode !== 'REG'
      ),
    [state.departments]
  );

  const matchingProgrammes = useMemo(
    () => state.programmes.filter((p) => p.departmentId === departmentId),
    [departmentId, state.programmes]
  );

  useEffect(() => {
    if (!departmentId && selectableDepartments.length > 0) {
      const firstDept = selectableDepartments[0];
      setDepartmentId(firstDept.id);
      const firstProg = state.programmes.find((p) => p.departmentId === firstDept.id);
      if (firstProg) setProgrammeId(firstProg.id);
    }
  }, [departmentId, selectableDepartments, state.programmes]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Please enter a valid university email address.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (isSignUp && name.trim().length < 2) {
      setError('Please enter your full name.');
      return;
    }

    setError('');
    setInfoMsg('');
    setSubmitting(true);
    try {
      const res = await loginWithEmail({
        email: email.trim(),
        password,
        role,
        name: name.trim(),
        departmentId: departmentId || undefined,
        programmeId: programmeId || undefined,
        semester,
        academicYear,
        isSignUp,
      });

      if (!res.ok) {
        setError(res.error || 'Unable to sign in. Please check your credentials and connection.');
      } else if (res.info) {
        setInfoMsg(res.info);
        setIsSignUp(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unexpected sign-in error.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col justify-center items-center px-4 py-10 bg-slate-50">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center space-y-2">
          <div className="inline-flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center">
              <GitCompare className="w-4 h-4" />
            </div>
            <span className="text-lg font-bold tracking-tight text-slate-900">CircularDiff</span>
          </div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
            {isSignUp ? 'Create your university account' : 'Sign in to your workspace'}
          </h1>
          <p className="text-xs text-slate-500">
            University circular management, AI extraction, version comparison, and deadline tracking.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          {/* Role selector only shown in unconfigured local preview mode; with Supabase Auth role is authoritative in profiles */}
          {!backendStatus.supabaseConfigured && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Preview Role
              </label>
              <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setRole(UserRole.STUDENT)}
                  className={`flex items-center justify-center gap-1.5 py-2 text-xs font-medium rounded-md transition-colors ${
                    role === UserRole.STUDENT
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <GraduationCap className="w-3.5 h-3.5" />
                  <span>Student</span>
                </button>
                <button
                  type="button"
                  onClick={() => setRole(UserRole.ADMIN)}
                  className={`flex items-center justify-center gap-1.5 py-2 text-xs font-medium rounded-md transition-colors ${
                    role === UserRole.ADMIN
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Shield className="w-3.5 h-3.5" />
                  <span>Admin</span>
                </button>
              </div>
            </div>
          )}

          {(error || dbError) && (
            <div className="p-3 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg">
              {error || dbError}
            </div>
          )}

          {infoMsg && (
            <div className="p-3 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>{infoMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="space-y-3.5">
            {isSignUp && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g., Aarav Mehta"
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                </div>

                {selectableDepartments.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Department
                      </label>
                      <select
                        value={departmentId}
                        onChange={(e) => {
                          setDepartmentId(e.target.value);
                          const first = state.programmes.find(
                            (p) => p.departmentId === e.target.value
                          );
                          setProgrammeId(first?.id || '');
                        }}
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                      >
                        {selectableDepartments.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.departmentName}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Programme
                      </label>
                      <select
                        value={programmeId}
                        onChange={(e) => setProgrammeId(e.target.value)}
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                      >
                        {matchingProgrammes.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.programmeName}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Semester</label>
                    <select
                      value={semester}
                      onChange={(e) => setSemester(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                    >
                      {SEMESTERS.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Academic Year
                    </label>
                    <select
                      value={academicYear}
                      onChange={(e) => setAcademicYear(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                    >
                      {ACADEMIC_YEARS.map((y) => (
                        <option key={y} value={y}>
                          {y}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                University Email
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@university.edu"
                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-medium text-slate-700">Password</label>
                <button
                  type="button"
                  onClick={() => navigate('/forgot-password')}
                  className="text-[11px] font-medium text-blue-700 hover:text-blue-800"
                >
                  Forgot password?
                </button>
              </div>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors disabled:opacity-60"
            >
              <span>
                {submitting
                  ? 'Authenticating...'
                  : isSignUp
                  ? 'Create Student Account'
                  : 'Sign In'}
              </span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>

            {isSignUp && backendStatus.supabaseConfigured && (
              <p className="text-[11px] text-slate-500 leading-relaxed">
                New accounts are provisioned as Student accounts. Admin privileges are granted in Supabase (`public.profiles`).
              </p>
            )}
          </form>

          <div className="text-center">
            <button
              type="button"
              onClick={() => {
                setIsSignUp((prev) => !prev);
                setError('');
                setInfoMsg('');
              }}
              className="text-xs text-blue-700 hover:text-blue-800 font-medium"
            >
              {isSignUp ? 'Already have an account? Sign in' : 'Need an account? Sign up'}
            </button>
          </div>

          {!backendStatus.supabaseConfigured && (
            <div className="pt-4 border-t border-slate-200 space-y-2.5">
              <div className="flex items-center justify-between text-[11px] text-slate-500">
                <span>Local Preview Access (Mock Data)</span>
                <span>Env Vars Unset</span>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => loginDemoRole(UserRole.STUDENT)}
                  className="px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors"
                >
                  Preview Student
                </button>
                <button
                  type="button"
                  onClick={() => loginDemoRole(UserRole.ADMIN)}
                  className="px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors"
                >
                  Preview Admin
                </button>
              </div>
            </div>
          )}
        </div>

        <p className="text-center text-[11px] text-slate-500 leading-relaxed">
          {backendStatus.supabaseConfigured
            ? 'Supabase Auth & PostgreSQL connected.'
            : 'Set VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY to connect Supabase Auth & PostgreSQL.'}
        </p>
      </div>
    </div>
  );
};
