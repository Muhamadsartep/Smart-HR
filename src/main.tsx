import React from 'react';
import {createRoot} from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Capacitor } from '@capacitor/core';
import { CapacitorUpdater } from '@capgo/capacitor-updater';
import App from './App.tsx';
import './index.css';

// Initialize Capgo live auto-updater on startup
if (Capacitor.isNativePlatform()) {
  CapacitorUpdater.notifyAppReady().catch((err) => {
    console.warn('[Capgo] notifyAppReady failed:', err);
  });
  CapacitorUpdater.triggerUpdateCheck().catch((err) => {
    console.warn('[Capgo] triggerUpdateCheck failed:', err);
  });
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 5 * 60_000,
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('FATAL REACT ERROR:', error, info);
  }

  render() {
    if (this.state.error) {
      return (
        <div style={{
          position: 'fixed', inset: 0, background: '#fee2e2',
          display: 'flex', flexDirection: 'column', alignItems: 'center',
          justifyContent: 'center', padding: '2rem', zIndex: 99999,
          fontFamily: 'monospace', direction: 'ltr',
        }}>
          <div style={{
            background: '#fff', border: '3px solid #ef4444', borderRadius: '8px',
            padding: '2rem', maxWidth: '90vw', maxHeight: '90vh',
            overflow: 'auto', boxShadow: '0 20px 60px rgba(0,0,0,0.3)',
          }}>
            <h1 style={{ color: '#ef4444', margin: 0 }}>💥 FATAL REACT ERROR</h1>
            <h2 style={{ color: '#7f1d1d', margin: '1rem 0 0.5rem' }}>
              {this.state.error.message}
            </h2>
            <pre style={{
              background: '#1f2937', color: '#f87171', padding: '1rem',
              borderRadius: '4px', overflowX: 'auto', fontSize: '0.75rem',
              whiteSpace: 'pre-wrap', wordBreak: 'break-all',
            }}>
              {this.state.error.stack}
            </pre>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <App />
      </QueryClientProvider>
    </ErrorBoundary>
  </React.StrictMode>,
);
