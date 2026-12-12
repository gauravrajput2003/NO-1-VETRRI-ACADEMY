import { useQuery } from '@tanstack/react-query';
import { fetchPublicSettings } from '../../services/notesApi';

// Public, no prices. Cached for the session.
export function useNotesSettings() {
  const query = useQuery({
    queryKey: ['notes', 'settings'],
    queryFn: fetchPublicSettings,
    staleTime: 10 * 60 * 1000,
    select: (payload) => payload.settings,
  });
  return query.data || { whatsappNumber: '', supportText: '', verificationHours: 24, verificationTime: '', guaranteeText: '', maxPdfMb: 10, checkoutOpen: {} };
}