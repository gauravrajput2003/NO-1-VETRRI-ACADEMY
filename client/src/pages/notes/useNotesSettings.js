import { useQuery } from '@tanstack/react-query';
import { fetchPublicSettings } from '../../services/notesApi';
import { NOTES_SUPPORT_NUMBER } from './notesConfig';

// Public, no prices. Cached for the session.
export function useNotesSettings() {
  const query = useQuery({
    queryKey: ['notes', 'settings'],
    queryFn: fetchPublicSettings,
    staleTime: 10 * 60 * 1000,
    select: (payload) => payload.settings,
  });
  const settings = query.data || { supportText: '', verificationHours: 24, verificationTime: '', guaranteeText: '', maxPdfMb: 10, checkoutOpen: {} };
  return { ...settings, whatsappNumber: settings.whatsappNumber || NOTES_SUPPORT_NUMBER };
}
