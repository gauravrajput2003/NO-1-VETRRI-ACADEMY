import { useEffect } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { MessageCircle, UserRound } from 'lucide-react';
import academyLogo from '../../assets/academy-logo.png';
import { whatsappLink } from '../../services/notesApi';
import { useNotesSettings } from './useNotesSettings';
import { useNotesAuth } from './NotesAuthContext';
import { COPY } from './notesCopy';
import './notes-store.css';

/**
 * Shared frame for every /notes page.
 *  - sample:    a published free sample note ({ id }) -> adds a "Free sample" nav link
 *  - stickyBar: the store page renders a mobile bottom bar; this makes room for it and hides the floating help button
 */
export default function NotesShell({ title, children, minimal = false, sample = null, stickyBar = false }) {
  const settings = useNotesSettings();
  const { student } = useNotesAuth();
  const help = whatsappLink(settings.whatsappNumber, COPY.whatsapp.help);

  useEffect(() => {
    const previous = document.title;
    document.title = `${title || 'Board Exam Notes'} | No.1 Vettri Academy`;
    return () => { document.title = previous; };
  }, [title]);

  return (
    <main className={`ns-page${stickyBar ? ' ns-has-sticky' : ''}`}>
      <header className="ns-header">
        <Link to="/notes" className="ns-brand" aria-label="No.1 Vettri Academy notes">
          <img src={academyLogo} alt="" />
          <span>No.1 Vettri Academy<small>{COPY.brand.tagline}</small></span>
        </Link>
        <nav aria-label="Notes">
          {!minimal && <a className="ns-nav-link ns-hide-sm" href="/notes#store">{COPY.nav.notes}</a>}
          {!minimal && sample && <Link className="ns-nav-link ns-nav-sample ns-hide-sm" to={`/notes/read/${sample.id}`}>{COPY.nav.sample}</Link>}
          {!minimal && <a className="ns-nav-link ns-hide-md" href="/notes#how">{COPY.nav.how}</a>}
          {!minimal && <a className="ns-nav-link ns-hide-md" href="/notes#faq">{COPY.nav.faq}</a>}
          <NavLink to="/notes/my" className="ns-header-cta"><UserRound size={17} /> <span>{student ? COPY.nav.myNotes : COPY.nav.login}</span></NavLink>
        </nav>
      </header>

      {children}

      <footer className="ns-footer">
        <Link to="/" className="ns-brand"><img src={academyLogo} alt="" /><span>No.1 Vettri Academy<small>{COPY.brand.tagline}</small></span></Link>
        <span>
          {COPY.footer.line}
          {help && <> · {COPY.footer.help} <a className="ns-footer-wa" href={help} target="_blank" rel="noreferrer">{COPY.footer.whatsapp}</a></>}
        </span>
      </footer>

      {help && (
        <a className="ns-wa-float" href={help} target="_blank" rel="noreferrer" aria-label={COPY.footer.floatingAria}>
          <MessageCircle size={24} aria-hidden="true" />
          <span>{COPY.footer.floating}</span>
        </a>
      )}
    </main>
  );
}
