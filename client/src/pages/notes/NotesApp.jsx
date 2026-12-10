import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { NotesAuthProvider } from './NotesAuthContext';
import NotesStore from './NotesStore';

const NotesCheckout = lazy(() => import('./NotesCheckout'));
const NotesAccount = lazy(() => import('./NotesAccount'));
const NotesViewer = lazy(() => import('./NotesViewer'));

// Everything under /notes. Has its own student session, separate from the school portal login.
export default function NotesApp() {
  return (
    <NotesAuthProvider>
      <Suspense fallback={<div className="ns-page ns-loading" role="status">Loading…</div>}>
        <Routes>
          <Route index element={<NotesStore />} />
          <Route path="checkout" element={<NotesCheckout />} />
          <Route path="my" element={<NotesAccount />} />
          <Route path="read/:id" element={<NotesViewer />} />
          <Route path="*" element={<Navigate to="/notes" replace />} />
        </Routes>
      </Suspense>
    </NotesAuthProvider>
  );
}