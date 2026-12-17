import { createBrowserRouter, RouterProvider } from 'react-router';
import { useTranslation } from 'react-i18next';
import { AppShell } from '@/components/layout/AppShell';
import { ComingSoon } from '@/components/common/states';
import { RedirectIfSignedIn, RequireAuth } from '@/features/auth/RequireAuth';
import { lazy, Suspense } from 'react';
import { Skeleton } from '@/components/ui/misc';

// Route-level code splitting: each page loads on first visit.
const named = <K extends string>(load: () => Promise<Record<K, React.ComponentType>>, key: K) =>
  lazy(() => load().then((m) => ({ default: m[key] })));
// Sign-in forms (react-hook-form + zod) and the dashboard (charts, animations) also load on demand,
// so the first file the browser downloads stays small.
const LoginPage = named(() => import('@/features/auth/pages'), 'LoginPage');
const RegisterPage = named(() => import('@/features/auth/pages'), 'RegisterPage');
const ForgotPasswordPage = named(() => import('@/features/auth/pages'), 'ForgotPasswordPage');
const ResetPasswordPage = named(() => import('@/features/auth/pages'), 'ResetPasswordPage');
const DashboardPage = named(() => import('@/features/dashboard/DashboardPage'), 'DashboardPage');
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
const TranslatorPage = named(() => import('@/features/translator/TranslatorPage'), 'TranslatorPage');
const StatisticsPage = named(() => import('@/features/statistics/StatisticsPage'), 'StatisticsPage');
const WritingPage = named(() => import('@/features/writing/WritingPage'), 'WritingPage');
const WritingSessionPage = named(() => import('@/features/writing/WritingSessionPage'), 'WritingSessionPage');
const PracticeSheetsPage = named(() => import('@/features/writing/sheets/PracticeSheetsPage'), 'PracticeSheetsPage');
const CharacterPage = named(() => import('@/features/writing/CharacterPage'), 'CharacterPage');
const ListeningPage = named(() => import('@/features/listening/ListeningPage'), 'ListeningPage');
const LessonPage = named(() => import('@/features/listening/LessonPage'), 'LessonPage');
const LessonEditorPage = named(() => import('@/features/listening/LessonEditorPage'), 'LessonEditorPage');
const TonesPage = named(() => import('@/features/listening/TonesPage'), 'TonesPage');
const DictationPage = named(() => import('@/features/listening/DictationPage'), 'DictationPage');
const PronunciationPage = named(() => import('@/features/listening/PronunciationPage'), 'PronunciationPage');
const ReadingPage = named(() => import('@/features/reading/ReadingPage'), 'ReadingPage');
const ReadingTextPage = named(() => import('@/features/reading/ReadingTextPage'), 'ReadingTextPage');
const ReadingEditorPage = named(() => import('@/features/reading/ReadingEditorPage'), 'ReadingEditorPage');
const GrammarPage = named(() => import('@/features/grammar/GrammarPage'), 'GrammarPage');
const GrammarPointPage = named(() => import('@/features/grammar/GrammarPointPage'), 'GrammarPointPage');
const ExercisesPage = named(() => import('@/features/exercises/ExercisesPage'), 'ExercisesPage');
const ExerciseSessionPage = named(() => import('@/features/exercises/ExerciseSessionPage'), 'ExerciseSessionPage');
const PathsPage = named(() => import('@/features/paths/PathsPage'), 'PathsPage');
const PathLevelPage = named(() => import('@/features/paths/PathLevelPage'), 'PathLevelPage');
const TutorPage = named(() => import('@/features/tutor/TutorPage'), 'TutorPage');
const TextImportPage = named(() => import('@/features/text-import/TextImportPage'), 'TextImportPage');
const AchievementsPage = named(() => import('@/features/achievements/AchievementsPage'), 'AchievementsPage');
const PlannerPage = named(() => import('@/features/planner/PlannerPage'), 'PlannerPage');
const AnalyticsPage = named(() => import('@/features/analytics/AnalyticsPage'), 'AnalyticsPage');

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
  { path: '/login', element: <RedirectIfSignedIn>{page(<LoginPage />)}</RedirectIfSignedIn> },
  { path: '/register', element: <RedirectIfSignedIn>{page(<RegisterPage />)}</RedirectIfSignedIn> },
  { path: '/forgot-password', element: page(<ForgotPasswordPage />) },
  { path: '/reset-password', element: page(<ResetPasswordPage />) },
  {
    element: <RequireAuth />,
    children: [
      { path: '/onboarding', element: page(<OnboardingPage />) },
      {
        element: <AppShell />,
        children: [
          { index: true, element: page(<DashboardPage />) },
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
          { path: 'translate', element: page(<TranslatorPage />) },
          { path: 'statistics', element: page(<StatisticsPage />) },
          { path: 'statistics/insights', element: page(<AnalyticsPage />) },
          { path: 'writing', element: page(<WritingPage />) },
          { path: 'writing/session', element: page(<WritingSessionPage />) },
          { path: 'writing/sheets', element: page(<PracticeSheetsPage />) },
          { path: 'writing/:char', element: page(<CharacterPage />) },
          { path: 'listening', element: page(<ListeningPage />) },
          { path: 'listening/new', element: page(<LessonEditorPage />) },
          { path: 'listening/tones', element: page(<TonesPage />) },
          { path: 'listening/dictation', element: page(<DictationPage />) },
          { path: 'listening/pronunciation', element: page(<PronunciationPage />) },
          { path: 'listening/:id', element: page(<LessonPage />) },
          { path: 'listening/:id/edit', element: page(<LessonEditorPage />) },
          { path: 'reading', element: page(<ReadingPage />) },
          { path: 'reading/new', element: page(<ReadingEditorPage />) },
          { path: 'reading/:id', element: page(<ReadingTextPage />) },
          { path: 'reading/:id/edit', element: page(<ReadingEditorPage />) },
          { path: 'grammar', element: page(<GrammarPage />) },
          { path: 'grammar/:slug', element: page(<GrammarPointPage />) },
          { path: 'exercises', element: page(<ExercisesPage />) },
          { path: 'exercises/session/:id', element: page(<ExerciseSessionPage />) },
          { path: 'paths', element: page(<PathsPage />) },
          { path: 'paths/:system/:level', element: page(<PathLevelPage />) },
          { path: 'tutor', element: page(<TutorPage />) },
          { path: 'tutor/:id', element: page(<TutorPage />) },
          { path: 'import-text', element: page(<TextImportPage />) },
          { path: 'achievements', element: page(<AchievementsPage />) },
          { path: 'planner', element: page(<PlannerPage />) },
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
