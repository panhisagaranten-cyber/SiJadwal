import React, { Component, type ErrorInfo, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

declare global {
  interface Window {
    __SIJADWAL_BOOT_ERROR__?: string;
    __SIJADWAL_MOUNTED__?: boolean;
  }
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class AppErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const message = error instanceof Error ? error.message : String(error || 'Terjadi kesalahan antarmuka.');
    return { hasError: true, message };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error('SiJadwal ZAHA render error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6 text-slate-900">
          <div className="w-full max-w-md rounded-xl border border-rose-200 bg-white p-6 shadow-sm">
            <h1 className="text-base font-bold text-rose-700">Gagal Memuat Tampilan SiJadwal</h1>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">
              Terjadi kendala saat menampilkan halaman aplikasi:
            </p>
            <p className="mt-2 rounded-lg bg-slate-100 p-3 font-mono text-[11px] text-slate-800 break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 w-full rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
            >
              Muat Ulang Halaman
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('error', (event) => {
    if (!window.__SIJADWAL_BOOT_ERROR__) {
      window.__SIJADWAL_BOOT_ERROR__ = event.message || 'Kesalahan skrip tidak diketahui';
    }
  });
  window.addEventListener('unhandledrejection', (event) => {
    if (!window.__SIJADWAL_BOOT_ERROR__) {
      const reason = event.reason;
      window.__SIJADWAL_BOOT_ERROR__ =
        reason instanceof Error ? reason.message : String(reason || 'Promise ditolak');
    }
  });
}

if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  registerSW({
    immediate: true,
    onOfflineReady() {
      // Offline cache ready
    },
  });
}

function mountApp() {
  if (typeof document === 'undefined') return;
  let rootEl = document.getElementById('root');
  if (!rootEl && document.body) {
    rootEl = document.createElement('div');
    rootEl.id = 'root';
    document.body.appendChild(rootEl);
  }
  if (!rootEl) return;

  try {
    window.__SIJADWAL_MOUNTED__ = true;
    createRoot(rootEl).render(
      <AppErrorBoundary>
        <App />
      </AppErrorBoundary>
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    window.__SIJADWAL_BOOT_ERROR__ = msg;
    rootEl.textContent = `Gagal memuat SiJadwal ZAHA: ${msg}`;
  }
}

if (typeof document !== 'undefined' && document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', mountApp, { once: true });
} else {
  mountApp();
}
