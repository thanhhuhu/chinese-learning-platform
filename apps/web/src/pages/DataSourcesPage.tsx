import { useTranslation } from 'react-i18next';
import { Card } from '@/components/ui/card';
import { PageHeader } from '@/components/common/states';

const SOURCES = [
  { name: 'CC-CEDICT', use: 'Headwords, Pinyin, English meanings, Simplified/Traditional pairs', license: 'CC BY-SA 4.0', url: 'https://www.mdbg.net/chinese/dictionary?page=cc-cedict' },
  { name: 'Hanzi Writer', use: 'Stroke order animation (library)', license: 'MIT', url: 'https://hanziwriter.org/' },
  { name: 'ts-fsrs', use: 'Spaced repetition scheduling (FSRS algorithm)', license: 'MIT', url: 'https://github.com/open-spaced-repetition/ts-fsrs' },
  { name: 'Make Me a Hanzi (via hanzi-writer-data 2.0.1)', use: 'Stroke order graphics, writing quizzes and character decomposition', license: 'Arphic Public License; LGPL (dictionary data)', url: 'https://github.com/skishore/makemeahanzi' },
  { name: 'Unicode Unihan Database', use: 'Radicals and stroke counts', license: 'Unicode License v3', url: 'https://www.unicode.org/charts/unihan.html' },
  { name: 'Noto Sans SC / TC', use: 'Chinese fonts', license: 'SIL Open Font License 1.1', url: 'https://fonts.google.com/noto' },
];

export function DataSourcesPage() {
  const { t } = useTranslation();
  return (
    <div>
      <PageHeader title={t('sources.title')} description={t('sources.intro')} />
      <ul className="space-y-3">
        {SOURCES.map((s) => (
          <li key={s.name}>
            <Card className="p-4">
              <a href={s.url} target="_blank" rel="noreferrer" className="font-medium text-primary hover:underline">
                {s.name}
              </a>
              <p className="text-sm text-muted-foreground">{s.use}</p>
              <p className="text-xs text-muted-foreground">{s.license}</p>
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}
