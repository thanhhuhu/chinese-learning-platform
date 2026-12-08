import { useRef, useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, FileUp } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label, NativeSelect } from '@/components/ui/input';
import { PageHeader } from '@/components/common/states';
import { cn } from '@/lib/utils';
import { useCollections, useImportVocabulary } from './api';
import { CSV_TEMPLATE, guessMapping, IMPORT_FIELDS, parseCsv, parseJson, rowsToItems, type ImportField, type ParsedTable } from './importParsing';

const FIELD_LABEL: Record<ImportField, string> = {
  simplified: 'vocabulary.fields.simplified',
  traditional: 'vocabulary.fields.traditional',
  pinyin: 'vocabulary.fields.pinyin',
  zhuyin: 'vocabulary.fields.zhuyin',
  meaningVi: 'vocabulary.fields.meaningVi',
  meaningEn: 'vocabulary.fields.meaningEn',
  partOfSpeech: 'vocabulary.fields.partOfSpeech',
  hskLevel: 'vocabulary.fields.hskLevel',
  tocflLevel: 'vocabulary.fields.tocflLevel',
  notes: 'vocabulary.fields.notes',
  example: 'vocabulary.fields.exampleChinese',
  exampleVi: 'vocabulary.fields.exampleVi',
};

const MAX_ROWS = 1000;

async function readFile(file: File): Promise<ParsedTable> {
  const name = file.name.toLowerCase();
  if (name.endsWith('.xlsx')) {
    const { readSheet } = await import('read-excel-file/browser');
    const data = (await readSheet(file)) as unknown[][];
    const [headers = [], ...rows] = data.map((r) => r.map((c) => (c === null || c === undefined ? '' : String(c))));
    return { headers, rows };
  }
  const text = await file.text();
  if (name.endsWith('.json')) return parseJson(text);
  return parseCsv(text);
}

export function ImportPage() {
  const { t } = useTranslation();
  const inputRef = useRef<HTMLInputElement>(null);
  const [table, setTable] = useState<ParsedTable | null>(null);
  const [fileName, setFileName] = useState('');
  const [mapping, setMapping] = useState<Partial<Record<ImportField, number>>>({});
  const [collectionId, setCollectionId] = useState('');
  const [dragging, setDragging] = useState(false);
  const collections = useCollections();
  const run = useImportVocabulary();

  const load = async (file: File) => {
    try {
      const parsed = await readFile(file);
      if (parsed.rows.length > MAX_ROWS) toast.warning(t('import.tooMany'));
      parsed.rows = parsed.rows.slice(0, MAX_ROWS);
      setTable(parsed);
      setFileName(file.name);
      setMapping(guessMapping(parsed.headers));
    } catch (e) {
      toast.error(t('import.parseError', { message: (e as Error).message }));
    }
  };

  const result = table ? rowsToItems(table, mapping) : null;

  const downloadTemplate = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([CSV_TEMPLATE], { type: 'text/csv;charset=utf-8' }));
    a.download = 'vocabulary-template.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div>
      <Button variant="ghost" size="sm" asChild className="mb-2">
        <Link to="/vocabulary">
          <ArrowLeft />
          {t('common.back')}
        </Link>
      </Button>
      <PageHeader title={t('import.title')} description={t('import.subtitle')} actions={<Button variant="outline" onClick={downloadTemplate}>{t('import.template')}</Button>} />

      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const f = e.dataTransfer.files[0];
          if (f) void load(f);
        }}
        className={cn('mb-6 flex w-full flex-col items-center gap-2 rounded-lg border-2 border-dashed bg-card px-6 py-10 text-center transition-colors', dragging && 'border-primary bg-accent')}
      >
        <FileUp className="size-8 text-muted-foreground" />
        <span className="text-sm font-medium">{fileName || t('import.drop')}</span>
        <span className="text-xs text-muted-foreground">.csv · .xlsx · .json</span>
      </button>
      <input
        ref={inputRef}
        type="file"
        accept=".csv,.xlsx,.json,text/csv,application/json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void load(f);
          e.target.value = '';
        }}
      />

      {table && result && (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>{t('import.columns')}</CardTitle>
              <p className="text-sm text-muted-foreground">{t('import.columnsHint')}</p>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {IMPORT_FIELDS.map((f) => (
                <div key={f} className="space-y-1">
                  <Label htmlFor={`map-${f}`}>{t(FIELD_LABEL[f])}</Label>
                  <NativeSelect
                    id={`map-${f}`}
                    value={mapping[f] ?? ''}
                    onChange={(e) => setMapping((m) => ({ ...m, [f]: e.target.value === '' ? undefined : Number(e.target.value) }))}
                  >
                    <option value="">{t('import.ignore')}</option>
                    {table.headers.map((h, i) => (
                      <option key={i} value={i}>
                        {h || `#${i + 1}`}
                      </option>
                    ))}
                  </NativeSelect>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{t('import.preview', { count: result.valid.length })}</CardTitle>
              {result.invalid > 0 && <p className="text-sm text-warning">{t('import.invalidRows', { count: result.invalid })}</p>}
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-left text-xs text-muted-foreground">
                    <tr>
                      <th className="py-1 pr-3">{t('vocabulary.fields.simplified')}</th>
                      <th className="py-1 pr-3">{t('vocabulary.fields.traditional')}</th>
                      <th className="py-1 pr-3">{t('vocabulary.fields.pinyin')}</th>
                      <th className="py-1">{t('vocabulary.detail.meanings')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.valid.slice(0, 10).map((r, i) => (
                      <tr key={i} className="border-t">
                        <td className="py-1.5 pr-3 text-base" lang="zh-Hans">
                          {r.simplified}
                        </td>
                        <td className="py-1.5 pr-3 text-base" lang="zh-Hant">
                          {r.traditional}
                        </td>
                        <td className="py-1.5 pr-3">{r.pinyin}</td>
                        <td className="py-1.5 text-muted-foreground">{r.definitions.map((d) => d.text).join('; ')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
                <div className="space-y-1 sm:w-64">
                  <Label htmlFor="target">{t('import.target')}</Label>
                  <NativeSelect id="target" value={collectionId} onChange={(e) => setCollectionId(e.target.value)}>
                    <option value="">—</option>
                    {collections.data?.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </NativeSelect>
                </div>
                <Button
                  disabled={!result.valid.length || run.isPending}
                  onClick={() =>
                    run.mutate(
                      { items: result.valid, collectionId: collectionId || undefined },
                      {
                        onSuccess: (r) => {
                          toast.success(t('import.done', { imported: r.imported, skipped: r.skipped }));
                          setTable(null);
                          setFileName('');
                        },
                        onError: (e) => toast.error(e.message),
                      },
                    )
                  }
                >
                  {run.isPending ? t('common.saving') : t('import.run', { count: result.valid.length })}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
