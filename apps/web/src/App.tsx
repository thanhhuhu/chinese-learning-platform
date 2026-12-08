import { createBrowserRouter, RouterProvider } from 'react-router';
import { useTranslation } from 'react-i18next';
import { AppShell } from '@/components/layout/AppShell';
import { ComingSoon } from '@/components/common/states';
import { RedirectIfSignedIn, RequireAuth } from '@/features/auth/RequireAuth';
import { ForgotPasswordPage, LoginPage, RegisterPage, ResetPasswordPage } from '@/features/auth/pages';
import { DashboardPage } from '@/features/dashboard/DashboardPage';
import { lazy, Suspense } from 'react';
import { Skeleton } from '@/components/ui/misc';

// Route-level code splitting: each page loads on first visit.
const named = <K extends string>(load: () => Promise<Record<K, React.ComponentType>>, key: K) =>
  lazy(() => load().then((m) => ({ default: m[key] })));
const DictionaryPage = named(() => import('@/features/dictionary/DictionaryPage'), 'DictionaryPage');
const EntryPage = named(() => import('@/features/dictionary/EntryPage'), 'EntryPage');
const VocabularyListPage = named(() => import('@/features/vocabulary/VocabularyListPage'), 'VocabularyListPage');
const VocabularyFormPage = named(() => import('@/features/vocabulary/VocabularyFormPage'), 'VocabularyFormPage');
const VocabularyDetailPage = named(() => import('@/features/vocabulary/VocabularyDetailPage'), 'VocabularyDetailPage');
const ImportPage = named(() => import('@/features/vocabulary/ImportPage'), 'ImportPage');
const CollectionsPage = named(() => import('@/features/collections/CollectionsPage'), 'CollectionsPage');
const CollectionDetailPage = named(() => import('@/features/collections/CollectionDetailPage'), 'CollectionDetailPage');
const SettingsPage = named(() => import('@/features/settings/SettingsPage'), 'SettingsPage');
const OnboardingPage = named(() => import('@/features/settings/OnboardingPage'), 'OnboardingPage');
const DataSourcesPage = named(() => import('@/pages/DataSourcesPage'), 'DataSourcesPage');
const DecksPage = named(() => import('@/features/flashcards/DecksPage'), 'DecksPage');
const DeckDetailPage = named(() => import('@/features/flashcards/DeckDetailPage'), 'DeckDetailPage');
const ReviewPage = named(() => import('@/features/flashcards/ReviewPage'), 'ReviewPage');
const StatisticsPage = named(() => import('@/features/statistics/StatisticsPage'), 'StatisticsPage');

const page = (el: React.ReactNode) => <Suspense fallback={<Skeleton className="h-64" />}>{el}</Suspense>;
import { NotFoundPage } from '@/pages/NotFoundPage';
import { NAV_ITEMS, SHIPPED_PHASE } from '@/components/layout/nav';

function Soon({ navKey }: { navKey: string }) {
  const { t } = useTranslation();
  const item = NAV_ITEMS.find((i) => i.key === navKey)!;
  return <ComingSoon title={t(`nav.${navKey}`)} phase={item.phase} />;
}

const later = NAV_ITEMS.filter((i) => i.phase > SHIPPED_PHASE).map((i) => ({ path: `${i.to.slice(1)}/*`, element: <Soon navKey={i.key} /> }));

const router = createBrowserRouter([
  { path: '/login', element: <RedirectIfSignedIn><LoginPage /></RedirectIfSignedIn> },
  { path: '/register', element: <RedirectIfSignedIn><RegisterPage /></RedirectIfSignedIn> },
  { path: '/forgot-password', element: <ForgotPasswordPage /> },
  { path: '/reset-password', element: <ResetPasswordPage /> },
  {
    element: <RequireAuth />,
    children: [
      { path: '/onboarding', element: page(<OnboardingPage />) },
      {
        element: <AppShell />,
        children: [
          { index: true, element: <DashboardPage /> },
          { path: 'dictionary', element: page(<DictionaryPage />) },
          { path: 'dictionary/:id', element: page(<EntryPage />) },
          { path: 'vocabulary', element: page(<VocabularyListPage />) },
          { path: 'vocabulary/new', element: page(<VocabularyFormPage />) },
          { path: 'vocabulary/import', element: page(<ImportPage />) },
          { path: 'vocabulary/:id', element: page(<VocabularyDetailPage />) },
          { path: 'vocabulary/:id/edit', element: page(<VocabularyFormPage />) },
          { path: 'collections', element: page(<CollectionsPage />) },
          { path: 'collections/:id', element: page(<CollectionDetailPage />) },
          { path: 'flashcards', element: page(<DecksPage />) },
          { path: 'flashcards/decks/:id', element: page(<DeckDetailPage />) },
          { path: 'flashcards/review', element: page(<ReviewPage />) },
          { path: 'statistics', element: page(<StatisticsPage />) },
          { path: 'settings', element: page(<SettingsPage />) },
          { path: 'about/data-sources', element: page(<DataSourcesPage />) },
          ...later,
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
]);

export function App() {
  return <RouterProvider router={router} />;
}
