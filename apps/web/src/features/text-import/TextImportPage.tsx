import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { BookOpen, Bot, FileText, ImageUp, Loader2, ScanText, SplitSquareHorizontal, Type } from 'lucide-react';
import { cleanExtractedText, hanShare, isHan, type TextAnalysis, type TextWord } from '@clp/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label, NativeSelect, Textarea } from '@/components/ui/input';
import { Badge } from '@/components/ui/misc';
import { PageHeader } from '@/components/common/states';
import { LevelBadge } from '@/components/chinese/badges';
import { cn } from '@/lib/utils';
import { browserOcr, canvasToDataUrl, loadImage, openPdf, pdfPageText, renderPdfPage, type OcrScript } from '@/lib/ocr';
import { useAiOcr, useAiStatus, useAnalyzeText } from '@/features/assist/api';
import { aiErrorMessage } from '@/features/assist/errors';
import { useImportVocabulary } from '@/features/vocabulary/api';
import { useUi } from '@/stores/ui';
import { tutorPrompt } from '@/features/tutor/TutorPage';

type Tab = 'image' | 'pdf' | 'paste';
type Engine = 'ai' | 'browser';
const MAX_PDF_PAGES = 50;
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;

function DropZone({ accept, label, onFile, icon: Icon }: { accept: string; label: string; onFile: (f: File) => void; icon: typeof ImageUp }) {
  const { t } = useTranslation();
  const ref = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const f = e.dataTransfer.files[0];
        if (f) onFile(f);
      }}
      className={cn('flex flex-col items-center gap-3 rounded-lg border-2 border-dashed px-6 py-10 text-center transition-colors', over ? 'border-primary bg-accent/50' : 'border-input')}
    >
      <Icon className="size-8 text-muted-foreground" />
      <p className="text-sm text-muted-foreground">{label}</p>
      <Button type="button" variant="outline" onClick={() => ref.current?.click()}>
        {t('textImport.chooseFile')}
      </Button>
      <input
        ref={ref}
        type="file"
        accept={accept}
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onFile(f);
          e.target.value = '';
        }}
      />
    </div>
  );
}

function EngineChoice({ engine, setEngine, aiEnabled, script, setScript }: { engine: Engine; setEngine: (e: Engine) => void; aiEnabled: boolean; script: OcrScript; setScript: (s: OcrScript) => void }) {
  const { t } = useTranslation();
  return (
    <div className="grid gap-3 sm:grid-cols-[1fr_200px]">
      <fieldset className="space-y-1.5">
        <legend className="mb-1.5 text-sm font-medium">{t('textImport.engine')}</legend>
        <label className={cn('flex items-center gap-2 text-sm', !aiEnabled && 'opacity-60')}>
          <input type="radio" name="engine" checked={engine === 'ai'} disabled={!aiEnabled} onChange={() => setEngine('ai')} />
          {t('textImport.engineAi')}
          {!aiEnabled && <span className="text-xs text-muted-foreground">({t('textImport.engineAiOff')})</span>}
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="radio" name="engine" checked={engine === 'browser'} onChange={() => setEngine('browser')} />
          {t('textImport.engineBrowser')}
        </label>
      </fieldset>
      {engine === 'browser' && (
        <div className="space-y-1.5">
          <Label htmlFor="ocr-script">{t('textImport.script')}</Label>
          <NativeSelect id="ocr-script" value={script} onChange={(e) => setScript(e.target.value as OcrScript)}>
            <option value="simplified">简体 · {t('dictionary.simplified')}</option>
            <option value="traditional">繁體 · {t('dictionary.traditional')}</option>
          </NativeSelect>
        </div>
      )}
    </div>
  );
}

function WordTable({ analysis, onAdded }: { analysis: TextAnalysis; onAdded: () => void }) {
  const { t } = useTranslation();
  const add = useImportVocabulary();
  const [filter, setFilter] = useState<'all' | 'new' | 'known'>('new');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const words = analysis.words.filter((w) => (filter === 'all' ? true : filter === 'new' ? !w.vocabularyId : !!w.vocabularyId));
  const newWords = analysis.words.filter((w) => !w.vocabularyId);
  const toggle = (w: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(w)) n.delete(w);
      else n.add(w);
      return n;
    });

  const addSelected = () => {
    const items = analysis.words
      .filter((w) => selected.has(w.word) && !w.vocabularyId)
      .map((w: TextWord) => ({
        dictEntryId: w.dictEntryId ?? undefined,
        simplified: w.word,
        traditional: w.traditional,
        pinyin: w.pinyin || w.word,
        hskLevel: w.hskLevel ?? undefined,
        tocflLevel: w.tocflLevel ?? undefined,
        definitions: w.meaningsEn.map((text) => ({ lang: 'en' as const, text, source: 'dictionary' as const })),
      }));
    if (!items.length) return;
    add.mutate(
      { items },
      {
        onSuccess: (r) => {
          toast.success(t('textImport.added', { imported: r.imported, skipped: r.skipped }));
          setSelected(new Set());
          onAdded();
        },
        onError: (e) => toast.error(e.message),
      },
    );
  };

  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0">
        <div>
          <CardTitle className="text-base">{t('textImport.stats', { han: analysis.hanCharacters, words: analysis.words.length })}</CardTitle>
          <CardDescription>{t('textImport.meaningNote')}</CardDescription>
        </div>
        <div className="flex flex-wrap gap-2">
          <NativeSelect aria-label="filter" value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)} className="w-auto">
            {(['new', 'known', 'all'] as const).map((f) => (
              <option key={f} value={f}>
                {t(`textImport.filter.${f}`)}
              </option>
            ))}
          </NativeSelect>
          {selected.size ? (
            <Button variant="ghost" size="sm" onClick={() => setSelected(new Set())}>
              {t('textImport.clearSelection')}
            </Button>
          ) : (
            <Button variant="outline" size="sm" disabled={!newWords.length} onClick={() => setSelected(new Set(newWords.map((w) => w.word)))}>
              {t('textImport.selectNew')}
            </Button>
          )}
          <Button size="sm" disabled={!selected.size || add.isPending} onClick={addSelected}>
            {add.isPending && <Loader2 className="animate-spin" />}
            {t('textImport.addSelected', { count: selected.size })}
          </Button>
        </div>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b text-left text-xs text-muted-foreground">
            <tr>
              <th className="w-8 py-2" />
              <th className="py-2 pr-3 font-medium">{t('textImport.col.word')}</th>
              <th className="py-2 pr-3 font-medium">{t('textImport.col.pinyin')}</th>
              <th className="hidden py-2 pr-3 font-medium md:table-cell">{t('textImport.col.meaning')}</th>
              <th className="py-2 pr-3 font-medium">{t('textImport.col.level')}</th>
              <th className="py-2 text-right font-medium">{t('textImport.col.count')}</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {words.map((w) => (
              <tr key={w.word} className={cn(selected.has(w.word) && 'bg-accent/40')}>
                <td className="py-2">
                  <input type="checkbox" aria-label={w.word} disabled={!!w.vocabularyId} checked={selected.has(w.word)} onChange={() => toggle(w.word)} />
                </td>
                <td className="py-2 pr-3">
                  <span lang="zh-Hans" className="text-lg">{w.word}</span>
                  {w.vocabularyId && (
                    <Badge variant="success" className="ml-2">
                      {t('textImport.inVocab')}
                    </Badge>
                  )}
                </td>
                <td className="py-2 pr-3 text-muted-foreground">{w.pinyin}</td>
                <td className="hidden max-w-80 py-2 pr-3 md:table-cell">
                  {w.meaningsEn.length ? <span className="line-clamp-2">{w.meaningsEn.join('; ')}</span> : <span className="text-xs text-muted-foreground">{t('textImport.notInDict')}</span>}
                </td>
                <td className="space-x-1 py-2 pr-3">
                  {w.hskLevel && <LevelBadge system="hsk" level={w.hskLevel} />}
                  {w.tocflLevel && <LevelBadge system="tocfl" level={w.tocflLevel} />}
                </td>
                <td className="py-2 text-right tabular-nums">{w.count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent>
    </Card>
  );
}

export function TextImportPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const uiScript = useUi((s) => s.script);
  const status = useAiStatus();
  const aiEnabled = !!status.data?.enabled;
  const aiOcr = useAiOcr();
  const analyze = useAnalyzeText();
  const [tab, setTab] = useState<Tab>('image');
  const [engine, setEngine] = useState<Engine>('browser');
  const [script, setScript] = useState<OcrScript>(uiScript === 'traditional' ? 'traditional' : 'simplified');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [pdf, setPdf] = useState<{ file: File; pages: number; from: number; to: number; scanned: number[] } | null>(null);

  useEffect(() => {
    if (aiEnabled) setEngine('ai');
  }, [aiEnabled]);

  const recognize = useCallback(
    async (canvas: HTMLCanvasElement): Promise<string> => {
      if (engine === 'ai') return (await aiOcr.mutateAsync(canvasToDataUrl(canvas))).text;
      const raw = await browserOcr(canvas, script, (p, stage) =>
        setBusy(stage === 'loading' ? t('textImport.loadingModel') : t('textImport.recognizing', { pct: Math.round(p * 100) })),
      );
      return cleanExtractedText(raw);
    },
    [engine, script, aiOcr, t],
  );

  const onImage = useCallback(
    async (file: File) => {
      if (file.size > MAX_IMAGE_BYTES) return toast.error(t('textImport.imageTooBig'));
      setPreview((old) => {
        if (old) URL.revokeObjectURL(old);
        return URL.createObjectURL(file);
      });
      analyze.reset();
      setBusy(t('textImport.recognizing', { pct: 0 }));
      try {
        const canvas = await loadImage(file);
        const out = await recognize(canvas);
        setText(out);
        if (!out.trim() || hanShare(out) === 0) toast.warning(t('textImport.noChinese'));
      } catch (err) {
        toast.error(engine === 'ai' ? aiErrorMessage(t, err) : t('textImport.failed'));
      } finally {
        setBusy(null);
      }
    },
    [recognize, analyze, engine, t],
  );

  // Paste an image anywhere on the page while the photo tab is open
  useEffect(() => {
    if (tab !== 'image') return;
    const onPaste = (e: ClipboardEvent) => {
      const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith('image/'));
      if (f) {
        e.preventDefault();
        void onImage(f);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [tab, onImage]);

  const onPdf = async (file: File) => {
    analyze.reset();
    setBusy(t('textImport.extracting', { page: 0, total: '…' }));
    try {
      const { doc, close } = await openPdf(file);
      setPdf({ file, pages: doc.numPages, from: 1, to: Math.min(doc.numPages, MAX_PDF_PAGES), scanned: [] });
      await close();
    } catch {
      toast.error(t('textImport.failed'));
    } finally {
      setBusy(null);
    }
  };

  const extractPdf = async (ocrPages?: number[]) => {
    if (!pdf) return;
    const { doc, close } = await openPdf(pdf.file);
    const pages = ocrPages ?? Array.from({ length: pdf.to - pdf.from + 1 }, (_, i) => pdf.from + i);
    const texts: string[] = [];
    const scanned: number[] = [];
    try {
      for (const [i, p] of pages.entries()) {
        setBusy(t('textImport.extracting', { page: i + 1, total: pages.length }));
        if (ocrPages) {
          texts.push(await recognize(await renderPdfPage(doc, p)));
        } else {
          const pageText = await pdfPageText(doc, p);
          if ([...pageText].filter(isHan).length < 5) scanned.push(p);
          texts.push(cleanExtractedText(pageText));
        }
      }
      const joined = texts.filter((x) => x.trim()).join('\n\n');
      setText((old) => (ocrPages && old.trim() ? `${old}\n\n${joined}` : joined));
      setPdf((s) => (s ? { ...s, scanned: ocrPages ? [] : scanned } : s));
    } catch (err) {
      toast.error(engine === 'ai' && ocrPages ? aiErrorMessage(t, err) : t('textImport.failed'));
    } finally {
      await close();
      setBusy(null);
    }
  };

  const hasChinese = useMemo(() => [...text].some(isHan), [text]);

  return (
    <div>
      <PageHeader title={t('textImport.title')} description={t('textImport.subtitle')} />
      <div className="mb-4 inline-flex rounded-lg border bg-card p-1" role="tablist">
        {([
          ['image', ImageUp],
          ['pdf', FileText],
          ['paste', Type],
        ] as const).map(([k, Icon]) => (
          <button
            key={k}
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={cn('flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm', tab === k ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground')}
          >
            <Icon className="size-4" />
            {t(`textImport.tabs.${k}`)}
          </button>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardContent className="space-y-4 p-4 md:p-6">
            {tab === 'image' && (
              <>
                <EngineChoice engine={engine} setEngine={setEngine} aiEnabled={aiEnabled} script={script} setScript={setScript} />
                <DropZone accept="image/*" label={t('textImport.dropImage')} onFile={(f) => void onImage(f)} icon={ImageUp} />
                {preview && <img src={preview} alt="" className="max-h-72 w-full rounded-md border object-contain" />}
              </>
            )}
            {tab === 'pdf' && (
              <>
                <DropZone accept="application/pdf" label={t('textImport.dropPdf')} onFile={(f) => void onPdf(f)} icon={FileText} />
                {pdf && (
                  <div className="space-y-3">
                    <p className="text-sm">
                      <span className="font-medium">{pdf.file.name}</span> · {t('textImport.pdfPages', { count: pdf.pages })}
                    </p>
                    <div className="flex flex-wrap items-end gap-2">
                      <div className="space-y-1">
                        <Label htmlFor="pdf-from">
                          {t('textImport.pdfRange')} {t('textImport.pdfFrom')}
                        </Label>
                        <Input id="pdf-from" type="number" min={1} max={pdf.pages} value={pdf.from} className="w-24"
                          onChange={(e) => setPdf({ ...pdf, from: Math.max(1, Math.min(pdf.pages, Number(e.target.value) || 1)) })} />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="pdf-to">{t('textImport.pdfTo')}</Label>
                        <Input id="pdf-to" type="number" min={pdf.from} max={pdf.pages} value={pdf.to} className="w-24"
                          onChange={(e) => setPdf({ ...pdf, to: Math.max(pdf.from, Math.min(pdf.pages, pdf.from + MAX_PDF_PAGES - 1, Number(e.target.value) || pdf.from)) })} />
                      </div>
                      <Button disabled={!!busy} onClick={() => void extractPdf()}>
                        <ScanText />
                        {t('textImport.extract')}
                      </Button>
                    </div>
                    <p className="text-xs text-muted-foreground">{t('textImport.pdfMaxPages', { max: MAX_PDF_PAGES })}</p>
                    {pdf.scanned.length > 0 && (
                      <div className="space-y-3 rounded-md border border-warning/40 bg-warning/10 p-3 text-sm">
                        <p>{t('textImport.scannedPages', { count: pdf.scanned.length })}</p>
                        <EngineChoice engine={engine} setEngine={setEngine} aiEnabled={aiEnabled} script={script} setScript={setScript} />
                        <Button size="sm" variant="outline" disabled={!!busy} onClick={() => void extractPdf(pdf.scanned)}>
                          {t('textImport.ocrScanned')}
                        </Button>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
            {tab === 'paste' && (
              <div className="space-y-1.5">
                <Label htmlFor="paste">{t('textImport.pasteLabel')}</Label>
                <Textarea id="paste" lang="zh" rows={10} value={text} onChange={(e) => setText(e.target.value)} placeholder={t('textImport.pastePlaceholder')} maxLength={20000} />
              </div>
            )}
            {busy && (
              <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
                <Loader2 className="size-4 animate-spin" />
                {busy}
              </p>
            )}
          </CardContent>
        </Card>

        {tab !== 'paste' && (
          <Card>
            <CardContent className="space-y-2 p-4 md:p-6">
              <Label htmlFor="result">{t('textImport.result')}</Label>
              <Textarea id="result" lang="zh" rows={12} value={text} onChange={(e) => setText(e.target.value)} maxLength={20000} className="text-base" />
              <p className="text-xs text-muted-foreground">{t('textImport.resultHint')}</p>
            </CardContent>
          </Card>
        )}
      </div>

      <div className="my-4 flex flex-wrap gap-2">
        <Button disabled={!hasChinese || analyze.isPending} onClick={() => analyze.mutate(text, { onError: (e) => toast.error(e.message) })}>
          {analyze.isPending ? <Loader2 className="animate-spin" /> : <SplitSquareHorizontal />}
          {analyze.isPending ? t('textImport.analyzing') : t('textImport.analyze')}
        </Button>
        <Button variant="outline" disabled={!hasChinese} onClick={() => navigate('/reading/new', { state: { text } })}>
          <BookOpen />
          {t('textImport.makeReading')}
        </Button>
        {aiEnabled && (
          <Button variant="outline" disabled={!hasChinese} onClick={() => navigate(`/tutor?q=${encodeURIComponent(tutorPrompt(t, 'translate', text.slice(0, 1500)))}`)}>
            <Bot />
            {t('textImport.askTutor')}
          </Button>
        )}
      </div>

      {analyze.data && <WordTable analysis={analyze.data} onAdded={() => analyze.mutate(text)} />}
    </div>
  );
}
