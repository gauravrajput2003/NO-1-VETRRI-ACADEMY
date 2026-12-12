import { useEffect } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { MessageCircle, UserRound } from 'lucide-react';
import academyLogo from '../../assets/academy-logo.png';
import { whatsappLink } from '../../services/notesApi';
import { useNotesSettings } from './useNotesSettings';
import { useNotesAuth } from './NotesAuthContext';
import './notes-store.css';

export const HELP_MESSAGE = 'Hi No.1 Vettri Academy, I need help with the notes store.';

/**
 * Shared frame for every /notes page.
 *  - sample:    a published free sample note ({ id }) -> adds a "Free sample" nav link
 *  - stickyBar: the store page renders a mobile bottom bar; this makes room for it and hides the floating help button
 */
export default function NotesShell({ title, children, minimal = false, sample = null, stickyBar = false }) {
  const settings = useNotesSettings();
  const { student } = useNotesAuth();
  const help = whatsappLink(settings.whatsappNumber, HELP_MESSAGE);

  useEffect(() => {
    const previous = document.title;
    document.title = `${title || 'Board Notes'} | No.1 Vettri Academy`;
    return () => { document.title = previous; };
  }, [title]);

  return (
    <main className={`ns-page${stickyBar ? ' ns-has-sticky' : ''}`}>
      <header className="ns-header">
        <Link to="/notes" className="ns-brand" aria-label="No.1 Vettri Academy notes store">
          <img src={academyLogo} alt="" />
          <span>No.1 Vettri Academy<small>LEARN WITH CLARITY · SINCE 2003</small></span>
        </Link>
        <nav aria-label="Notes navigation">
          {!minimal && <a className="ns-nav-link ns-hide-sm" href="/notes#store">Notes</a>}
          {!minimal && sample && <Link className="ns-nav-link ns-nav-sample ns-hide-sm" to={`/notes/read/${sample.id}`}>Free sample</Link>}
          {!minimal && <a className="ns-nav-link ns-hide-md" href="/notes#how">How it works</a>}
          {!minimal && <a className="ns-nav-link ns-hide-md" href="/notes#faq">FAQ</a>}
          <NavLink to="/notes/my" className="ns-header-cta"><UserRound size={17} /> <span>{student ? 'My Notes' : 'Log in'}</span></NavLink>
        </nav>
      </header>

      {children}

      <footer className="ns-footer">
        <Link to="/" className="ns-brand"><img src={academyLogo} alt="" /><span>No.1 Vettri Academy<small>LEARN WITH CLARITY · SINCE 2003</small></span></Link>
        <span>
          Learn with clarity · Since 2003
          {help && <> · Need help? <a className="ns-footer-wa" href={help} target="_blank" rel="noreferrer">WhatsApp us</a></>}
        </span>
      </footer>

      {help && (
        <a className="ns-wa-float" href={help} target="_blank" rel="noreferrer" aria-label="Chat with us on WhatsApp">
          <MessageCircle size={24} aria-hidden="true" />
          <span>Need help?</span>
        </a>
      )}
    </main>
  );
}
