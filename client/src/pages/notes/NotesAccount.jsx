import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, BookOpen, CheckCircle2, Clock3, FileText, Loader2, Lock, LogOut, MessageCircle, RefreshCw, XCircle } from 'lucide-react';
import {
  changeNotePassword, errorMessage, fetchLibrary, fetchMyOrders, resubmitOrder, whatsappLink,
} from '../../services/notesApi';
import { compressImage } from '../../utils/imageCompress';
import NotesShell from './NotesShell';
import { useNotesAuth } from './NotesAuthContext';
import { useNotesSettings } from './useNotesSettings';
import { COPY, boardName, ebookTitle } from './notesCopy';
import BuyButton from './BuyButton';
import { CLASS_12_ENABLED } from './notesConfig';

const A = COPY.account;

function LoginForm() {
  const { login } = useNotesAuth();
  const settings = useNotesSettings();
  const [form, setForm] = useState({ phone: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const forgot = whatsappLink(settings.whatsappNumber, COPY.whatsapp.forgot);
  const submit = async (event) => {
    event.preventDefault(); setError(''); setBusy(true);
    try { await login(form); } catch (cause) { setError(errorMessage(cause)); } finally { setBusy(false); }
  };
  return (
    <section className="ns-narrow">
      <h1>{A.loginTitleStart} <em>{A.loginTitleAccent}</em></h1>
      <p className="ns-lead">{A.loginLead}</p>
      <form className="ns-form ns-panel" onSubmit={submit} noValidate>
        <label>{A.mobile}<input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} inputMode="tel" autoComplete="tel" required /></label>
        <label>{A.password}<input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} autoComplete="current-password" required /></label>
        {error && <p className="ns-error" role="alert">{error}</p>}
        <button className="ns-button ns-button-primary" type="submit" disabled={busy}>{busy && <Loader2 className="ns-spin" size={18} />}{A.login}</button>
        <p className="ns-hint">
          {A.forgot} {forgot ? <a href={forgot} target="_blank" rel="noreferrer">{A.forgotLink}</a> : A.forgotNoNumber} {A.forgotEnd}
        </p>
      </form>
      <div className="ns-panel ns-new-here">
        <h2>{A.newHereTitle}</h2>
        <p className="ns-hint">{A.newHereText}</p>
        <BuyButton />
        {CLASS_12_ENABLED && <BuyButton classLevel={12} />}
        <Link className="ns-text-button" to="/notes#store">{A.browse}</Link>
      </div>
    </section>
  );
}

function ChangePasswordForm({ forced }) {
  const { applySession } = useNotesAuth();
  const [form, setForm] = useState({ currentPassword: '', newPassword: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (event) => {
    event.preventDefault(); setError(''); setBusy(true);
    try { applySession(await changeNotePassword(form)); } catch (cause) { setError(errorMessage(cause)); } finally { setBusy(false); }
  };
  return (
    <section className="ns-narrow">
      <h1>{forced ? A.forcedStart : A.changeStart} <em>{A.passwordAccent}</em></h1>
      {forced && <p className="ns-lead">{A.forcedLead}</p>}
      <form className="ns-form ns-panel" onSubmit={submit} noValidate>
        <label>{forced ? A.tempPassword : A.currentPassword}<input type="password" value={form.currentPassword} onChange={(e) => setForm({ ...form, currentPassword: e.target.value })} autoComplete="current-password" required /></label>
        <label>{A.newPassword}<input type="password" value={form.newPassword} onChange={(e) => setForm({ ...form, newPassword: e.target.value })} autoComplete="new-password" minLength={6} required /></label>
        {error && <p className="ns-error" role="alert">{error}</p>}
        <button className="ns-button ns-button-primary" type="submit" disabled={busy}>{busy && <Loader2 className="ns-spin" size={18} />}{A.savePassword}</button>
      </form>
    </section>
  );
}

function OrderBanner({ order }) {
  const { student } = useNotesAuth();
  const settings = useNotesSettings();
  const queryClient = useQueryClient();
  const [file, setFile] = useState(null);
  const [utr, setUtr] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const label = ebookTitle(order.classLevel, order.edition) || A.orderClass(order.classLevel, boardName(order.classLevel, order.edition));
  const wa = whatsappLink(settings.whatsappNumber, COPY.whatsapp.order(order.orderId, student?.phone));

  const pick = async (event) => {
    const picked = event.target.files?.[0];
    event.target.value = '';
    if (!picked) return;
    setError('');
    try {
      const prepared = picked.type === 'application/pdf' ? picked : await compressImage(picked, { maxSide: 1600, quality: 0.7 });
      if (prepared.size > 5 * 1024 * 1024) throw new Error(A.errFileSize);
      setFile(prepared);
    } catch (cause) { setError(cause.message); }
  };
  const resubmit = async () => {
    if (!file) { setError(A.errNeedFile); return; }
    setBusy(true); setError('');
    try {
      const form = new FormData();
      if (utr.trim()) form.append('utr', utr.trim());
      form.append('screenshot', file, file.name);
      await resubmitOrder(order.id, form);
      setFile(null);
      queryClient.invalidateQueries({ queryKey: ['notes-private'] });
    } catch (cause) { setError(errorMessage(cause)); } finally { setBusy(false); }
  };

  return (
    <article className={`ns-order ns-order-${order.status.toLowerCase()}`}>
      <div className="ns-order-icon" aria-hidden="true">
        {order.status === 'APPROVED' ? <CheckCircle2 size={26} /> : order.status === 'REJECTED' ? <XCircle size={26} /> : <Clock3 size={26} />}
      </div>
      <div className="ns-order-main">
        <strong>{label} <span className="ns-order-id-sm">{order.orderId}</span></strong>
        {order.status === 'PENDING' && <p>{A.pending} {wa && <a href={wa} target="_blank" rel="noreferrer">{A.askWhatsapp}</a>}</p>}
        {order.status === 'APPROVED' && (
          <>
            <p>{A.approved}</p>
            <button type="button" className="ns-button ns-button-primary ns-btn-sm" onClick={() => document.getElementById('library')?.scrollIntoView({ behavior: 'smooth' })}>{A.openEbook} <ArrowRight size={16} /></button>
          </>
        )}
        {order.status === 'REJECTED' && (
          <>
            <p><b>{A.rejected}</b> {order.rejectReason || A.rejectedDefault}</p>
            <div className="ns-reupload">
              <label className="ns-file-button"><RefreshCw size={16} /> {file ? file.name : A.reupload}<input type="file" accept="image/*,application/pdf" onChange={pick} /></label>
              <input className="ns-input-sm" value={utr} onChange={(e) => setUtr(e.target.value)} placeholder={A.utrShort} maxLength={30} aria-label={A.utrShort} />
              <button type="button" className="ns-button ns-button-primary ns-btn-sm" disabled={busy || !file} onClick={resubmit}>{busy ? <Loader2 className="ns-spin" size={16} /> : null}{A.sendAgain}</button>
            </div>
            {error && <p className="ns-error" role="alert">{error}</p>}
          </>
        )}
      </div>
    </article>
  );
}

function Library() {
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['notes-private', 'library'], queryFn: fetchLibrary, staleTime: 60 * 1000 });
  const grouped = useMemo(() => {
    const map = {};
    (data?.notes || []).forEach((note) => { (map[note.subject] ||= []).push(note); });
    return Object.entries(map);
  }, [data]);

  if (isLoading) return <div className="ns-grid">{Array.from({ length: 3 }, (_, i) => <div key={i} className="ns-card ns-skeleton"><div className="ns-card-cover" /><div className="ns-card-body"><i /><i className="short" /></div></div>)}</div>;
  if (isError) return <div className="ns-empty" role="alert"><p>{A.libraryError}</p><button type="button" className="ns-button ns-button-primary" onClick={() => refetch()}>{COPY.store.tryAgain}</button></div>;
  if (!grouped.length) {
    return (
      <div className="ns-empty">
        <Lock size={32} aria-hidden="true" />
        <h3>{A.libraryEmptyTitle}</h3>
        <p>{A.libraryEmptyText}</p>
        <Link className="ns-button ns-button-primary" to="/notes#store">{A.browseNotes} <ArrowRight size={18} /></Link>
      </div>
    );
  }
  return grouped.map(([subject, notes]) => (
    <section key={subject} className="ns-subject-group">
      <h3>{subject}</h3>
      <div className="ns-grid">
        {notes.map((note) => (
          <article key={note.id} className="ns-card">
            <div className="ns-card-cover">{note.coverUrl ? <img src={note.coverUrl} alt={COPY.store.cover(note.title)} loading="lazy" decoding="async" /> : <div className="ns-card-cover-fallback" aria-hidden="true"><FileText size={42} /></div>}</div>
            <div className="ns-card-body">
              <span className="ns-card-meta">{A.orderClass(note.classLevel, note.edition !== 'both' ? COPY.store.boardNames[note.edition] : '')}</span>
              <h3>{note.title}</h3>
              <div className="ns-card-foot">{note.pageCount > 0 && <small>{COPY.store.pages(note.pageCount)}</small>}<Link className="ns-link-button" to={`/notes/read/${note.id}`}>{A.read} <ArrowRight size={16} /></Link></div>
            </div>
          </article>
        ))}
      </div>
    </section>
  ));
}

function ChangePasswordInline() {
  const { applySession } = useNotesAuth();
  const [form, setForm] = useState({ currentPassword: '', newPassword: '' });
  const [msg, setMsg] = useState({ type: '', text: '' });
  const [busy, setBusy] = useState(false);
  const submit = async (event) => {
    event.preventDefault(); setBusy(true); setMsg({ type: '', text: '' });
    try { applySession(await changeNotePassword(form)); setForm({ currentPassword: '', newPassword: '' }); setMsg({ type: 'ok', text: A.passwordUpdated }); } catch (cause) { setMsg({ type: 'err', text: errorMessage(cause) }); } finally { setBusy(false); }
  };
  return (
    <form className="ns-form" onSubmit={submit} noValidate>
      <label>{A.currentPassword}<input type="password" value={form.currentPassword} onChange={(e) => setForm({ ...form, currentPassword: e.target.value })} autoComplete="current-password" required /></label>
      <label>{A.newPassword}<input type="password" value={form.newPassword} onChange={(e) => setForm({ ...form, newPassword: e.target.value })} autoComplete="new-password" minLength={6} required /></label>
      {msg.text && <p className={msg.type === 'ok' ? 'ns-ok' : 'ns-error'} role={msg.type === 'ok' ? 'status' : 'alert'}>{msg.text}</p>}
      <button className="ns-button ns-button-primary" type="submit" disabled={busy}>{busy && <Loader2 className="ns-spin" size={16} />}{A.updatePassword}</button>
    </form>
  );
}

export default function NotesAccount() {
  const { student, ready, logout } = useNotesAuth();
  const ordersQuery = useQuery({ queryKey: ['notes-private', 'orders', student?.id], queryFn: fetchMyOrders, enabled: Boolean(student) && !student?.mustChangePassword, staleTime: 30 * 1000 });

  if (!ready) return <NotesShell title={A.loadingTab} minimal><div className="ns-narrow"><div className="ns-skeleton-block" /></div></NotesShell>;
  if (!student) return <NotesShell title={A.loginTab} minimal><LoginForm /></NotesShell>;
  if (student.mustChangePassword) return <NotesShell title={A.passwordTab} minimal><ChangePasswordForm forced /></NotesShell>;

  const orders = ordersQuery.data?.orders || [];
  // Show the latest order per class and board.
  const latest = Object.values(orders.reduce((acc, order) => { const key = `${order.classLevel}-${order.edition}`; if (!acc[key]) acc[key] = order; return acc; }, {}));

  return (
    <NotesShell title={A.loadingTab} minimal>
      <section className="ns-account">
        <div className="ns-account-head">
          <div><span className="ns-eyebrow">{A.eyebrow}</span><h1>{A.hello} <em>{student.name.split(' ')[0]}</em></h1></div>
          <button type="button" className="ns-button ns-button-quiet" onClick={logout}><LogOut size={17} /> {A.logout}</button>
        </div>

        {ordersQuery.isLoading && <div className="ns-skeleton-block" aria-label={A.loadingOrders} />}
        {latest.length > 0 && <div className="ns-orders" aria-label={A.ordersAria}>{latest.map((order) => <OrderBanner key={order.id} order={order} />)}</div>}
        {ordersQuery.isSuccess && latest.length === 0 && (
          <div className="ns-orders"><article className="ns-order"><div className="ns-order-icon"><BookOpen size={26} /></div><div className="ns-order-main"><strong>{A.noOrdersTitle}</strong><p>{A.noOrdersText} <Link to="/notes#store">{A.browseNotes}</Link></p></div></article></div>
        )}

        <h2 className="ns-subtitle" id="library">{A.libraryTitle}</h2>
        <Library />

        <details className="ns-password-box">
          <summary>{A.changePassword}</summary>
          <ChangePasswordInline />
        </details>
        <p className="ns-hint"><MessageCircle size={14} aria-hidden="true" /> {A.shareNote}</p>
      </section>
    </NotesShell>
  );
}
