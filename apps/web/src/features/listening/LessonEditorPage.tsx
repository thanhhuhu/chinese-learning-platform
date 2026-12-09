import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Plus, Trash2, Upload, Wand2 } from 'lucide-react';
import { toast } from 'sonner';
import type { ListeningLine } from '@clp/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { FieldError, Input, Label, NativeSelect, Textarea } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/misc';
import { PageHeader } from '@/components/common/states';
import { useAuth } from '@/features/auth/AuthProvider';
import { useListeningMaterial, useSaveListeningMaterial } from '@/features/skills-api';
import { ApiRequestError } from '@/lib/api';
import { supabase } from '@/lib/supabase';

const EMPTY: ListeningLine = { simplified: '', pinyin: '', vi: '' };
const AUDIO_TYPES = ['audio/mpeg', 'audio/mp4', 'audio/webm', 'audio/ogg', 'audio/wav'];

/** Splits pasted Chinese text into sentences at 。！？ and line breaks. */
export function splitSentences(text: string): string[] {
  return text
    .split(/\n+/)
    .flatMap((para) => para.match(/[^。！？!?]+[。！？!?”」]*/g) ?? [])
    .map((s) => s.trim())
    .filter(Boolean);
}

export function LessonEditorPage() {
  const { t } = useTranslation();
  const { id } = useParams();
  const navigate = useNavigate();
  const { session } = useAuth();
  const existing = useListeningMaterial(id);
  const save = useSaveListeningMaterial();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [hsk, setHsk] = useState('');
  const [lines, setLines] = useState<ListeningLine[]>([{ ...EMPTY }]);
  const [paste, setPaste] = useState('');
  const [audioPath, setAudioPath] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const m = existing.data;
    if (!m) return;
    setTitle(m.title);
    setDescription(m.description ?? '');
    setHsk(m.hskLevel ? String(m.hskLevel) : '');
    setLines(m.lines.length ? m.lines : [{ ...EMPTY }]);
    setAudioPath(m.audioPath);
  }, [existing.data]);

  if (id && existing.isLoading) return <Skeleton className="h-96" />;
  if (id && existing.data?.source === 'app') {
    return <p className="text-muted-foreground">{t('listening.cannotEditBuiltIn')}</p>;
  }

  const setLine = (i: number, patch: Partial<ListeningLine>) => setLines((ls) => ls.map((l, k) => (k === i ? { ...l, ...patch } : l)));

  const addFromPaste = () => {
    const sentences = splitSentences(paste);
    if (!sentences.length) return;
    setLines((ls) => [...ls.filter((l) => l.simplified.trim()), ...sentences.map((s) => ({ ...EMPTY, simplified: s }))]);
    setPaste('');
  };

  const upload = async (file: File) => {
    const userId = session?.user.id;
    if (!userId) return;
    if (!AUDIO_TYPES.includes(file.type)) return toast.error(t('listening.audioType'));
    if (file.size > 10 * 1024 * 1024) return toast.error(t('listening.audioSize'));
    setUploading(true);
    const ext = file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'mp3';
    const path = `${userId}/listening/${crypto.randomUUID()}.${ext}`;
    const { error: err } = await supabase.storage.from('user-media').upload(path, file, { contentType: file.type });
    setUploading(false);
    if (err) return toast.error(t('listening.audioFailed'));
    setAudioPath(path);
    toast.success(t('listening.audioUploaded'));
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const clean = lines.filter((l) => l.simplified.trim());
    if (!title.trim()) return setError(t('listening.titleRequired'));
    if (!clean.length) return setError(t('listening.linesRequired'));
    save.mutate(
      { id, title: title.trim(), description: description.trim() || null, hskLevel: hsk ? Number(hsk) : null, lines: clean, audioPath },
      {
        onSuccess: (m) => {
          toast.success(t('common.saved'));
          navigate(`/listening/${m.id}`);
        },
        onError: (err) => setError(err instanceof ApiRequestError ? err.message : t('common.errorBody')),
      },
    );
  };

  return (
    <form onSubmit={submit} className="mx-auto max-w-4xl space-y-6">
      <div>
        <Button asChild variant="ghost" size="sm" className="-ml-3">
          <Link to={id ? `/listening/${id}` : '/listening'}>
            <ArrowLeft /> {t('common.back')}
          </Link>
        </Button>
        <PageHeader title={id ? t('listening.editLesson') : t('listening.newLesson')} description={t('listening.editorBody')} />
      </div>

      <Card>
        <CardContent className="grid gap-4 p-5 sm:grid-cols-[2fr_1fr]">
          <div className="space-y-1.5">
            <Label htmlFor="l-title">{t('listening.lessonTitle')}</Label>
            <Input id="l-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="l-hsk">{t('listening.level')}</Label>
            <NativeSelect id="l-hsk" value={hsk} onChange={(e) => setHsk(e.target.value)}>
              <option value="">—</option>
              {Array.from({ length: 9 }, (_, i) => (
                <option key={i + 1} value={i + 1}>
                  HSK {i + 1}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="l-desc">
              {t('listening.description')} <span className="text-muted-foreground">({t('common.optional')})</span>
            </Label>
            <Textarea id="l-desc" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={1000} rows={2} />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="l-audio">
              {t('listening.audioFile')} <span className="text-muted-foreground">({t('common.optional')})</span>
            </Label>
            <div className="flex flex-wrap items-center gap-2">
              <Input id="l-audio" type="file" accept={AUDIO_TYPES.join(',')} onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])} disabled={uploading} className="max-w-sm" />
              {uploading && <span className="text-sm text-muted-foreground"><Upload className="inline size-4" /> {t('listening.uploading')}</span>}
              {audioPath && !uploading && (
                <Button type="button" variant="ghost" size="sm" onClick={() => setAudioPath(null)}>
                  <Trash2 /> {t('listening.removeAudio')}
                </Button>
              )}
            </div>
            <p className="text-xs text-muted-foreground">{t('listening.audioHint')}</p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('listening.pasteTitle')}</CardTitle>
          <CardDescription>{t('listening.pasteBody')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          <Textarea lang="zh" value={paste} onChange={(e) => setPaste(e.target.value)} rows={3} placeholder="今天天气很好。我们去公园吧！" />
          <Button type="button" variant="outline" size="sm" onClick={addFromPaste} disabled={!paste.trim()}>
            <Wand2 /> {t('listening.splitLines', { count: splitSentences(paste).length })}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('listening.linesTitle', { count: lines.filter((l) => l.simplified.trim()).length })}</CardTitle>
          <CardDescription>{t('listening.linesBody')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {lines.map((l, i) => (
            <div key={i} className="grid gap-2 rounded-lg border p-3 sm:grid-cols-[3rem_1fr_auto]">
              <Input value={l.speaker ?? ''} onChange={(e) => setLine(i, { speaker: e.target.value })} placeholder="A" aria-label={t('listening.speaker')} maxLength={20} />
              <div className="grid gap-2">
                <Input lang="zh" value={l.simplified} onChange={(e) => setLine(i, { simplified: e.target.value })} placeholder={t('listening.lineHanzi')} aria-label={t('listening.lineHanzi')} className="text-base" />
                <div className="grid gap-2 sm:grid-cols-2">
                  <Input value={l.pinyin ?? ''} onChange={(e) => setLine(i, { pinyin: e.target.value })} placeholder={t('listening.linePinyin')} aria-label={t('listening.linePinyin')} />
                  <Input value={l.vi ?? ''} onChange={(e) => setLine(i, { vi: e.target.value })} placeholder={t('listening.lineVi')} aria-label={t('listening.lineVi')} />
                </div>
              </div>
              <Button type="button" variant="ghost" size="icon-sm" onClick={() => setLines((ls) => (ls.length > 1 ? ls.filter((_, k) => k !== i) : [{ ...EMPTY }]))} aria-label={t('common.delete')}>
                <Trash2 />
              </Button>
            </div>
          ))}
          <Button type="button" variant="outline" size="sm" onClick={() => setLines((ls) => [...ls, { ...EMPTY }])} disabled={lines.length >= 200}>
            <Plus /> {t('listening.addLine')}
          </Button>
        </CardContent>
      </Card>

      {error && <FieldError message={error} />}
      <div className="flex gap-2">
        <Button type="submit" disabled={save.isPending || uploading}>
          {save.isPending ? t('common.saving') : t('common.save')}
        </Button>
        <Button asChild variant="ghost">
          <Link to={id ? `/listening/${id}` : '/listening'}>{t('common.cancel')}</Link>
        </Button>
      </div>
    </form>
  );
}
