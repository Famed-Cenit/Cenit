import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from './features/auth/model/session.js';
import { App } from './app/App.js';
import { PurchaseDraftProvider } from './features/purchases/model/drafts.js';
import { Notifications } from './app/Notifications.js';
import { trackPointerFocus } from './shared/lib/focus-ring.js';
import './styles.css';
import './shared/components/ui.css';

trackPointerFocus();
const client = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } });
const router = createBrowserRouter([{ path: '*', element: <AuthProvider><PurchaseDraftProvider><App /></PurchaseDraftProvider><Notifications /></AuthProvider> }], { basename: import.meta.env.BASE_URL.replace(/\/$/, '') || '/' });
createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider>,
);
