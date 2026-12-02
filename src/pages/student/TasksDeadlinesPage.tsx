import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  CheckCircle2,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Circle,
  Clock,
  Download,
  Edit3,
  ExternalLink,
  MapPin,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { EmptyState } from '../../components/common/EmptyState';
import { ConfirmDialog, Modal } from '../../components/common/Modal';
import { StatusBadge } from '../../components/common/StatusBadge';
import { useApp } from '../../context/AppContext';
import { buildCalendarEvents } from '../../services/circularService';
import { CalendarEvent, StudentTask, TaskPriority } from '../../types';
import {
  daysUntil,
  formatDate,
  getMonthCalendarDays,
  getWeekDays,
  toYMD,
} from '../../utils/dateUtils';
import { downloadIcsFile } from '../../utils/icsExport';

function getCategoryStyle(category: string): string {
  switch (category) {
    case 'Examination Registration':
    case 'Internal Assessment':
    case 'Exam':
      return 'bg-rose-50 text-rose-800 border-rose-200';
    case 'Assignment Submission':
    case 'Project Review':
    case 'Submission':
      return 'bg-blue-50 text-blue-800 border-blue-200';
    case 'Fee Payment':
    case 'Fee Deadline':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'Academic Event':
    case 'Holiday':
    case 'Event':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    default:
      return 'bg-slate-100 text-slate-800 border-slate-200';
  }
}

export const TasksDeadlinesPage: React.FC = () => {
  const {
    state,
    currentUser,
    route,
    navigate,
    addToast,
    createTask,
    updateTask,
    toggleTaskCompletion,
    deleteTask,
  } = useApp();

  const todayYmd = useMemo(() => toYMD(new Date()), []);

  const [viewSection, setViewSection] = useState<'tasks' | 'calendar'>(
    route.query.view === 'calendar' ? 'calendar' : 'tasks'
  );
  const [calendarView, setCalendarView] = useState<'month' | 'week' | 'agenda'>('month');
  const [cursorDate, setCursorDate] = useState<Date>(() => new Date());
  const [selectedEvent, setSelectedEvent] = useState<CalendarEvent | null>(null);
  const [calendarSourceFilter, setCalendarSourceFilter] = useState<'all' | 'circular' | 'task'>('all');

  // Task List filters
  const [search, setSearch] = useState('');
  const [filterTab, setFilterTab] = useState<'ALL' | 'PENDING' | 'OVERDUE' | 'COMPLETED'>('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<StudentTask | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  // Form state
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [dueDate, setDueDate] = useState(() => toYMD(new Date()));
  const [dueTime, setDueTime] = useState('17:00');
  const [category, setCategory] = useState<StudentTask['category']>('Submission');
  const [priority, setPriority] = useState<TaskPriority>('Medium');
  const [linkedCircularId, setLinkedCircularId] = useState('');
  const [formErr, setFormErr] = useState('');

  useEffect(() => {
    if (route.query.view === 'calendar') {
      setViewSection('calendar');
    } else if (route.query.view === 'tasks') {
      setViewSection('tasks');
    }
  }, [route.query.view]);

  const myTasks = useMemo(
    () =>
      state.tasks.filter((t) => !currentUser || t.studentId === currentUser.id),
    [currentUser, state.tasks]
  );

  const allEvents = useMemo(
    () => buildCalendarEvents(state.circulars, myTasks),
    [myTasks, state.circulars]
  );

  const visibleCalendarEvents = useMemo(() => {
    if (calendarSourceFilter === 'all') return allEvents;
    return allEvents.filter((ev) => ev.sourceType === calendarSourceFilter);
  }, [allEvents, calendarSourceFilter]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    visibleCalendarEvents.forEach((ev) => {
      const list = map.get(ev.date) || [];
      list.push(ev);
      map.set(ev.date, list);
    });
    return map;
  }, [visibleCalendarEvents]);

  const monthDays = useMemo(
    () => getMonthCalendarDays(cursorDate.getFullYear(), cursorDate.getMonth()),
    [cursorDate]
  );
  const weekDays = useMemo(() => getWeekDays(cursorDate), [cursorDate]);

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return myTasks
      .filter((t) => {
        const isOverdue = !t.completed && daysUntil(t.dueDate) < 0;
        if (filterTab === 'PENDING' && t.completed) return false;
        if (filterTab === 'COMPLETED' && !t.completed) return false;
        if (filterTab === 'OVERDUE' && !isOverdue) return false;
        return (
          !q ||
          t.title.toLowerCase().includes(q) ||
          t.description.toLowerCase().includes(q) ||
          (t.linkedCircularRef || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (a.completed !== b.completed) return a.completed ? 1 : -1;
        return a.dueDate.localeCompare(b.dueDate);
      });
  }, [filterTab, myTasks, search]);

  const openCreateModal = (presetDate?: string) => {
    setEditingTask(null);
    setTitle('');
    setDescription('');
    setDueDate(presetDate || todayYmd);
    setDueTime('17:00');
    setCategory('Submission');
    setPriority('Medium');
    setLinkedCircularId('');
    setFormErr('');
    setModalOpen(true);
  };

  const openEditModal = (task: StudentTask) => {
    setEditingTask(task);
    setTitle(task.title);
    setDescription(task.description);
    setDueDate(task.dueDate);
    setDueTime(task.dueTime || '17:00');
    setCategory(task.category);
    setPriority(task.priority);
    setLinkedCircularId(task.linkedCircularId || '');
    setFormErr('');
    setModalOpen(true);
  };

  const handleSaveTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 3) {
      setFormErr('Task title must be at least 3 characters.');
      return;
    }
    if (!dueDate) {
      setFormErr('Please select a due date.');
      return;
    }

    const linkedCir = state.circulars.find((c) => c.id === linkedCircularId);

    if (editingTask) {
      updateTask({
        ...editingTask,
        title: title.trim(),
        description: description.trim(),
        dueDate,
        dueTime: dueTime || undefined,
        category,
        priority,
        linkedCircularId: linkedCir?.id,
        linkedCircularRef: linkedCir?.referenceNumber,
      });
    } else {
      createTask({
        title: title.trim(),
        description: description.trim(),
        dueDate,
        dueTime: dueTime || undefined,
        category,
        priority,
        completed: false,
        linkedCircularId: linkedCir?.id,
        linkedCircularRef: linkedCir?.referenceNumber,
      });
    }
    setModalOpen(false);
  };

  const handleExportIcs = (scope: 'official' | 'all') => {
    const eventsToExport =
      scope === 'official'
        ? allEvents.filter((ev) => ev.sourceType === 'circular')
        : visibleCalendarEvents;
    if (eventsToExport.length === 0) {
      addToast({
        type: 'info',
        title: 'No events to export',
        message: 'Add tasks or publish circulars with approved calendar dates first.',
      });
      return;
    }
    downloadIcsFile(
      eventsToExport,
      scope === 'official'
        ? 'circulardiff-official-deadlines.ics'
        : 'circulardiff-academic-calendar.ics'
    );
    addToast({
      type: 'success',
      title: `Exported ${eventsToExport.length} calendar event(s)`,
      message: 'Import the .ics file into Google Calendar, Apple Calendar, or Outlook.',
    });
  };

  const monthLabel = cursorDate.toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  const officialCount = allEvents.filter((e) => e.sourceType === 'circular').length;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 tracking-tight">
            Tasks & Academic Calendar
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Manage personal coursework tasks alongside {officialCount} administrator-verified deadline(s) from published circulars.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setViewSection('tasks')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                viewSection === 'tasks'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <CheckSquare className="w-3.5 h-3.5" />
              <span>Task List</span>
            </button>
            <button
              type="button"
              onClick={() => setViewSection('calendar')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                viewSection === 'calendar'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <CalendarDays className="w-3.5 h-3.5" />
              <span>Calendar</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => handleExportIcs(viewSection === 'calendar' ? 'all' : 'official')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
            title="Download RFC 5545 .ics calendar file for Google/Apple/Outlook"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export .ics</span>
          </button>

          <button
            type="button"
            onClick={() => openCreateModal()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Task</span>
          </button>
        </div>
      </div>

      {/* SECTION 1: TASK LIST */}
      {viewSection === 'tasks' && (
        <>
          <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search tasks or circular refs..."
                className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['ALL', 'PENDING', 'OVERDUE', 'COMPLETED'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setFilterTab(tab)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                    filterTab === tab
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab === 'ALL'
                    ? 'All'
                    : tab === 'PENDING'
                    ? 'Pending'
                    : tab === 'OVERDUE'
                    ? 'Overdue'
                    : 'Completed'}
                </button>
              ))}
            </div>
          </div>

          {filteredTasks.length === 0 ? (
            <EmptyState
              icon={<CheckSquare className="w-5 h-5" />}
              title="No tasks in this view"
              description="Create a new academic deadline or add action items directly from published circulars."
              actionLabel="Create Task"
              onAction={() => openCreateModal()}
            />
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
              {filteredTasks.map((task) => {
                const days = daysUntil(task.dueDate);
                const isOverdue = !task.completed && days < 0;

                return (
                  <div
                    key={task.id}
                    className="px-5 py-4 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-50/70"
                  >
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => toggleTaskCompletion(task.id)}
                        className="mt-0.5 text-slate-400 hover:text-blue-600 shrink-0"
                        aria-label={`Toggle ${task.title}`}
                      >
                        {task.completed ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                        ) : (
                          <Circle className="w-4 h-4" />
                        )}
                      </button>

                      <div className="min-w-0">
                        <div
                          className={`text-sm font-medium ${
                            task.completed ? 'line-through text-slate-400' : 'text-slate-900'
                          }`}
                        >
                          {task.title}
                        </div>
                        {task.description && (
                          <p className="text-xs text-slate-500 mt-0.5">{task.description}</p>
                        )}
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 mt-1.5">
                          <span>{task.category}</span>
                          <span>·</span>
                          <span className="tabular-nums">
                            Due {formatDate(task.dueDate)}
                            {task.dueTime ? ` at ${task.dueTime}` : ''}
                          </span>
                          {isOverdue && (
                            <>
                              <span>·</span>
                              <span className="font-semibold text-rose-600">Overdue</span>
                            </>
                          )}
                          {task.linkedCircularId && task.linkedCircularRef && (
                            <>
                              <span>·</span>
                              <button
                                type="button"
                                onClick={() => navigate(`/student/circulars/${task.linkedCircularId}`)}
                                className="inline-flex items-center gap-1 font-mono text-blue-700 hover:underline"
                              >
                                <span>{task.linkedCircularRef}</span>
                                <ExternalLink className="w-2.5 h-2.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <StatusBadge status={task.priority} />
                      <button
                        type="button"
                        onClick={() => openEditModal(task)}
                        className="p-1.5 text-slate-400 hover:text-slate-800 rounded-md hover:bg-slate-100"
                        aria-label={`Edit ${task.title}`}
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteId(task.id)}
                        className="p-1.5 text-slate-400 hover:text-rose-600 rounded-md hover:bg-rose-50"
                        aria-label={`Delete ${task.title}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* SECTION 2: GOOGLE CALENDAR-INSPIRED DEADLINE VIEW */}
      {viewSection === 'calendar' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="text-sm font-semibold text-slate-900">{monthLabel}</span>
              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    const d = new Date(cursorDate);
                    if (calendarView === 'week') d.setDate(d.getDate() - 7);
                    else d.setMonth(d.getMonth() - 1);
                    setCursorDate(d);
                  }}
                  className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
                  aria-label="Previous"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setCursorDate(new Date())}
                  className="px-2.5 py-1 text-xs font-medium rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const d = new Date(cursorDate);
                    if (calendarView === 'week') d.setDate(d.getDate() + 7);
                    else d.setMonth(d.getMonth() + 1);
                    setCursorDate(d);
                  }}
                  className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
                  aria-label="Next"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={calendarSourceFilter}
                onChange={(e) =>
                  setCalendarSourceFilter(e.target.value as 'all' | 'circular' | 'task')
                }
                className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50 text-slate-700"
              >
                <option value="all">All Sources</option>
                <option value="circular">Official Circulars Only</option>
                <option value="task">My Tasks Only</option>
              </select>

              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                {(['month', 'week', 'agenda'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setCalendarView(mode)}
                    className={`px-3 py-1 text-xs font-medium rounded-md capitalize transition-colors ${
                      calendarView === mode
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {calendarView === 'month' && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50/80 text-[11px] font-medium text-slate-500">
                {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                  <div key={d} className="py-2.5 px-3 text-center">
                    {d}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7 divide-x divide-y divide-slate-100">
                {monthDays.map((day) => {
                  const ymd = toYMD(day);
                  const inMonth = day.getMonth() === cursorDate.getMonth();
                  const isToday = ymd === todayYmd;
                  const dayEvents = eventsByDate.get(ymd) || [];
                  return (
                    <div
                      key={ymd}
                      onClick={() => openCreateModal(ymd)}
                      className={`min-h-[104px] p-2 cursor-pointer hover:bg-slate-50/70 ${
                        inMonth ? 'bg-white' : 'bg-slate-50/50 text-slate-400'
                      }`}
                    >
                      <div className="mb-1">
                        <span
                          className={`w-6 h-6 inline-flex items-center justify-center rounded-full text-xs tabular-nums ${
                            isToday
                              ? 'bg-blue-600 text-white font-semibold'
                              : inMonth
                              ? 'text-slate-800 font-medium'
                              : 'text-slate-400'
                          }`}
                        >
                          {day.getDate()}
                        </span>
                      </div>
                      <div className="space-y-1">
                        {dayEvents.slice(0, 3).map((ev) => (
                          <button
                            key={ev.id}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedEvent(ev);
                            }}
                            className={`w-full text-left px-1.5 py-0.5 rounded border text-[11px] font-medium truncate ${getCategoryStyle(
                              ev.category
                            )} ${ev.completed ? 'line-through opacity-60' : ''}`}
                          >
                            {ev.title}
                          </button>
                        ))}
                        {dayEvents.length > 3 && (
                          <div className="text-[10px] text-slate-500 px-1">
                            +{dayEvents.length - 3} more
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {calendarView === 'week' && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 md:grid-cols-7 divide-y md:divide-y-0 md:divide-x divide-slate-200">
              {weekDays.map((day) => {
                const ymd = toYMD(day);
                const isToday = ymd === todayYmd;
                const dayEvents = eventsByDate.get(ymd) || [];
                return (
                  <div key={ymd} className="min-h-[240px] flex flex-col">
                    <div
                      className={`px-3 py-2 border-b border-slate-200 flex items-center justify-between text-xs ${
                        isToday ? 'bg-blue-50/70' : 'bg-slate-50/70'
                      }`}
                    >
                      <span className="text-slate-600">
                        {day.toLocaleDateString('en-US', { weekday: 'short' })}
                      </span>
                      <span
                        className={`w-6 h-6 inline-flex items-center justify-center rounded-full tabular-nums ${
                          isToday ? 'bg-blue-600 text-white font-semibold' : 'text-slate-900 font-medium'
                        }`}
                      >
                        {day.getDate()}
                      </span>
                    </div>
                    <div className="p-2 space-y-1.5 flex-1">
                      {dayEvents.map((ev) => (
                        <button
                          key={ev.id}
                          type="button"
                          onClick={() => setSelectedEvent(ev)}
                          className={`w-full text-left p-2 rounded-lg border text-xs ${getCategoryStyle(
                            ev.category
                          )}`}
                        >
                          <div className="font-semibold line-clamp-2">{ev.title}</div>
                          {ev.startTime && (
                            <div className="text-[10px] opacity-80 mt-0.5 tabular-nums">
                              {ev.startTime}
                            </div>
                          )}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => openCreateModal(ymd)}
                        className="w-full py-1.5 text-[11px] text-slate-400 hover:text-slate-700"
                      >
                        + Add task
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {calendarView === 'agenda' && (
            <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
              {visibleCalendarEvents.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  No scheduled events match this filter.
                </div>
              ) : (
                visibleCalendarEvents.map((ev) => (
                  <div
                    key={ev.id}
                    onClick={() => setSelectedEvent(ev)}
                    className="px-5 py-3.5 hover:bg-slate-50 cursor-pointer flex items-center justify-between gap-4 text-xs"
                  >
                    <div className="flex items-start gap-4 min-w-0">
                      <div className="w-28 shrink-0 font-mono text-slate-700 tabular-nums">
                        {formatDate(ev.date)}
                      </div>
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900">{ev.title}</div>
                        <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-1">
                          {ev.description}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 text-[11px] font-medium rounded border shrink-0 ${getCategoryStyle(
                        ev.category
                      )}`}
                    >
                      {ev.category}
                    </span>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}

      {/* Create / Edit Task Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingTask ? 'Edit Task' : 'New Academic Task'}
      >
        <form onSubmit={handleSaveTask} className="space-y-4">
          {formErr && (
            <div className="p-2.5 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg">
              {formErr}
            </div>
          )}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Task Title</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Submit Ethics Approval Form"
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Notes</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Due Date</label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full px-3 py-2 text-xs tabular-nums border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Due Time</label>
              <input
                type="time"
                value={dueTime}
                onChange={(e) => setDueTime(e.target.value)}
                className="w-full px-3 py-2 text-xs tabular-nums border border-slate-200 rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as StudentTask['category'])}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              >
                <option value="Submission">Submission</option>
                <option value="Exam">Exam</option>
                <option value="Fee Deadline">Fee Deadline</option>
                <option value="Event">Event</option>
                <option value="Personal">Personal</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Priority</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              >
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Linked Circular (Optional)
            </label>
            <select
              value={linkedCircularId}
              onChange={(e) => setLinkedCircularId(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
            >
              <option value="">None</option>
              {state.circulars
                .filter((c) => c.status === 'Published')
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.referenceNumber} — {c.title.slice(0, 42)}
                  </option>
                ))}
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg"
            >
              {editingTask ? 'Save Changes' : 'Create Task'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Event Details Modal */}
      <Modal
        open={Boolean(selectedEvent)}
        onClose={() => setSelectedEvent(null)}
        title={selectedEvent?.title || 'Deadline Details'}
        subtitle={
          selectedEvent
            ? `${selectedEvent.category} · ${
                selectedEvent.sourceType === 'circular' ? 'Official Circular' : 'My Task'
              }`
            : undefined
        }
      >
        {selectedEvent && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center gap-4 text-slate-700 tabular-nums">
              <span className="inline-flex items-center gap-1.5">
                <CalendarDays className="w-4 h-4 text-slate-400" />
                {formatDate(selectedEvent.date)}
              </span>
              {selectedEvent.startTime && (
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-slate-400" />
                  {selectedEvent.startTime}
                </span>
              )}
              {selectedEvent.location && (
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-slate-400" />
                  {selectedEvent.location}
                </span>
              )}
            </div>
            <p className="text-slate-600 leading-relaxed bg-slate-50 border border-slate-200 rounded-lg p-3.5">
              {selectedEvent.description}
            </p>
            <div className="flex flex-wrap justify-between items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  downloadIcsFile([selectedEvent], `${selectedEvent.id}.ics`);
                  addToast({ type: 'success', title: 'Event exported to .ics' });
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Add to Calendar (.ics)</span>
              </button>

              <div className="flex items-center gap-2">
                {selectedEvent.circularId && (
                  <button
                    type="button"
                    onClick={() => {
                      const cid = selectedEvent.circularId!;
                      setSelectedEvent(null);
                      navigate(`/student/circulars/${cid}`);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg"
                  >
                    <span>View Circular</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                )}

                {selectedEvent.taskId && (
                  <button
                    type="button"
                    onClick={() => {
                      toggleTaskCompletion(selectedEvent.taskId!);
                      setSelectedEvent(null);
                    }}
                    className="px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg"
                  >
                    {selectedEvent.completed ? 'Mark Incomplete' : 'Mark Complete'}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteId)}
        onClose={() => setDeleteId(null)}
        onConfirm={() => {
          if (deleteId) deleteTask(deleteId);
        }}
        title="Delete task"
        description="Remove this task from your academic deadline list?"
        confirmLabel="Delete Task"
        destructive
      />
    </div>
  );
};
