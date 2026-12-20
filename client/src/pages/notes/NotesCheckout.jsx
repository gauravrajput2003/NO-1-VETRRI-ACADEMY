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
import { COPY, boardName } from './notesCopy';
import { CLASS_12_ENABLED } from './notesConfig';

const MAX_UPLOAD = 5 * 1024 * 1024;
const C = COPY.checkout;

// "How you get your E-book": the same three steps as the FAQ, in plain words.
function DeliveryBox() {
  return (
    <aside className="ns-delivery" aria-label={COPY.delivery.title}>
      <h2>{COPY.delivery.title}</h2>
      <ol>{COPY.delivery.steps.map((line) => <li key={line}>{line}</li>)}</ol>
    </aside>
  );
}

function Stepper({ step }) {
  return (
    <ol className="ns-stepper" aria-label={C.stepsAria}>
      {C.steps.map((label, index) => {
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
  const A = C.account;

  if (student) {
    return (
      <div className="ns-account-ok">
        <CheckCircle2 size={20} aria-hidden="true" />
        <div><strong>{student.name}</strong><span>{A.signedInWith(student.phone)}</span></div>
        <button type="button" className="ns-text-button" onClick={logout}>{A.notYou}</button>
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
      setError(errorMessage(cause));
      if (cause.response?.data?.code === 'PHONE_EXISTS') setMode('login');
    } finally { setBusy(false); }
  };

  return (
    <form className="ns-form" onSubmit={submit} noValidate>
      <div className="ns-segment" role="tablist" aria-label={A.ariaLabel}>
        <button type="button" role="tab" aria-selected={mode === 'register'} className={mode === 'register' ? 'is-active' : ''} onClick={() => setMode('register')}>{A.newHere}</button>
        <button type="button" role="tab" aria-selected={mode === 'login'} className={mode === 'login' ? 'is-active' : ''} onClick={() => setMode('login')}>{A.haveAccount}</button>
      </div>
      {mode === 'register' && (
        <label>{A.name}<input value={form.name} onChange={set('name')} autoComplete="name" required minLength={2} placeholder={A.namePlaceholder} /></label>
      )}
      <label>{A.phone}<input value={form.phone} onChange={set('phone')} inputMode="tel" autoComplete="tel" required placeholder={A.phonePlaceholder} /></label>
      {mode === 'register' && (
        <label>{A.email} <small>{A.optional}</small><input type="email" value={form.email} onChange={set('email')} autoComplete="email" placeholder="you@example.com" /></label>
      )}
      <label>{mode === 'register' ? A.createPassword : A.password}<input type="password" value={form.password} onChange={set('password')} autoComplete={mode === 'register' ? 'new-password' : 'current-password'} required minLength={6} placeholder={A.passwordPlaceholder} /></label>
      <p className="ns-hint">{mode === 'register' ? A.hintNew : A.hintLogin}</p>
      {error && <p className="ns-error" role="alert">{error}</p>}
      <button className="ns-button ns-button-primary" type="submit" disabled={busy}>{busy ? <Loader2 className="ns-spin" size={18} /> : null}{mode === 'register' ? A.create : A.login}</button>
    </form>
  );
}

export default function NotesCheckout() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const settings = useNotesSettings();
  const { student, ready } = useNotesAuth();

  const [classLevel, setClassLevel] = useState(CLASS_12_ENABLED && params.get('class') === '12' ? 12 : 10);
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

  const needsBoard = classLevel === 10;
  const canContinue = !needsBoard || Boolean(edition);

  // The amount, UPI ID and QR are only ever fetched here, for a logged-in student.
  const infoQuery = useQuery({
    queryKey: ['notes-private', 'checkout', classLevel, student?.id],
    queryFn: () => fetchCheckoutInfo(classLevel),
    enabled: step >= 2 && Boolean(student) && !student?.mustChangePassword,
    staleTime: 0,
    refetchOnWindowFocus: false,
  });
  const info = infoQuery.data;
  const wa = whatsappLink(info?.whatsappNumber || settings.whatsappNumber, COPY.whatsapp.price(classLevel));

  const alreadyOwned = useMemo(() => {
    const owned = info?.ownedEditions || [];
    return owned.includes('both') || (classLevel === 12 && owned.length > 0) || (edition && owned.includes(edition));
  }, [info, classLevel, edition]);

  const goToPay = () => { if (canContinue) setStep(2); };

  const copyUpi = async () => {
    try { await navigator.clipboard.writeText(info.upiId); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { toast.error(C.copyFailed); }
  };

  const chooseFile = async (event) => {
    const picked = event.target.files?.[0];
    event.target.value = '';
    if (!picked) return;
    setError('');
    try {
      if (!picked.type.startsWith('image/') && picked.type !== 'application/pdf') throw new Error(C.errFileType);
      const prepared = picked.type === 'application/pdf' ? picked : await compressImage(picked, { maxSide: 1600, quality: 0.7 });
      if (prepared.size > MAX_UPLOAD) throw new Error(C.errFileSize);
      setFile(prepared);
      setPreview((old) => { if (old) URL.revokeObjectURL(old); return prepared.type.startsWith('image/') ? URL.createObjectURL(prepared) : ''; });
    } catch (cause) { setFile(null); setPreview(''); setError(cause.message); }
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!file) { setError(C.errNeedFile); return; }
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

  const doneWa = done && whatsappLink(settings.whatsappNumber, COPY.whatsapp.paid(classLevel, done.order.orderId, student?.name, student?.phone));

  return (
    <NotesShell title={C.tabTitle} minimal>
      <section className="ns-checkout">
        <Link to="/notes#store" className="ns-back"><ArrowLeft size={16} /> {C.backToNotes}</Link>
        <h1>{C.title(classLevel)}</h1>
        <Stepper step={step} />
        {step < 4 && <DeliveryBox />}

        {step === 1 && (
          <div className="ns-panel">
            <h2>{C.step1}</h2>
            <div className="ns-choice-row" role="radiogroup" aria-label="Class">
              {(CLASS_12_ENABLED ? [10, 12] : [10]).map((level) => (
                <button key={level} type="button" role="radio" aria-checked={classLevel === level} className={classLevel === level ? 'is-active' : ''} onClick={() => { setClassLevel(level); if (level === 12) setEdition(''); }}>
                  <strong>{C.classCard(level)}</strong><span>{C.classCardSub}</span>
                </button>
              ))}
            </div>
            {needsBoard && (
              <>
                <h3>{C.boardTitle}</h3>
                <div className="ns-choice-row" role="radiogroup" aria-label={C.boardTitle}>
                  {['cbse', 'matric'].map((id) => (
                    <button key={id} type="button" role="radio" aria-checked={edition === id} className={edition === id ? 'is-active' : ''} onClick={() => setEdition(id)}>
                      <strong>{COPY.store.boardNames[id]}</strong><span>{C.boardCard(COPY.store.boardNames[id])}</span>
                    </button>
                  ))}
                </div>
                {!edition && <p className="ns-hint">{C.boardHint}</p>}
              </>
            )}
            <h3>{C.detailsTitle}</h3>
            <p className="ns-hint">{C.detailsHint}</p>
            {ready ? <AccountForm onReady={goToPay} /> : <div className="ns-skeleton-line" />}
            {student && <button type="button" className="ns-button ns-button-primary" disabled={!canContinue} onClick={goToPay}>{C.continuePay} <ArrowRight size={18} /></button>}
          </div>
        )}

        {step === 2 && (
          <div className="ns-panel">
            <h2>{C.step2}</h2>
            {infoQuery.isLoading && <div className="ns-skeleton-block" role="status" aria-label="Loading" />}
            {infoQuery.isError && <p className="ns-error" role="alert">{errorMessage(infoQuery.error)} <button type="button" className="ns-text-button" onClick={() => infoQuery.refetch()}>{COPY.store.tryAgain}</button></p>}
            {info && !info.priceSet && (
              <div className="ns-callout">
                <MessageCircle size={26} aria-hidden="true" />
                <h3>{C.priceClosedTitle}</h3>
                <p>{C.priceClosedText(classLevel)}</p>
                {wa && <a className="ns-button ns-button-primary" href={wa} target="_blank" rel="noreferrer"><MessageCircle size={18} /> {C.messageUs}</a>}
              </div>
            )}
            {info?.priceSet && info.pendingOrderId && (
              <div className="ns-callout">
                <h3>{C.pendingTitle}</h3>
                <p>{C.pendingText(info.pendingOrderId)}</p>
                <Link className="ns-button ns-button-primary" to="/notes/my">{C.seeStatus}</Link>
              </div>
            )}
            {info?.priceSet && !info.pendingOrderId && alreadyOwned && (
              <div className="ns-callout">
                <h3>{C.ownedTitle}</h3>
                <Link className="ns-button ns-button-primary" to="/notes/my">{C.openMyNotes}</Link>
              </div>
            )}
            {info?.priceSet && !info.pendingOrderId && !alreadyOwned && (
              <div className="ns-pay">
                <div className="ns-pay-amount"><span>{C.amountLabel}</span><strong>₹{info.amount}</strong><small>{C.amountFor(classLevel, boardName(classLevel, edition))}</small></div>
                <div className="ns-pay-qr">
                  {info.qrImageUrl ? <img src={info.qrImageUrl} alt={C.qrAlt} /> : <p className="ns-hint">{C.qrMissing}</p>}
                  <small>{C.qrCaption}</small>
                </div>
                <div className="ns-pay-details">
                  {info.upiLink && <a className="ns-button ns-button-primary ns-upi-open" href={info.upiLink}><Smartphone size={18} /> {C.openUpi}</a>}
                  {info.upiId && (
                    <div className="ns-upi-id"><span>{C.upiIdLabel}</span><code>{info.upiId}</code><button type="button" onClick={copyUpi} aria-label={C.copyAria}>{copied ? <Check size={16} /> : <Copy size={16} />}{copied ? C.copied : C.copy}</button></div>
                  )}
                  {info.payeeName && <p className="ns-hint">{C.payee}: <b>{info.payeeName}</b></p>}
                  <ol className="ns-pay-steps">{C.paySteps(info.amount).map((line) => <li key={line}>{line}</li>)}</ol>
                </div>
                <div className="ns-actions"><button type="button" className="ns-button ns-button-quiet" onClick={() => setStep(1)}><ArrowLeft size={17} /> {C.back}</button><button type="button" className="ns-button ns-button-primary" onClick={() => setStep(3)}>{C.paid} <ArrowRight size={18} /></button></div>
              </div>
            )}
          </div>
        )}

        {step === 3 && (
          <form className="ns-panel ns-form" onSubmit={submit} noValidate>
            <h2>{C.step3}</h2>
            <label className={`ns-dropzone${file ? ' has-file' : ''}`}>
              <input type="file" accept="image/*,application/pdf" onChange={chooseFile} aria-label={C.dropAria} />
              {preview ? <img src={preview} alt={C.previewAlt} /> : <ImagePlus size={34} aria-hidden="true" />}
              <span>{file ? `${file.name} · ${formatBytes(file.size)}` : C.dropEmpty}</span>
            </label>
            {file && <button type="button" className="ns-text-button" onClick={() => { setFile(null); setPreview(''); }}><X size={14} /> {C.remove}</button>}
            <label>{C.utrLabel} <small>{C.utrHint}</small><input value={utr} onChange={(e) => setUtr(e.target.value)} inputMode="text" maxLength={30} placeholder={C.utrPlaceholder} autoComplete="off" /></label>
            {busy && <div className="ns-progress" role="progressbar" aria-valuenow={progress} aria-valuemin="0" aria-valuemax="100"><i style={{ width: `${progress}%` }} /></div>}
            {error && <p className="ns-error" role="alert">{error}</p>}
            <div className="ns-actions">
              <button type="button" className="ns-button ns-button-quiet" onClick={() => setStep(2)} disabled={busy}><ArrowLeft size={17} /> {C.back}</button>
              <button type="submit" className="ns-button ns-button-primary" disabled={busy || !file}>{busy ? <><Loader2 className="ns-spin" size={18} /> {C.sending}</> : <>{C.send} <ArrowRight size={18} /></>}</button>
            </div>
          </form>
        )}

        {step === 4 && done && (
          <div className="ns-panel ns-done">
            <CheckCircle2 size={54} aria-hidden="true" />
            <h2>{C.doneTitle}</h2>
            <p className="ns-status-pill" role="status">{C.statusTitle}</p>
            <ol className="ns-dots" aria-label={C.dotsAria}>
              {C.dots.map((label, index) => <li key={label} className={index === 0 ? 'done' : index === 1 ? 'current' : ''}><span aria-hidden="true" />{label}</li>)}
            </ol>
            <p>{C.doneText(done.verificationHours)}</p>
            <code className="ns-order-id">{done.order.orderId}</code>
            <div className="ns-actions ns-actions-center">
              {doneWa && <a className="ns-button ns-button-primary" href={doneWa} target="_blank" rel="noreferrer"><MessageCircle size={18} /> {C.messageUs}</a>}
              <Link className="ns-button ns-button-quiet" to="/notes/my">{C.seeStatus}</Link>
            </div>
            <DeliveryBox />
            <p className="ns-hint">{C.doneHint(student?.phone)}</p>
          </div>
        )}
      </section>
    </NotesShell>
  );
}
