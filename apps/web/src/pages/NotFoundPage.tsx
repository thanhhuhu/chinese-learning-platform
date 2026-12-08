import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Compass } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/common/states';

export function NotFoundPage() {
  const { t } = useTranslation();
  return (
    <EmptyState
      icon={Compass}
      title={t('common.notFound')}
      action={
        <Button asChild size="sm">
          <Link to="/">{t('common.goHome')}</Link>
        </Button>
      }
    />
  );
}
