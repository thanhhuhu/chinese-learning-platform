import { useTranslation } from 'react-i18next';
import { Sparkles } from 'lucide-react';
import { Badge } from '@/components/ui/misc';
import type { LearningStatus } from '@clp/shared';

export function LevelBadge({ system, level }: { system: 'hsk' | 'hsk2' | 'hsk3' | 'tocfl'; level: number | string }) {
  const label = system === 'tocfl' ? 'TOCFL' : system === 'hsk3' ? 'HSK 3.0' : 'HSK';
  return (
    <Badge variant="outline">
      {label} {level}
    </Badge>
  );
}

export function SourceBadge({ source }: { source: 'dictionary' | 'user' | 'ai' | 'cc_cedict' | 'editor' }) {
  const { t } = useTranslation();
  if (source === 'ai') {
    return (
      <Badge variant="warning">
        <Sparkles className="size-3" />
        {t('source.ai')}
      </Badge>
    );
  }
  return <Badge variant="outline">{t(`source.${source}`)}</Badge>;
}

const STATUS_VARIANT: Record<LearningStatus, 'default' | 'outline' | 'success' | 'warning'> = {
  new: 'default',
  learning: 'warning',
  review: 'default',
  mastered: 'success',
  suspended: 'outline',
};

export function StatusBadge({ status }: { status: LearningStatus }) {
  const { t } = useTranslation();
  return <Badge variant={STATUS_VARIANT[status]}>{t(`status.${status}`)}</Badge>;
}
