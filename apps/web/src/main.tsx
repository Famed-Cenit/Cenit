import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from './features/acceso/model/session.js';
import { App } from './app/App.js';
import { PurchaseDraftProvider } from './features/compras/model/drafts.js';
import { CrashNotice } from './shared/components/ErrorBoundary.js';
import { Notifications } from './app/Notifications.js';
import { trackPointerFocus } from './shared/lib/focus-ring.js';
import './styles.css';
import './shared/components/ui.css';
import './shared/components/print.css';

trackPointerFocus();
const client = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } });
const router = createBrowserRouter([{ path: '*', element: <AuthProvider><PurchaseDraftProvider><App /></PurchaseDraftProvider><Notifications /></AuthProvider>, errorElement: <CrashNotice /> }]);
createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider>,
);
