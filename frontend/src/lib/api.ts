import type { Project, Todo, TimeEntry, PomodoroSettings, WorkBooking, Worktime } from '@/types';
import { addDays, dayKey } from './workingtime';

const BASE_URL = import.meta.env.VITE_API_URL || '/api';

function getAuthHeaders(): HeadersInit {
  const token = localStorage.getItem('token');
  return {
    'Content-Type': 'application/json',
    ...(token && { 'Authorization': `Bearer ${token}` }),
  };
}

async function fetchApi<T>(endpoint: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`${BASE_URL}${endpoint}`, {
    headers: getAuthHeaders(),
    ...options
  });
  
  if (!response.ok) {
    // 401 = Nicht authentifiziert → zum Login
    if (response.status === 401) {
      localStorage.removeItem('token');
      window.location.href = '/login';
    }
    const detail = await response.json().then((body) => body.detail, () => null);
    throw new Error(typeof detail === 'string' ? detail : `API Error: ${response.statusText}`);
  }
  
  if (response.status === 204) return undefined as T;
  return response.json();
}

export const api = {
  projects: {
    getAll: () => fetchApi<Project[]>('/projects'),
    move: (id: number, direction: 'up' | 'down') =>
      fetchApi<Project[]>(`/projects/${id}/move`, {
        method: 'POST',
        body: JSON.stringify({ direction }),
      }),
    create: (data: { name: string; color: string }) => 
      fetchApi<Project>('/projects', { 
        method: 'POST', 
        body: JSON.stringify(data) 
      }),
    delete: (id: number) => 
      fetchApi<void>(`/projects/${id}`, { method: 'DELETE' }),
  },
  todos: {
    getAll: () => fetchApi<Todo[]>('/todos'),
    create: (data: { title: string; project_id: number; status: string }) =>
      fetchApi<Todo>('/todos', { 
        method: 'POST', 
        body: JSON.stringify(data) 
      }),
    update: (id: number, data: Partial<Omit<Todo, 'id' | 'created_at'>>) =>
      fetchApi<Todo>(`/todos/${id}`, { 
        method: 'PATCH', 
        body: JSON.stringify(data) 
      }),
    delete: (id: number) =>
      fetchApi<void>(`/todos/${id}`, { method: 'DELETE' }),
  },
  timeEntries: {
    getAll: () => fetchApi<TimeEntry[]>('/timeentries'),
    create: (data: { todo_id: number; duration: number }) =>
      fetchApi<TimeEntry>('/timeentries', { 
        method: 'POST', 
        body: JSON.stringify(data) 
      }),
  },
  worktime: {
    get: (weekStart: Date) => {
      const query = new URLSearchParams({
        start: weekStart.toISOString(),
        end: addDays(weekStart, 7).toISOString(),
        first_day: dayKey(weekStart),
        last_day: dayKey(addDays(weekStart, 6)),
      });
      return fetchApi<Worktime>(`/worktime?${query}`);
    },
    start: () =>
      fetchApi<WorkBooking>('/worktime/start', {
        method: 'POST',
        body: JSON.stringify({ day: dayKey(new Date()) }),
      }),
    stop: () => fetchApi<void>('/worktime/stop', { method: 'POST' }),
    saveBooking: (id: number | null, start: Date, end: Date | null) =>
      fetchApi<WorkBooking>(id === null ? '/worktime/bookings' : `/worktime/bookings/${id}`, {
        method: id === null ? 'POST' : 'PUT',
        body: JSON.stringify({ day: dayKey(start), start, end }),
      }),
    deleteBooking: (id: number) =>
      fetchApi<void>(`/worktime/bookings/${id}`, { method: 'DELETE' }),
    setAbsent: (day: Date, absent: boolean) =>
      fetchApi<void>(`/worktime/absences/${dayKey(day)}`, {
        method: absent ? 'PUT' : 'DELETE',
        ...(absent && { body: JSON.stringify({ day_start: day, day_end: addDays(day, 1) }) }),
      }),
    setWeeklyHours: (weekly_hours: number) =>
      fetchApi<void>('/worktime/settings', {
        method: 'PUT',
        body: JSON.stringify({ weekly_hours }),
      }),
  },
  pomodoroSettings: {
    get: () => fetchApi<PomodoroSettings>('/settings'),
    update: (data: PomodoroSettings) =>
      fetchApi<PomodoroSettings>('/settings', { 
        method: 'PUT', 
        body: JSON.stringify(data) 
      }),
  },
};
