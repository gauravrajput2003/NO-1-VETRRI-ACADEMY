import { useEffect } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { ArrowRight, MessageCircle, UserRound } from 'lucide-react';
import academyLogo from '../../assets/academy-logo.png';
import { whatsappLink } from '../../services/notesApi';
import { useNotesSettings } from './useNotesSettings';
import { useNotesAuth } from './NotesAuthContext';
import './notes-store.css';

export const HELP_MESSAGE = 'Hi No.1 Vettri Academy, I need help with the notes store.';

export default function NotesShell({ title, children, minimal = false }) {
  const settings = useNotesSettings();
  const { student } = useNotesAuth();
  const help = whatsappLink(settings.whatsappNumber, HELP_MESSAGE);

  useEffect(() => {
    const previous = document.title;
    document.title = `${title || 'Board Notes'} | No.1 Vettri Academy`;
    return () => { document.title = previous; };
  }, [title]);

  return (
    <main className="ns-page">
      <header className="ns-header">
        <Link to="/notes" className="ns-brand" aria-label="No.1 Vettri Academy notes store">
          <img src={academyLogo} alt="" />
          <span>No.1 Vettri Academy<small>LEARN WITH CLARITY · SINCE 2003</small></span>
        </Link>
        <nav aria-label="Notes navigation">
          {!minimal && <a className="ns-nav-link" href="/notes#store">Notes</a>}
          {!minimal && <a className="ns-nav-link ns-hide-sm" href="/notes#how">How it works</a>}
          {!minimal && <a className="ns-nav-link ns-hide-sm" href="/notes#faq">FAQ</a>}
          <NavLink to="/notes/my" className="ns-header-cta"><UserRound size={17} /> <span>{student ? 'My Notes' : 'Log in'}</span></NavLink>
        </nav>
      </header>

      {children}

      <footer className="ns-footer">
        <Link to="/" className="ns-brand"><img src={academyLogo} alt="" /><span>No.1 Vettri Academy<small>LEARN WITH CLARITY · SINCE 2003</small></span></Link>
        <span>Board notes · Class 10 &amp; Class 12</span>
        {help && <a href={help} target="_blank" rel="noreferrer">WhatsApp us <ArrowRight size={16} /></a>}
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