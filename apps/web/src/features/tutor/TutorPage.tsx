import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Bot, Copy, MessageSquarePlus, Send, Sparkles, Square, Trash2, User } from 'lucide-react';
import { TUTOR_ACTIONS, type AiMessage, type TutorAction } from '@clp/shared';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Textarea } from '@/components/ui/input';
import { Badge, Skeleton } from '@/components/ui/misc';
import { EmptyState, PageHeader } from '@/components/common/states';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { Markdown } from '@/components/common/Markdown';
import { cn } from '@/lib/utils';
import { streamTutorMessage, useAiStatus, useConversation, useConversations, useCreateConversation, useDeleteConversation } from '@/features/assist/api';
import { aiErrorMessage } from '@/features/assist/errors';

export function AiLabel({ className }: { className?: string }) {
  const { t } = useTranslation();
  return (
    <Badge variant="warning" className={className}>
      <Sparkles className="size-3" />
      {t('ai.label')}
    </Badge>
  );
}

export function AiNotConfigured() {
  const { t } = useTranslation();
  return <EmptyState icon={Bot} title={t('ai.notConfigured')} body={t('ai.notConfiguredBody')} />;
}

function MessageBubble({ m, streaming }: { m: Pick<AiMessage, 'role' | 'content'>; streaming?: boolean }) {
  const { t } = useTranslation();
  const mine = m.role === 'user';
  return (
    <div className={cn('flex gap-3', mine && 'flex-row-reverse')}>
      <div className={cn('mt-1 flex size-8 shrink-0 items-center justify-center rounded-full', mine ? 'bg-primary text-primary-foreground' : 'bg-accent text-accent-foreground')}>
        {mine ? <User className="size-4" /> : <Bot className="size-4" />}
      </div>
      <div className={cn('group max-w-[85%] space-y-1', mine && 'items-end text-right')}>
        <div className={cn('rounded-2xl px-4 py-2.5 text-left text-sm', mine ? 'rounded-tr-sm bg-primary text-primary-foreground' : 'rounded-tl-sm border bg-card')}>
          {mine ? <p className="whitespace-pre-wrap">{m.content}</p> : m.content ? <Markdown text={m.content} /> : <p className="text-muted-foreground">{t('tutor.thinking')}</p>}
          {streaming && m.content && <span className="ml-0.5 inline-block h-4 w-1.5 animate-pulse bg-foreground/60 align-middle" />}
        </div>
        {!mine && !streaming && m.content && (
          <div className="flex items-center gap-2 opacity-70 group-hover:opacity-100">
            <AiLabel />
            <Button
              variant="ghost"
              size="sm"
              className="h-6 px-2"
              onClick={() => {
                void navigator.clipboard?.writeText(m.content);
                toast.success(t('tutor.copied'));
              }}
            >
              <Copy className="size-3" />
              {t('tutor.copy')}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

export function tutorPrompt(t: TFunction, action: TutorAction, text: string) {
  return t(`tutor.templates.${action}`, { text: text.trim() || t('tutor.templateBlank') });
}

export function TutorPage() {
  const { t } = useTranslation();
  const { id } = useParams();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const qc = useQueryClient();
  const status = useAiStatus();
  const list = useConversations();
  const conv = useConversation(id);
  const create = useCreateConversation();
  const remove = useDeleteConversation();
  const [input, setInput] = useState('');
  const [pending, setPending] = useState<{ user: string; reply: string } | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // ?q= prefills the box (from the vocabulary page, text import, …)
  useEffect(() => {
    const q = params.get('q');
    if (q) {
      setInput(q);
      params.delete('q');
      setParams(params, { replace: true });
      inputRef.current?.focus();
    }
  }, [params, setParams]);

  const messages = conv.data?.messages ?? [];
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [messages.length, pending?.reply]);

  async function send(text = input) {
    const content = text.trim();
    if (!content || pending) return;
    let convId = id;
    try {
      if (!convId) {
        convId = (await create.mutateAsync()).id;
        navigate(`/tutor/${convId}`, { replace: true });
      }
    } catch (err) {
      toast.error(aiErrorMessage(t, err));
      return;
    }
    setInput('');
    setPending({ user: content, reply: '' });
    const abort = new AbortController();
    abortRef.current = abort;
    try {
      await streamTutorMessage(
        convId,
        content,
        {
          onDelta: (d) => setPending((p) => (p ? { ...p, reply: p.reply + d } : p)),
          onDone: () => undefined,
          onError: (e) => toast.error(aiErrorMessage(t, e)),
        },
        abort.signal,
      );
    } catch (err) {
      if (!abort.signal.aborted) {
        toast.error(aiErrorMessage(t, err));
        setInput(content);
      }
    } finally {
      abortRef.current = null;
      await qc.invalidateQueries({ queryKey: ['ai'] });
      setPending(null);
    }
  }

  if (status.isLoading) return <Skeleton className="h-96" />;
  if (status.data && !status.data.enabled) {
    return (
      <div>
        <PageHeader title={t('tutor.title')} description={t('tutor.subtitle')} />
        <AiNotConfigured />
      </div>
    );
  }

  const shown: Pick<AiMessage, 'role' | 'content'>[] = [...messages];
  if (pending) shown.push({ role: 'user', content: pending.user });

  return (
    <div>
      <PageHeader
        title={t('tutor.title')}
        description={t('tutor.subtitle')}
        actions={
          <Button variant="outline" onClick={() => navigate('/tutor')}>
            <MessageSquarePlus />
            {t('tutor.newChat')}
          </Button>
        }
      />
      <div className="grid gap-4 md:grid-cols-[240px_1fr]">
        <Card className="hidden h-fit p-2 md:block">
          <p className="px-2 py-1.5 text-xs font-medium text-muted-foreground">{t('tutor.conversations')}</p>
          {list.isLoading ? (
            <Skeleton className="h-24" />
          ) : list.data?.length ? (
            <ul className="space-y-0.5">
              {list.data.map((c) => (
                <li key={c.id} className="group flex items-center">
                  <Link to={`/tutor/${c.id}`} className={cn('min-w-0 flex-1 truncate rounded-md px-2 py-1.5 text-sm hover:bg-muted', c.id === id && 'bg-accent text-accent-foreground')}>
                    {c.title}
                  </Link>
                  <Button variant="ghost" size="icon-sm" className="opacity-0 group-hover:opacity-100 focus:opacity-100" aria-label={t('tutor.deleteChat')} onClick={() => setConfirmId(c.id)}>
                    <Trash2 />
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-2 py-2 text-sm text-muted-foreground">{t('tutor.noConversations')}</p>
          )}
        </Card>

        <Card className="flex min-h-[60vh] flex-col">
          <div className="flex items-center justify-between gap-2 border-b px-4 py-2 text-xs text-muted-foreground">
            <span className="flex items-center gap-2">
              <AiLabel />
              <span className="hidden sm:inline">{t('ai.disclaimer')}</span>
            </span>
            {status.data && status.data.dailyLimit > 0 && <span className="tabular-nums">{t('ai.usage', { used: status.data.usedToday, limit: status.data.dailyLimit })}</span>}
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto p-4" aria-live="polite">
            {id && conv.isLoading ? (
              <Skeleton className="h-40" />
            ) : shown.length === 0 && !pending ? (
              <div className="flex flex-col items-center gap-2 py-10 text-center">
                <div className="flex size-12 items-center justify-center rounded-full bg-accent text-accent-foreground">
                  <Bot className="size-6" />
                </div>
                <p className="font-medium">{t('tutor.welcome')}</p>
                <p className="text-sm text-muted-foreground">{t('tutor.welcomeBody')}</p>
              </div>
            ) : (
              shown.map((m, i) => <MessageBubble key={i} m={m} />)
            )}
            {pending && <MessageBubble m={{ role: 'assistant', content: pending.reply }} streaming />}
            <div ref={endRef} />
          </div>

          <div className="space-y-2 border-t p-3">
            <div className="flex flex-wrap gap-1.5">
              {TUTOR_ACTIONS.map((a) => (
                <Button
                  key={a}
                  variant="secondary"
                  size="sm"
                  className="h-7 rounded-full"
                  onClick={() => {
                    setInput(tutorPrompt(t, a, input));
                    inputRef.current?.focus();
                  }}
                >
                  {t(`tutor.actions.${a}`)}
                </Button>
              ))}
            </div>
            <form
              className="flex items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void send();
              }}
            >
              <Textarea
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    void send();
                  }
                }}
                rows={2}
                maxLength={4000}
                placeholder={t('tutor.placeholder')}
                aria-label={t('tutor.placeholder')}
                className="min-h-[44px] flex-1 resize-none"
              />
              {pending ? (
                <Button type="button" variant="outline" onClick={() => abortRef.current?.abort()}>
                  <Square />
                  {t('tutor.stop')}
                </Button>
              ) : (
                <Button type="submit" disabled={!input.trim()}>
                  <Send />
                  {t('tutor.send')}
                </Button>
              )}
            </form>
          </div>
        </Card>
      </div>
      <ConfirmDialog
        open={!!confirmId}
        onOpenChange={(o) => !o && setConfirmId(null)}
        title={t('tutor.deleteChat')}
        description={t('tutor.deleteConfirm')}
        pending={remove.isPending}
        onConfirm={() => {
          const target = confirmId!;
          remove.mutate(target, {
            onSuccess: () => {
              setConfirmId(null);
              if (target === id) navigate('/tutor');
            },
          });
        }}
      />
    </div>
  );
}
