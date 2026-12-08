import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'sonner';
import './styles.css';
import './lib/i18n';
import { queryClient } from './lib/query';
import { AuthProvider } from './features/auth/AuthProvider';
import { TooltipProvider } from './components/ui/misc';
import { useUi, applyTheme } from './stores/ui';
import { App } from './App';

applyTheme(useUi.getState().theme);
document.documentElement.lang = useUi.getState().language;
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyTheme(useUi.getState().theme));

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <TooltipProvider>
          <App />
          <Toaster richColors position="top-center" />
        </TooltipProvider>
      </AuthProvider>
    </QueryClientProvider>
  </StrictMode>,
);
