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

function LoginForm() {
  const { login } = useNotesAuth();
  const settings = useNotesSettings();
  const [form, setForm] = useState({ phone: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const forgot = whatsappLink(settings.whatsappNumber, 'Hi No.1 Vettri Academy, I forgot my notes password. Please send me a temporary password.');
  const submit = async (event) => {
    event.preventDefault(); setError(''); setBusy(true);
    try { await login(form); } catch (cause) { setError(errorMessage(cause)); } finally { setBusy(false); }
  };
  return (
    <section className="ns-narrow">
      <h1>Log in to <em>My Notes</em></h1>
      <p className="ns-lead">Use the mobile number and password you created at checkout.</p>
      <form className="ns-form ns-panel" onSubmit={submit} noValidate>
        <label>Mobile number<input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} inputMode="tel" autoComplete="tel" required /></label>
        <label>Password<input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} autoComplete="current-password" required /></label>
        {error && <p className="ns-error" role="alert">{error}</p>}
        <button className="ns-button ns-button-primary" type="submit" disabled={busy}>{busy && <Loader2 className="ns-spin" size={18} />}Log in</button>
        <p className="ns-hint">
          Forgot your password? {forgot ? <a href={forgot} target="_blank" rel="noreferrer">Message us on WhatsApp</a> : 'Contact the academy'} and we will send a temporary one.
        </p>
      </form>
      <div className="ns-panel ns-new-here">
        <h2>New here?</h2>
        <p className="ns-hint">You do not need to sign up first. Pick your class, pay by UPI and your account is created in the same steps.</p>
        <Link className="ns-button ns-button-primary" to="/notes/checkout?class=10">Unlock Class 10 notes <ArrowRight size={18} /></Link>
        <Link className="ns-button ns-button-quiet" to="/notes/checkout?class=12">Unlock Class 12 notes <ArrowRight size={18} /></Link>
        <Link className="ns-text-button" to="/notes#store">Or browse the free samples first</Link>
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
      <h1>{forced ? 'Set a new ' : 'Change your '}<em>password</em></h1>
      {forced && <p className="ns-lead">You signed in with a temporary password. Choose your own to continue.</p>}
      <form className="ns-form ns-panel" onSubmit={submit} noValidate>
        <label>{forced ? 'Temporary password' : 'Current password'}<input type="password" value={form.currentPassword} onChange={(e) => setForm({ ...form, currentPassword: e.target.value })} autoComplete="current-password" required /></label>
        <label>New password<input type="password" value={form.newPassword} onChange={(e) => setForm({ ...form, newPassword: e.target.value })} autoComplete="new-password" minLength={6} required /></label>
        {error && <p className="ns-error" role="alert">{error}</p>}
        <button className="ns-button ns-button-primary" type="submit" disabled={busy}>{busy && <Loader2 className="ns-spin" size={18} />}Save password</button>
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
  const label = `Class ${order.classLevel}${order.classLevel === 10 ? ` · ${order.edition === 'cbse' ? 'CBSE' : 'Matriculation'}` : ''}`;
  const wa = whatsappLink(settings.whatsappNumber, `Hi No.1 Vettri Academy, I am checking on my order ${order.orderId} (${student?.phone}).`);

  const pick = async (event) => {
    const picked = event.target.files?.[0];
    event.target.value = '';
    if (!picked) return;
    setError('');
    try {
      const prepared = picked.type === 'application/pdf' ? picked : await compressImage(picked, { maxSide: 1600, quality: 0.7 });
      if (prepared.size > 5 * 1024 * 1024) throw new Error('That file is larger than 5MB.');
      setFile(prepared);
    } catch (cause) { setError(cause.message); }
  };
  const resubmit = async () => {
    if (!file) { setError('Choose a new screenshot first.'); return; }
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
        {order.status === 'PENDING' && <p>Payment received. We are verifying it and will unlock your notes soon. {wa && <a href={wa} target="_blank" rel="noreferrer">Ask on WhatsApp</a>}</p>}
        {order.status === 'APPROVED' && <p>Approved. Your notes are unlocked below.</p>}
        {order.status === 'REJECTED' && (
          <>
            <p><b>Not approved:</b> {order.rejectReason || 'Please upload a clearer screenshot.'}</p>
            <div className="ns-reupload">
              <label className="ns-file-button"><RefreshCw size={16} /> {file ? file.name : 'Re-upload screenshot'}<input type="file" accept="image/*,application/pdf" onChange={pick} /></label>
              <input className="ns-input-sm" value={utr} onChange={(e) => setUtr(e.target.value)} placeholder="UTR (optional)" maxLength={30} aria-label="UTR (optional)" />
              <button type="button" className="ns-button ns-button-primary ns-btn-sm" disabled={busy || !file} onClick={resubmit}>{busy ? <Loader2 className="ns-spin" size={16} /> : null}Send again</button>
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
  if (isError) return <div className="ns-empty" role="alert"><p>We could not load your notes.</p><button type="button" className="ns-button ns-button-primary" onClick={() => refetch()}>Try again</button></div>;
  if (!grouped.length) {
    return (
      <div className="ns-empty">
        <Lock size={32} aria-hidden="true" />
        <h3>No unlocked notes yet</h3>
        <p>Once your payment is approved, your notes will appear here, grouped by subject.</p>
        <Link className="ns-button ns-button-primary" to="/notes#store">Browse notes <ArrowRight size={18} /></Link>
      </div>
    );
  }
  return grouped.map(([subject, notes]) => (
    <section key={subject} className="ns-subject-group">
      <h3>{subject}</h3>
      <div className="ns-grid">
        {notes.map((note) => (
          <article key={note.id} className="ns-card">
            <div className="ns-card-cover">{note.coverUrl ? <img src={note.coverUrl} alt={`Cover of ${note.title}`} loading="lazy" decoding="async" /> : <div className="ns-card-cover-fallback" aria-hidden="true"><FileText size={42} /></div>}</div>
            <div className="ns-card-body">
              <span className="ns-card-meta">Class {note.classLevel}{note.edition !== 'both' ? ` · ${note.edition === 'cbse' ? 'CBSE' : 'Matriculation'}` : ''}</span>
              <h3>{note.title}</h3>
              <div className="ns-card-foot">{note.pageCount > 0 && <small>{note.pageCount} pages</small>}<Link className="ns-link-button" to={`/notes/read/${note.id}`}>Read <ArrowRight size={16} /></Link></div>
            </div>
          </article>
        ))}
      </div>
    </section>
  ));
}

export default function NotesAccount() {
  const { student, ready, logout } = useNotesAuth();
  const ordersQuery = useQuery({ queryKey: ['notes-private', 'orders', student?.id], queryFn: fetchMyOrders, enabled: Boolean(student) && !student?.mustChangePassword, staleTime: 30 * 1000 });

  if (!ready) return <NotesShell title="My Notes" minimal><div className="ns-narrow"><div className="ns-skeleton-block" /></div></NotesShell>;
  if (!student) return <NotesShell title="Log in" minimal><LoginForm /></NotesShell>;
  if (student.mustChangePassword) return <NotesShell title="Set a new password" minimal><ChangePasswordForm forced /></NotesShell>;

  const orders = ordersQuery.data?.orders || [];
  // Show the latest order per class/edition.
  const latest = Object.values(orders.reduce((acc, order) => { const key = `${order.classLevel}-${order.edition}`; if (!acc[key]) acc[key] = order; return acc; }, {}));

  return (
    <NotesShell title="My Notes" minimal>
      <section className="ns-account">
        <div className="ns-account-head">
          <div><span className="ns-eyebrow">MY NOTES</span><h1>Hello, <em>{student.name.split(' ')[0]}</em></h1></div>
          <button type="button" className="ns-button ns-button-quiet" onClick={logout}><LogOut size={17} /> Log out</button>
        </div>

        {ordersQuery.isLoading && <div className="ns-skeleton-block" aria-label="Loading orders" />}
        {latest.length > 0 && <div className="ns-orders" aria-label="Order status">{latest.map((order) => <OrderBanner key={order.id} order={order} />)}</div>}
        {ordersQuery.isSuccess && latest.length === 0 && (
          <div className="ns-orders"><article className="ns-order"><div className="ns-order-icon"><BookOpen size={26} /></div><div className="ns-order-main"><strong>No orders yet</strong><p>Pick your class and unlock the notes. <Link to="/notes#store">Browse notes</Link></p></div></article></div>
        )}

        <h2 className="ns-subtitle">Unlocked library</h2>
        <Library />

        <details className="ns-password-box">
          <summary>Change password</summary>
          <ChangePasswordInline />
        </details>
        <p className="ns-hint"><MessageCircle size={14} aria-hidden="true" /> Notes are linked to your account. Please do not share your login.</p>
      </section>
    </NotesShell>
  );
}

function ChangePasswordInline() {
  const { applySession } = useNotesAuth();
  const [form, setForm] = useState({ currentPassword: '', newPassword: '' });
  const [msg, setMsg] = useState({ type: '', text: '' });
  const [busy, setBusy] = useState(false);
  const submit = async (event) => {
    event.preventDefault(); setBusy(true); setMsg({ type: '', text: '' });
    try { applySession(await changeNotePassword(form)); setForm({ currentPassword: '', newPassword: '' }); setMsg({ type: 'ok', text: 'Password updated.' }); } catch (cause) { setMsg({ type: 'err', text: errorMessage(cause) }); } finally { setBusy(false); }
  };
  return (
    <form className="ns-form" onSubmit={submit} noValidate>
      <label>Current password<input type="password" value={form.currentPassword} onChange={(e) => setForm({ ...form, currentPassword: e.target.value })} autoComplete="current-password" required /></label>
      <label>New password<input type="password" value={form.newPassword} onChange={(e) => setForm({ ...form, newPassword: e.target.value })} autoComplete="new-password" minLength={6} required /></label>
      {msg.text && <p className={msg.type === 'ok' ? 'ns-ok' : 'ns-error'} role={msg.type === 'ok' ? 'status' : 'alert'}>{msg.text}</p>}
      <button className="ns-button ns-button-primary" type="submit" disabled={busy}>{busy && <Loader2 className="ns-spin" size={16} />}Update password</button>
    </form>
  );
}
