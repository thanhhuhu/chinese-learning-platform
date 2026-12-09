import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AiConversation,
  AiExplainInput,
  AiExplanation,
  AiMessage,
  AiStatus,
  AnalyticsOverview,
  CalendarMonth,
  GamificationSummary,
  GoalProgress,
  LearningGoalInput,
  PlannerTask,
  PlannerTaskInput,
  TextAnalysis,
} from '@clp/shared';
import { api, ApiRequestError, authHeader, buildUrl } from '@/lib/api';

// ---------------------------------------------------------------- AI

export function useAiStatus() {
  return useQuery({ queryKey: ['ai', 'status'], queryFn: () => api<AiStatus>('/ai/status'), staleTime: 60_000 });
}

export function useConversations() {
  return useQuery({
    queryKey: ['ai', 'conversations'],
    queryFn: () => api<{ items: AiConversation[] }>('/ai/conversations'),
    select: (d) => d.items,
  });
}

export function useConversation(id: string | undefined) {
  return useQuery({
    queryKey: ['ai', 'conversations', id],
    queryFn: () => api<AiConversation & { messages: AiMessage[] }>(`/ai/conversations/${id}`),
    enabled: !!id,
  });
}

export function useCreateConversation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api<AiConversation>('/ai/conversations', { method: 'POST', json: {} }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['ai', 'conversations'] }),
  });
}

export function useDeleteConversation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/ai/conversations/${id}`, { method: 'DELETE' }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['ai', 'conversations'] }),
  });
}

export interface StreamHandlers {
  onUser?: (m: AiMessage) => void;
  onDelta: (text: string) => void;
  onDone: (m: AiMessage) => void;
  onError: (e: { code: string; message: string }) => void;
}

/** Sends a tutor message and reads the server-sent events of the reply. */
export async function streamTutorMessage(conversationId: string, content: string, h: StreamHandlers, signal?: AbortSignal) {
  const res = await fetch(buildUrl(`/ai/conversations/${conversationId}/messages`), {
    method: 'POST',
    headers: { ...(await authHeader()), 'Content-Type': 'application/json', Accept: 'text/event-stream' },
    body: JSON.stringify({ content }),
    signal,
  });
  if (!res.ok || !res.body) {
    let body: { error?: { code: string; message: string } } | undefined;
    try {
      body = await res.json();
    } catch {
      /* not JSON */
    }
    throw new ApiRequestError(res.status, body?.error?.code ?? 'http_error', body?.error?.message ?? res.statusText);
  }
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += value;
    let i: number;
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const block = buf.slice(0, i);
      buf = buf.slice(i + 2);
      const event = /^event: (.*)$/m.exec(block)?.[1];
      const data = /^data: (.*)$/m.exec(block)?.[1];
      if (!event || data === undefined) continue;
      const payload = JSON.parse(data);
      if (event === 'user') h.onUser?.(payload);
      else if (event === 'delta') h.onDelta(payload.text);
      else if (event === 'done') h.onDone(payload);
      else if (event === 'error') h.onError(payload);
    }
  }
}

export function useExplainWord() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: AiExplainInput) => api<AiExplanation & { model: string }>('/ai/explain', { method: 'POST', json: input }),
    onSettled: () => void qc.invalidateQueries({ queryKey: ['ai', 'status'] }),
  });
}

export function useAiOcr() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (image: string) => api<{ text: string; model: string }>('/ai/ocr', { method: 'POST', json: { image } }),
    onSettled: () => void qc.invalidateQueries({ queryKey: ['ai', 'status'] }),
  });
}

// ---------------------------------------------------------------- text import

export function useAnalyzeText() {
  return useMutation({ mutationFn: (text: string) => api<TextAnalysis>('/text/analyze', { method: 'POST', json: { text } }) });
}

// ---------------------------------------------------------------- gamification

export function useGamification(enabled = true) {
  return useQuery({
    queryKey: ['gamification'],
    queryFn: () => api<GamificationSummary>('/gamification/summary'),
    enabled,
    staleTime: 60_000,
  });
}

// ---------------------------------------------------------------- planner

export function useGoals() {
  return useQuery({ queryKey: ['planner', 'goals'], queryFn: () => api<{ items: GoalProgress[] }>('/planner/goals'), select: (d) => d.items });
}

export function useSaveGoal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (g: LearningGoalInput) => api('/planner/goals', { method: 'PUT', json: g }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['planner', 'goals'] }),
  });
}

export function useDeleteGoal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/planner/goals/${id}`, { method: 'DELETE' }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['planner', 'goals'] }),
  });
}

export function useCalendar(month: string) {
  return useQuery({ queryKey: ['planner', 'calendar', month], queryFn: () => api<CalendarMonth>('/planner/calendar', { query: { month } }) });
}

export function useTasks(from: string, to: string) {
  return useQuery({
    queryKey: ['planner', 'tasks', from, to],
    queryFn: () => api<{ items: PlannerTask[] }>('/planner/tasks', { query: { from, to } }),
    select: (d) => d.items,
  });
}

export function useSaveTask() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: Partial<PlannerTaskInput> & { id?: string; done?: boolean }) =>
      id ? api<PlannerTask>(`/planner/tasks/${id}`, { method: 'PATCH', json: body }) : api<PlannerTask>('/planner/tasks', { method: 'POST', json: body }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['planner'] }),
  });
}

export function useDeleteTask() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/planner/tasks/${id}`, { method: 'DELETE' }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['planner'] }),
  });
}

// ---------------------------------------------------------------- analytics

export function useAnalytics(days: number) {
  return useQuery({ queryKey: ['analytics', days], queryFn: () => api<AnalyticsOverview>('/analytics/overview', { query: { days } }) });
}
