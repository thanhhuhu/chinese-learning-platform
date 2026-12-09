import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowLeft } from 'lucide-react';
import { toast } from 'sonner';
import { hanCount } from '@clp/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { FieldError, Input, Label, NativeSelect, Textarea } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/misc';
import { PageHeader } from '@/components/common/states';
import { useReadingMaterial, useSaveReadingMaterial } from '@/features/content-api';

const MAX_CHARS = 5000;

export function ReadingEditorPage() {
  const { t } = useTranslation();
  const { id } = useParams();
  const navigate = useNavigate();
  const existing = useReadingMaterial(id);
  const save = useSaveReadingMaterial();
  const [title, setTitle] = useState('');
  const [titleVi, setTitleVi] = useState('');
  const [hsk, setHsk] = useState('');
  // Text handed over from "Import text" (photo, PDF or paste)
  const handed = (useLocation().state as { text?: string } | null)?.text;
  const [text, setText] = useState(() => (handed ?? '').slice(0, MAX_CHARS));
  const [translationVi, setTranslationVi] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const m = existing.data;
    if (!m) return;
    setTitle(m.title);
    setTitleVi(m.titleVi ?? '');
    setHsk(m.hskLevel ? String(m.hskLevel) : '');
    setText(m.text ?? '');
    setTranslationVi(m.sentences.map((s) => s.vi ?? '').join('\n').trim());
  }, [existing.data]);

  if (id && existing.isLoading) return <Skeleton className="h-96" />;
  if (id && existing.data?.source === 'app') return <p className="text-muted-foreground">{t('reading.cannotEditBuiltIn')}</p>;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!title.trim()) return setError(t('reading.titleRequired'));
    if (hanCount(text) === 0) return setError(t('reading.textRequired'));
    save.mutate(
      { id, title: title.trim(), titleVi: titleVi.trim() || null, hskLevel: hsk ? Number(hsk) : null, text, translationVi: translationVi.trim() || null },
      {
        onSuccess: (m) => {
          toast.success(t('common.saved'));
          navigate(`/reading/${m.id}`);
        },
        onError: (err) => setError(err.message),
      },
    );
  };

  return (
    <div className="mx-auto max-w-3xl">
      <Button variant="ghost" size="sm" asChild className="-ml-2 mb-2">
        <Link to={id ? `/reading/${id}` : '/reading'}>
          <ArrowLeft /> {t('common.back')}
        </Link>
      </Button>
      <PageHeader title={id ? t('reading.editText') : t('reading.newText')} description={t('reading.editorHint')} />
      <form onSubmit={submit}>
        <Card>
          <CardContent className="space-y-4 p-4 md:p-6">
            <div className="grid gap-4 sm:grid-cols-[1fr_1fr_140px]">
              <div className="space-y-1.5">
                <Label htmlFor="title">{t('reading.fieldTitle')}</Label>
                <Input id="title" lang="zh" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="我的一天" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="titleVi">
                  {t('reading.fieldTitleVi')} <span className="text-muted-foreground">({t('common.optional')})</span>
                </Label>
                <Input id="titleVi" value={titleVi} onChange={(e) => setTitleVi(e.target.value)} maxLength={120} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="hsk">{t('reading.fieldLevel')}</Label>
                <NativeSelect id="hsk" value={hsk} onChange={(e) => setHsk(e.target.value)}>
                  <option value="">—</option>
                  {[1, 2, 3, 4, 5, 6].map((l) => (
                    <option key={l} value={l}>
                      HSK {l}
                    </option>
                  ))}
                </NativeSelect>
              </div>
            </div>
            <div className="space-y-1.5">
              <div className="flex items-end justify-between">
                <Label htmlFor="text">{t('reading.fieldText')}</Label>
                <span className="text-xs text-muted-foreground">
                  {text.length} / {MAX_CHARS}
                </span>
              </div>
              <Textarea id="text" lang="zh" rows={10} value={text} onChange={(e) => setText(e.target.value)} maxLength={MAX_CHARS} placeholder={t('reading.textPlaceholder')} />
              <p className="text-xs text-muted-foreground">{t('reading.textHelp')}</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tr">
                {t('reading.fieldTranslation')} <span className="text-muted-foreground">({t('common.optional')})</span>
              </Label>
              <Textarea id="tr" rows={5} value={translationVi} onChange={(e) => setTranslationVi(e.target.value)} placeholder={t('reading.translationPlaceholder')} />
            </div>
            <FieldError message={error ?? undefined} />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => navigate(-1)}>
                {t('common.cancel')}
              </Button>
              <Button type="submit" disabled={save.isPending}>
                {save.isPending ? t('reading.processing') : t('common.save')}
              </Button>
            </div>
          </CardContent>
        </Card>
      </form>
    </div>
  );
}
