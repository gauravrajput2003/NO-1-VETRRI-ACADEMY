import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import {
  ArrowLeft, ArrowRight, Check, CheckCircle2, Copy, ImagePlus, Loader2, MessageCircle, Smartphone, X,
} from 'lucide-react';
import { errorMessage, fetchCheckoutInfo, submitOrder, whatsappLink } from '../../services/notesApi';
import { compressImage, formatBytes } from '../../utils/imageCompress';
import NotesShell from './NotesShell';
import { useNotesAuth } from './NotesAuthContext';
import { useNotesSettings } from './useNotesSettings';

const STEPS = ['Choose class', 'Pay via QR', 'Upload screenshot', 'Done'];
const MAX_UPLOAD = 5 * 1024 * 1024;

function Stepper({ step }) {
  return (
    <ol className="ns-stepper" aria-label="Checkout progress">
      {STEPS.map((label, index) => {
        const n = index + 1;
        const state = n < step ? 'done' : n === step ? 'current' : '';
        return <li key={label} className={state} aria-current={n === step ? 'step' : undefined}><span>{n < step ? <Check size={14} /> : n}</span>{label}</li>;
      })}
    </ol>
  );
}

function AccountForm({ onReady }) {
  const { student, login, register, logout } = useNotesAuth();
  const [mode, setMode] = useState('register');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({ name: '', phone: '', email: '', password: '' });
  const set = (key) => (event) => setForm((f) => ({ ...f, [key]: event.target.value }));

  if (student) {
    return (
      <div className="ns-account-ok">
        <CheckCircle2 size={20} aria-hidden="true" />
        <div><strong>{student.name}</strong><span>Signed in with {student.phone}</span></div>
        <button type="button" className="ns-text-button" onClick={logout}>Not you?</button>
      </div>
    );
  }

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (mode === 'register') await register({ name: form.name, phone: form.phone, email: form.email, password: form.password });
      else await login({ phone: form.phone, password: form.password });
      onReady?.();
    } catch (cause) {
      const message = errorMessage(cause);
      setError(message);
      if (cause.response?.data?.code === 'PHONE_EXISTS') setMode('login');
    } finally { setBusy(false); }
  };

  return (
    <form className="ns-form" onSubmit={submit} noValidate>
      <div className="ns-segment" role="tablist" aria-label="Account">
        <button type="button" role="tab" aria-selected={mode === 'register'} className={mode === 'register' ? 'is-active' : ''} onClick={() => setMode('register')}>New here</button>
        <button type="button" role="tab" aria-selected={mode === 'login'} className={mode === 'login' ? 'is-active' : ''} onClick={() => setMode('login')}>I have an account</button>
      </div>
      {mode === 'register' && (
        <label>Your name<input value={form.name} onChange={set('name')} autoComplete="name" required minLength={2} placeholder="Student name" /></label>
      )}
      <label>WhatsApp / mobile number<input value={form.phone} onChange={set('phone')} inputMode="tel" autoComplete="tel" required placeholder="10-digit number" /></label>
      {mode === 'register' && (
        <label>Email <small>(optional)</small><input type="email" value={form.email} onChange={set('email')} autoComplete="email" placeholder="you@example.com" /></label>
      )}
      <label>{mode === 'register' ? 'Create a password' : 'Password'}<input type="password" value={form.password} onChange={set('password')} autoComplete={mode === 'register' ? 'new-password' : 'current-password'} required minLength={6} placeholder="At least 6 characters" /></label>
      <p className="ns-hint">{mode === 'register' ? 'This password lets you read your notes later on any phone.' : 'Forgot your password? Message us on WhatsApp and we will send a temporary one.'}</p>
      {error && <p className="ns-error" role="alert">{error}</p>}
      <button className="ns-button ns-button-primary" type="submit" disabled={busy}>{busy ? <Loader2 className="ns-spin" size={18} /> : null}{mode === 'register' ? 'Create account & continue' : 'Log in & continue'}</button>
    </form>
  );
}

export default function NotesCheckout() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const settings = useNotesSettings();
  const { student, ready } = useNotesAuth();

  const [classLevel, setClassLevel] = useState(params.get('class') === '12' ? 12 : 10);
  const [edition, setEdition] = useState(['cbse', 'matric'].includes(params.get('edition')) ? params.get('edition') : '');
  const [step, setStep] = useState(1);
  const [copied, setCopied] = useState(false);
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState('');
  const [utr, setUtr] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [done, setDone] = useState(null);

  useEffect(() => { if (student?.mustChangePassword) navigate('/notes/my', { replace: true }); }, [student, navigate]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const needsEdition = classLevel === 10;
  const canContinue = !needsEdition || Boolean(edition);

  // The amount, UPI ID and QR are only ever fetched here, for a logged-in student.
  const infoQuery = useQuery({
    queryKey: ['notes-private', 'checkout', classLevel, student?.id],
    queryFn: () => fetchCheckoutInfo(classLevel),
    enabled: step >= 2 && Boolean(student) && !student?.mustChangePassword,
    staleTime: 0,
    refetchOnWindowFocus: false,
  });
  const info = infoQuery.data;
  const wa = whatsappLink(info?.whatsappNumber || settings.whatsappNumber,
    `Hi No.1 Vettri Academy, I would like to know the price of the Class ${classLevel} notes.`);

  const alreadyOwned = useMemo(() => {
    const owned = info?.ownedEditions || [];
    return owned.includes('both') || (classLevel === 12 && owned.length > 0) || (edition && owned.includes(edition));
  }, [info, classLevel, edition]);

  const goToPay = () => { if (canContinue) setStep(2); };

  const copyUpi = async () => {
    try { await navigator.clipboard.writeText(info.upiId); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { toast.error('Could not copy. Please copy the UPI ID manually.'); }
  };

  const chooseFile = async (event) => {
    const picked = event.target.files?.[0];
    event.target.value = '';
    if (!picked) return;
    setError('');
    try {
      if (!picked.type.startsWith('image/') && picked.type !== 'application/pdf') throw new Error('Please choose an image (JPG, PNG) or a PDF.');
      const prepared = picked.type === 'application/pdf' ? picked : await compressImage(picked, { maxSide: 1600, quality: 0.7 });
      if (prepared.size > MAX_UPLOAD) throw new Error('That file is larger than 5MB. Please choose a smaller screenshot.');
      setFile(prepared);
      setPreview((old) => { if (old) URL.revokeObjectURL(old); return prepared.type.startsWith('image/') ? URL.createObjectURL(prepared) : ''; });
    } catch (cause) { setFile(null); setPreview(''); setError(cause.message); }
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!file) { setError('Upload your payment screenshot to continue.'); return; }
    setBusy(true); setError(''); setProgress(0);
    try {
      const form = new FormData();
      form.append('classLevel', String(classLevel));
      form.append('edition', classLevel === 12 ? 'both' : edition);
      if (utr.trim()) form.append('utr', utr.trim());
      form.append('screenshot', file, file.name);
      const result = await submitOrder(form, (e) => e.total && setProgress(Math.round((e.loaded / e.total) * 100)));
      setDone(result);
      setStep(4);
      queryClient.invalidateQueries({ queryKey: ['notes-private'] });
    } catch (cause) {
      setError(errorMessage(cause));
      if (cause.response?.data?.code === 'ORDER_PENDING') setStep(2);
    } finally { setBusy(false); }
  };

  const doneWa = done && whatsappLink(settings.whatsappNumber,
    `Hi No.1 Vettri Academy, I have paid for the Class ${classLevel} notes. My Order ID is ${done.order.orderId} (name: ${student?.name}, phone: ${student?.phone}). Please verify my payment.`);

  return (
    <NotesShell title="Unlock notes" minimal>
      <section className="ns-checkout">
        <Link to="/notes#store" className="ns-back"><ArrowLeft size={16} /> Back to notes</Link>
        <h1>Unlock <em>Class {classLevel}</em> notes</h1>
        <Stepper step={step} />

        {step === 1 && (
          <div className="ns-panel">
            <h2>1. Choose your class</h2>
            <div className="ns-choice-row" role="radiogroup" aria-label="Class">
              {[10, 12].map((level) => (
                <button key={level} type="button" role="radio" aria-checked={classLevel === level} className={classLevel === level ? 'is-active' : ''} onClick={() => { setClassLevel(level); if (level === 12) setEdition(''); }}>
                  <strong>Class {level}</strong><span>All subjects</span>
                </button>
              ))}
            </div>
            {needsEdition && (
              <>
                <h3>Edition</h3>
                <div className="ns-choice-row" role="radiogroup" aria-label="Edition">
                  {[['cbse', 'CBSE'], ['matric', 'Matriculation']].map(([id, label]) => (
                    <button key={id} type="button" role="radio" aria-checked={edition === id} className={edition === id ? 'is-active' : ''} onClick={() => setEdition(id)}>
                      <strong>{label}</strong><span>Class 10 · {label} notes</span>
                    </button>
                  ))}
                </div>
                {!edition && <p className="ns-hint">Choose the board your school follows.</p>}
              </>
            )}
            <h3>Your details</h3>
            {ready ? <AccountForm onReady={goToPay} /> : <div className="ns-skeleton-line" />}
            {student && <button type="button" className="ns-button ns-button-primary" disabled={!canContinue} onClick={goToPay}>Continue to payment <ArrowRight size={18} /></button>}
          </div>
        )}

        {step === 2 && (
          <div className="ns-panel">
            <h2>2. Pay via UPI</h2>
            {infoQuery.isLoading && <div className="ns-skeleton-block" role="status" aria-label="Loading payment details" />}
            {infoQuery.isError && <p className="ns-error" role="alert">{errorMessage(infoQuery.error)} <button type="button" className="ns-text-button" onClick={() => infoQuery.refetch()}>Retry</button></p>}
            {info && !info.priceSet && (
              <div className="ns-callout">
                <MessageCircle size={26} aria-hidden="true" />
                <h3>Contact us on WhatsApp for pricing</h3>
                <p>Online payment for Class {classLevel} notes is not open yet. Message us and we will share the price and help you right away.</p>
                {wa && <a className="ns-button ns-button-primary" href={wa} target="_blank" rel="noreferrer"><MessageCircle size={18} /> Contact us on WhatsApp</a>}
              </div>
            )}
            {info?.priceSet && info.pendingOrderId && (
              <div className="ns-callout">
                <h3>Your payment is already being verified</h3>
                <p>Order {info.pendingOrderId} is waiting for review. You will see the result under “My Notes”.</p>
                <Link className="ns-button ns-button-primary" to="/notes/my">Check status</Link>
              </div>
            )}
            {info?.priceSet && !info.pendingOrderId && alreadyOwned && (
              <div className="ns-callout">
                <h3>You already have these notes</h3>
                <Link className="ns-button ns-button-primary" to="/notes/my">Open My Notes</Link>
              </div>
            )}
            {info?.priceSet && !info.pendingOrderId && !alreadyOwned && (
              <div className="ns-pay">
                <div className="ns-pay-amount"><span>Amount to pay</span><strong>₹{info.amount}</strong><small>Class {classLevel}{classLevel === 10 ? ` · ${edition === 'cbse' ? 'CBSE' : 'Matriculation'}` : ''} · all subjects</small></div>
                <div className="ns-pay-qr">
                  {info.qrImageUrl ? <img src={info.qrImageUrl} alt="UPI payment QR code for No.1 Vettri Academy" /> : <p className="ns-hint">QR code not set. Use the UPI ID below.</p>}
                  <small>Scan with any UPI app</small>
                </div>
                <div className="ns-pay-details">
                  {info.upiLink && <a className="ns-button ns-button-primary ns-upi-open" href={info.upiLink}><Smartphone size={18} /> Open in UPI app</a>}
                  {info.upiId && (
                    <div className="ns-upi-id"><span>UPI ID</span><code>{info.upiId}</code><button type="button" onClick={copyUpi} aria-label="Copy UPI ID">{copied ? <Check size={16} /> : <Copy size={16} />}{copied ? 'Copied' : 'Copy'}</button></div>
                  )}
                  {info.payeeName && <p className="ns-hint">Payee name: <b>{info.payeeName}</b></p>}
                  <ol className="ns-pay-steps"><li>Pay exactly <b>₹{info.amount}</b>.</li><li>Take a screenshot of the success screen.</li><li>Come back here and upload it in the next step.</li></ol>
                </div>
                <div className="ns-actions"><button type="button" className="ns-button ns-button-quiet" onClick={() => setStep(1)}><ArrowLeft size={17} /> Back</button><button type="button" className="ns-button ns-button-primary" onClick={() => setStep(3)}>I have paid, upload screenshot <ArrowRight size={18} /></button></div>
              </div>
            )}
          </div>
        )}

        {step === 3 && (
          <form className="ns-panel ns-form" onSubmit={submit} noValidate>
            <h2>3. Upload your payment screenshot</h2>
            <label className={`ns-dropzone${file ? ' has-file' : ''}`}>
              <input type="file" accept="image/*,application/pdf" onChange={chooseFile} aria-label="Payment screenshot" />
              {preview ? <img src={preview} alt="Preview of your payment screenshot" /> : <ImagePlus size={34} aria-hidden="true" />}
              <span>{file ? `${file.name} · ${formatBytes(file.size)}` : 'Tap to choose a screenshot (image or PDF, max 5MB)'}</span>
            </label>
            {file && <button type="button" className="ns-text-button" onClick={() => { setFile(null); setPreview(''); }}><X size={14} /> Remove</button>}
            <label>UPI transaction ID / UTR <small>(optional, helps us verify faster)</small><input value={utr} onChange={(e) => setUtr(e.target.value)} inputMode="text" maxLength={30} placeholder="12-digit UTR" autoComplete="off" /></label>
            {busy && <div className="ns-progress" role="progressbar" aria-valuenow={progress} aria-valuemin="0" aria-valuemax="100"><i style={{ width: `${progress}%` }} /></div>}
            {error && <p className="ns-error" role="alert">{error}</p>}
            <div className="ns-actions">
              <button type="button" className="ns-button ns-button-quiet" onClick={() => setStep(2)} disabled={busy}><ArrowLeft size={17} /> Back</button>
              <button type="submit" className="ns-button ns-button-primary" disabled={busy || !file}>{busy ? <><Loader2 className="ns-spin" size={18} /> Sending…</> : <>Submit for verification <ArrowRight size={18} /></>}</button>
            </div>
          </form>
        )}

        {step === 4 && done && (
          <div className="ns-panel ns-done">
            <CheckCircle2 size={54} aria-hidden="true" />
            <h2>Payment received for verification</h2>
            <p>Usually verified within <b>{done.verificationHours} hours</b>. Your Order ID is</p>
            <code className="ns-order-id">{done.order.orderId}</code>
            <div className="ns-actions ns-actions-center">
              {doneWa && <a className="ns-button ns-button-primary" href={doneWa} target="_blank" rel="noreferrer"><MessageCircle size={18} /> Message us on WhatsApp</a>}
              <Link className="ns-button ns-button-quiet" to="/notes/my">Check status</Link>
            </div>
            <p className="ns-hint">Keep your password safe. You will log in with {student?.phone} to read your notes.</p>
          </div>
        )}
      </section>
    </NotesShell>
  );
}
