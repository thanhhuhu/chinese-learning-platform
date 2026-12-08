import { Navigate, Outlet, useLocation } from 'react-router';
import { useAuth } from './AuthProvider';
import { useSettings } from '@/features/settings/api';
import { Skeleton } from '@/components/ui/misc';

function FullPageLoading() {
  return (
    <div className="flex min-h-screen items-center justify-center" aria-busy="true">
      <Skeleton className="h-10 w-40" />
    </div>
  );
}

/** Guards signed-in routes and sends new users through onboarding once. */
export function RequireAuth() {
  const { session, loading } = useAuth();
  const location = useLocation();
  const settings = useSettings();

  if (loading) return <FullPageLoading />;
  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (settings.isLoading) return <FullPageLoading />;
  if (settings.data && !settings.data.onboarded && location.pathname !== '/onboarding') {
    return <Navigate to="/onboarding" replace />;
  }
  return <Outlet />;
}

export function RedirectIfSignedIn({ children }: { children: React.ReactNode }) {
  const { session, loading } = useAuth();
  if (loading) return <FullPageLoading />;
  if (session) return <Navigate to="/" replace />;
  return <>{children}</>;
}
