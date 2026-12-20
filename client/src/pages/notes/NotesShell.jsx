import { useEffect, useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { Menu, MessageCircle, UserRound, X } from 'lucide-react';
import academyLogo from './academy-logo-96.webp';
import { whatsappLink } from '../../services/notesApi';
import { useNotesSettings } from './useNotesSettings';
import { useNotesAuth } from './NotesAuthContext';
import BuyButton, { checkoutPath } from './BuyButton';
import SampleLink from './SampleLink';
import { SAMPLE_FILES } from './notesConfig';
import { COPY } from './notesCopy';
import './notes-store.css';

const BAR_KEY = 'ns-announce-closed';
const readClosed = () => { try { return sessionStorage.getItem(BAR_KEY) === '1'; } catch { return false; } };

/**
 * Shared frame for every /notes page.
 *  - announce:  the slim bar above the header (store page only; can be closed for the session).
 *               It leads with buying; "Try free sample" stays one tap away. The whole bar goes to checkout.
 *  - stickyBar: the store page renders a mobile bottom bar; this makes room for it and hides the floating help button.
 * Gold is used for the buy button only. The sample is a plain outlined / text link.
 */
export default function NotesShell({ title, children, minimal = false, stickyBar = false, announce = false }) {
  const settings = useNotesSettings();
  const { student } = useNotesAuth();
  const help = whatsappLink(settings.whatsappNumber, COPY.whatsapp.help);
  const [closed, setClosed] = useState(readClosed);
  const [menuOpen, setMenuOpen] = useState(false);
  const sample = SAMPLE_FILES.cbse;
  const account = student ? COPY.nav.myNotes : COPY.nav.login;

  useEffect(() => {
    const previous = document.title;
    document.title = `${title || 'Class 10 Maths E-book'} | No.1 Vettri Academy`;
    return () => { document.title = previous; };
  }, [title]);

  const close = () => { try { sessionStorage.setItem(BAR_KEY, '1'); } catch { /* private mode */ } setClosed(true); };

  return (
    <main className={`ns-page${stickyBar ? ' ns-has-sticky' : ''}`}>
      <div className="ns-top">
        {announce && !closed && (
          <div className="ns-announce" role="region" aria-label={COPY.buy.label}>
            <span className="ns-announce-text">{COPY.announce.text(sample.pages)}</span>
            <Link to={checkoutPath()} className="ns-announce-buy">{COPY.buy.label}</Link>
            <SampleLink source="bar" className="ns-announce-sample">{COPY.announce.sample}</SampleLink>
            <button type="button" className="ns-announce-close" onClick={close} aria-label={COPY.announce.dismiss}><X size={18} /></button>
          </div>
        )}
        <header className="ns-header">
          <Link to="/notes" className="ns-brand" aria-label="No.1 Vettri Academy">
            <img src={academyLogo} alt="" width="46" height="46" />
            <span>No.1 Vettri Academy<small>{COPY.brand.tagline}</small></span>
          </Link>
          <nav aria-label="Notes">
            {!minimal && <a className="ns-nav-link ns-hide-sm" href="/notes#store">{COPY.nav.notes}</a>}
            {!minimal && <a className="ns-nav-link ns-hide-md" href="/notes#how">{COPY.nav.how}</a>}
            {!minimal && <a className="ns-nav-link ns-hide-md" href="/notes#faq">{COPY.nav.faq}</a>}
            {!minimal && <SampleLink source="header" className="ns-nav-link ns-sample-link ns-hide-sm">{COPY.hero.sample}</SampleLink>}
            {!minimal && <BuyButton compact className="ns-header-buy" />}
            <NavLink to="/notes/my" className={`ns-header-cta${minimal ? '' : ' ns-login-desktop'}`}><UserRound size={17} /> <span>{account}</span></NavLink>
            {!minimal && (
              <button type="button" className="ns-menu-toggle" aria-expanded={menuOpen} aria-controls="ns-menu" aria-label="Menu" onClick={() => setMenuOpen((v) => !v)}>
                {menuOpen ? <X size={22} /> : <Menu size={22} />}
              </button>
            )}
          </nav>
          {!minimal && (
            <div id="ns-menu" className={`ns-menu${menuOpen ? ' is-open' : ''}`}>
              <SampleLink source="header" onClick={() => setMenuOpen(false)}>{COPY.hero.sample}</SampleLink>
              <a href="/notes#store" onClick={() => setMenuOpen(false)}>{COPY.nav.notes}</a>
              <a href="/notes#how" onClick={() => setMenuOpen(false)}>{COPY.nav.how}</a>
              <a href="/notes#faq" onClick={() => setMenuOpen(false)}>{COPY.nav.faq}</a>
              <Link to="/notes/my" onClick={() => setMenuOpen(false)}><UserRound size={18} /> {account}</Link>
            </div>
          )}
        </header>
      </div>

      {children}

      <footer className="ns-footer">
        <Link to="/" className="ns-brand"><img src={academyLogo} alt="" width="46" height="46" /><span>No.1 Vettri Academy<small>{COPY.brand.tagline}</small></span></Link>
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
