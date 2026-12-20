import { lazy, Suspense, useEffect } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { NotesAuthProvider } from './NotesAuthContext';
import NotesStore from './NotesStore';

const NotesCheckout = lazy(() => import('./NotesCheckout'));
const NotesAccount = lazy(() => import('./NotesAccount'));
const NotesViewer = lazy(() => import('./NotesViewer'));
// pdf.js is only loaded when someone opens a reader, never on the landing page.
const NotesSampleReader = lazy(() => import('./NotesSampleReader'));

// Everything under /notes. Has its own student session, separate from the school portal login.
export default function NotesApp() {
  // Dark browser chrome (address bar, scrollbars, form controls) while the notes pages are open. Restored on exit.
  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    const before = { meta: meta?.getAttribute('content'), scheme: document.documentElement.style.colorScheme, bg: document.body.style.background };
    meta?.setAttribute('content', '#0b1f1d');
    document.documentElement.style.colorScheme = 'dark';
    document.body.style.background = '#0b1f1d';
    return () => {
      if (meta && before.meta) meta.setAttribute('content', before.meta);
      document.documentElement.style.colorScheme = before.scheme;
      document.body.style.background = before.bg;
    };
  }, []);

  return (
    <NotesAuthProvider>
      <Suspense fallback={<div className="ns-page ns-loading" role="status">Loading…</div>}>
        <Routes>
          <Route index element={<NotesStore />} />
          <Route path="checkout" element={<NotesCheckout />} />
          <Route path="my" element={<NotesAccount />} />
          <Route path="read/:id" element={<NotesViewer />} />
          <Route path="sample/:board" element={<NotesSampleReader />} />
          <Route path="*" element={<Navigate to="/notes" replace />} />
        </Routes>
      </Suspense>
    </NotesAuthProvider>
  );
}