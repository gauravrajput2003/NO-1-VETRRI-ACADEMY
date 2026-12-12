import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { NOTES_TOKEN_KEY, fetchNoteMe, loginNoteStudent, registerNoteStudent } from '../../services/notesApi';

const NotesAuthContext = createContext(null);
export const useNotesAuth = () => useContext(NotesAuthContext);

export function NotesAuthProvider({ children }) {
  const queryClient = useQueryClient();
  const [student, setStudent] = useState(null);
  const [ready, setReady] = useState(!localStorage.getItem(NOTES_TOKEN_KEY));

  const applySession = useCallback((payload) => {
    localStorage.setItem(NOTES_TOKEN_KEY, payload.token);
    setStudent(payload.student);
    queryClient.invalidateQueries({ queryKey: ['notes'] });
    return payload.student;
  }, [queryClient]);

  const logout = useCallback(() => {
    localStorage.removeItem(NOTES_TOKEN_KEY);
    setStudent(null);
    queryClient.removeQueries({ queryKey: ['notes-private'] });
    queryClient.invalidateQueries({ queryKey: ['notes'] });
  }, [queryClient]);

  useEffect(() => {
    if (!localStorage.getItem(NOTES_TOKEN_KEY)) return undefined;
    let active = true;
    fetchNoteMe()
      .then((payload) => { if (active) setStudent(payload.student); })
      .catch(() => { if (active) setStudent(null); })
      .finally(() => { if (active) setReady(true); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const expired = () => { setStudent(null); queryClient.removeQueries({ queryKey: ['notes-private'] }); };
    window.addEventListener('notes-session-expired', expired);
    return () => window.removeEventListener('notes-session-expired', expired);
  }, [queryClient]);

  const value = useMemo(() => ({
    student,
    ready,
    login: async (body) => applySession(await loginNoteStudent(body)),
    register: async (body) => applySession(await registerNoteStudent(body)),
    applySession,
    logout,
  }), [student, ready, applySession, logout]);

  return <NotesAuthContext.Provider value={value}>{children}</NotesAuthContext.Provider>;
}