import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import {
  ArrowRight, BadgeCheck, BookOpen, Check, CreditCard, FileText, Lock, LockOpen, MessageCircle, ShieldCheck, Sparkles, Upload,
} from 'lucide-react';
import { fetchNotes, whatsappLink } from '../../services/notesApi';
import NotesShell from './NotesShell';
import { useNotesSettings } from './useNotesSettings';

const reveal = { hidden: { opacity: 0, y: 20 }, visible: { opacity: 1, y: 0, transition: { duration: 0.5, ease: [0.22, 1, 0.36, 1] } } };
const EDITIONS = [{ id: 'all', label: 'All' }, { id: 'cbse', label: 'CBSE' }, { id: 'matric', label: 'Matriculation' }];
const EDITION_LABEL = { cbse: 'CBSE', matric: 'Matriculation', both: 'All boards' };

function NoteCard({ note }) {
  const canRead = note.unlocked;
  return (
    <article className={`ns-card${canRead ? '' : ' ns-card-locked'}`}>
      <div className="ns-card-cover">
        {note.coverUrl
          ? <img src={note.coverUrl} alt={`Cover of ${note.title}`} loading="lazy" decoding="async" />
          : <div className="ns-card-cover-fallback" aria-hidden="true"><FileText size={42} /></div>}
        {note.isSample
          ? <span className="ns-badge ns-badge-sample"><LockOpen size={13} /> Free sample</span>
          : <span className={`ns-badge ${canRead ? 'ns-badge-open' : 'ns-badge-lock'}`}>{canRead ? <><LockOpen size={13} /> Unlocked</> : <><Lock size={13} /> Locked</>}</span>}
      </div>
      <div className="ns-card-body">
        <span className="ns-card-meta">{note.subject} · Class {note.classLevel} · {EDITION_LABEL[note.edition]}</span>
        <h3>{note.title}</h3>
        {note.description && <p>{note.description}</p>}
        <div className="ns-card-foot">
          {note.pageCount > 0 && <small>{note.pageCount} pages</small>}
          {canRead
            ? <Link className="ns-link-button" to={`/notes/read/${note.id}`}>{note.isSample ? 'Preview free' : 'Read now'} <ArrowRight size={16} /></Link>
            : <Link className="ns-link-button ns-link-muted" to={`/notes/checkout?class=${note.classLevel}${note.classLevel === 10 && note.edition !== 'both' ? `&edition=${note.edition}` : ''}`}><Lock size={15} /> Unlock notes</Link>}
        </div>
      </div>
    </article>
  );
}

const CardSkeleton = () => <div className="ns-card ns-skeleton" aria-hidden="true"><div className="ns-card-cover" /><div className="ns-card-body"><i /><i /><i className="short" /></div></div>;

const FAQ = (hours) => [
  ['How long does verification take?', `After you upload your payment screenshot, our team checks it by hand. It is usually verified within ${hours} hours. You can check progress any time under “My Notes”.`],
  ['What if my payment fails or the money is debited but I get no access?', 'Do not pay twice. Send your Order ID and payment screenshot to us on WhatsApp and we will fix it. If your screenshot is rejected you will see the reason and can upload it again.'],
  ['Can I get a refund?', 'Refund details will be shared here soon. For now, message us on WhatsApp and we will help with any problem.'],
  ['Which edition do I get for Class 10?', 'Choose CBSE or Matriculation at checkout. Class 12 notes cover all subjects in one purchase.'],
  ['Can I download the PDFs?', 'Once access is approved you can read the notes in your browser and download them. Notes are linked to your account, so please do not share them.'],
];

export default function NotesStore() {
  const navigate = useNavigate();
  const settings = useNotesSettings();
  const [classLevel, setClassLevel] = useState(10);
  const [edition, setEdition] = useState('all');
  const [subject, setSubject] = useState('all');

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['notes', 'list'],
    queryFn: () => fetchNotes(),
    staleTime: 2 * 60 * 1000,
  });

  const classNotes = useMemo(() => (data?.notes || []).filter((n) => n.classLevel === classLevel), [data, classLevel]);
  const editionNotes = useMemo(
    () => (classLevel === 10 && edition !== 'all' ? classNotes.filter((n) => n.edition === edition || n.edition === 'both') : classNotes),
    [classNotes, classLevel, edition],
  );
  const subjects = useMemo(() => {
    const counts = {};
    editionNotes.forEach((n) => { counts[n.subject] = (counts[n.subject] || 0) + 1; });
    return Object.entries(counts).map(([name, count]) => ({ name, count }));
  }, [editionNotes]);
  const shown = subject === 'all' ? editionNotes : editionNotes.filter((n) => n.subject === subject);
  const allUnlocked = classNotes.length > 0 && classNotes.every((n) => n.unlocked);

  const choose = (level) => { setClassLevel(level); setEdition('all'); setSubject('all'); };
  const browse = (level) => { choose(level); document.getElementById('store')?.scrollIntoView({ behavior: 'smooth' }); };
  const help = whatsappLink(settings.whatsappNumber, 'Hi No.1 Vettri Academy, I have a question about the notes.');

  return (
    <NotesShell title="Class 10 & 12 Board Notes">
      <section className="ns-hero">
        <div className="ns-hero-copy">
          <motion.span className="ns-eyebrow" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>CLASS 10 &amp; CLASS 12 · BOARD NOTES</motion.span>
          <motion.h1 initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.06 }}>Notes made clear.<br /><em>Confidence, built step by step.</em></motion.h1>
          <motion.p initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.14 }}>Board notes for Class 10 &amp; Class 12, prepared with educators. Pay by UPI, upload your screenshot and start reading once we verify it.</motion.p>
          <motion.div className="ns-hero-actions" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.22 }}>
            <button type="button" className="ns-button ns-button-primary" onClick={() => browse(10)}>Browse Class 10 <ArrowRight size={19} /></button>
            <button type="button" className="ns-button ns-button-quiet" onClick={() => browse(12)}>Browse Class 12 <ArrowRight size={19} /></button>
          </motion.div>
          <div className="ns-hero-points"><span><BookOpen /> Mind maps &amp; key formulae</span><span><Check /> Worked examples &amp; practice</span><span><Sparkles /> Prepared with educators</span></div>
        </div>
        <motion.div className="ns-hero-art" initial={{ opacity: 0, scale: 0.96, rotate: 1 }} animate={{ opacity: 1, scale: 1, rotate: 0 }} transition={{ duration: 0.7, delay: 0.12 }}>
          <div className="ns-art-halo" /><div className="ns-art-orbit ns-orbit-a" /><div className="ns-art-orbit ns-orbit-b" />
          <div className="ns-hero-book ns-hero-book-back"><img src="/notes/cbsemaths/matriculation-cover.jpeg" alt="" /></div>
          <div className="ns-hero-book"><img src="/notes/cbsemaths/cbse-cover.jpeg" alt="No.1 Vettri board notes guide cover" /></div>
          <div className="ns-art-note"><span>10<sup>TH</sup> · 12<sup>TH</sup></span><small>THINK · PRACTISE<br />PROGRESS</small></div>
        </motion.div>
      </section>

      <section className="ns-value-strip"><span>UNDERSTAND THE CONCEPT</span><i>✳</i><span>FOLLOW THE SOLUTION</span><i>✳</i><span>PRACTISE WITH PURPOSE</span></section>

      <section className="ns-store" id="store" aria-labelledby="store-title">
        <motion.div className="ns-section-title" variants={reveal} initial="hidden" whileInView="visible" viewport={{ once: true, amount: 0.2 }}>
          <span className="ns-eyebrow">THE NOTES STORE</span>
          <h2 id="store-title">Pick your class,<br /><em>find your notes.</em></h2>
        </motion.div>

        <div className="ns-tabs" role="tablist" aria-label="Choose class">
          {[10, 12].map((level) => (
            <button key={level} type="button" role="tab" aria-selected={classLevel === level} className={classLevel === level ? 'is-active' : ''} onClick={() => choose(level)}>Class {level}</button>
          ))}
        </div>

        {classLevel === 10 && (
          <div className="ns-chips" role="group" aria-label="Choose edition">
            {EDITIONS.map((e) => <button key={e.id} type="button" aria-pressed={edition === e.id} className={edition === e.id ? 'is-active' : ''} onClick={() => { setEdition(e.id); setSubject('all'); }}>{e.label}</button>)}
          </div>
        )}
        {subjects.length > 0 && (
          <div className="ns-chips" role="group" aria-label="Filter by subject">
            <button type="button" aria-pressed={subject === 'all'} className={subject === 'all' ? 'is-active' : ''} onClick={() => setSubject('all')}>All subjects</button>
            {subjects.map((s) => <button key={s.name} type="button" aria-pressed={subject === s.name} className={subject === s.name ? 'is-active' : ''} onClick={() => setSubject(s.name)}>{s.name} <b>{s.count}</b></button>)}
          </div>
        )}

        {!allUnlocked && (
          <div className="ns-unlock-banner">
            <div><strong>Very affordable price — unlock all Class {classLevel} notes</strong><span>One simple payment opens every subject{classLevel === 10 ? ' in your edition' : ''}. Pay by UPI and get access after verification.</span></div>
            <button type="button" className="ns-button ns-button-primary" onClick={() => navigate(`/notes/checkout?class=${classLevel}${classLevel === 10 && edition !== 'all' ? `&edition=${edition}` : ''}`)}>Unlock Class {classLevel} notes <ArrowRight size={18} /></button>
          </div>
        )}

        {isLoading && <div className="ns-grid" aria-busy="true" aria-label="Loading notes">{Array.from({ length: 6 }, (_, i) => <CardSkeleton key={i} />)}</div>}
        {isError && (
          <div className="ns-empty" role="alert">
            <h3>We could not load the notes</h3><p>Check your connection and try again.</p>
            <button type="button" className="ns-button ns-button-primary" onClick={() => refetch()}>Try again</button>
          </div>
        )}
        {!isLoading && !isError && shown.length === 0 && (
          <div className="ns-empty">
            <BookOpen size={34} aria-hidden="true" />
            <h3>{subject === 'all' ? `No notes uploaded yet for Class ${classLevel}` : 'No notes uploaded yet for this subject'}</h3>
            <p>New notes are added regularly. {help ? 'Ask us on WhatsApp what is coming next.' : 'Please check back soon.'}</p>
            {help && <a className="ns-button ns-button-quiet" href={help} target="_blank" rel="noreferrer"><MessageCircle size={18} /> Ask on WhatsApp</a>}
          </div>
        )}
        {shown.length > 0 && <div className="ns-grid">{shown.map((note) => <NoteCard key={note.id} note={note} />)}</div>}
      </section>

      <section className="ns-how" id="how">
        <motion.div className="ns-section-title" variants={reveal} initial="hidden" whileInView="visible" viewport={{ once: true, amount: 0.2 }}>
          <span className="ns-eyebrow">HOW IT WORKS</span>
          <h2>Three simple steps to<br /><em>unlock your notes.</em></h2>
        </motion.div>
        <ol className="ns-steps">
          {[
            [CreditCard, 'Pay via UPI', 'Scan the QR or tap “Open in UPI app” at checkout and pay from any UPI app.'],
            [Upload, 'Upload the screenshot', 'Add your payment screenshot and UTR number. We keep it private and delete it later.'],
            [BadgeCheck, 'Get access after verification', 'We verify your payment by hand. Your notes unlock in your account.'],
          ].map(([Icon, title, text], index) => (
            <motion.li key={title} variants={reveal} initial="hidden" whileInView="visible" viewport={{ once: true, amount: 0.3 }} transition={{ delay: index * 0.08 }}>
              <span className="ns-step-no">0{index + 1}</span><Icon size={26} aria-hidden="true" /><h3>{title}</h3><p>{text}</p>
            </motion.li>
          ))}
        </ol>
      </section>

      <section className="ns-trust" aria-label="Why students trust us">
        <div><ShieldCheck size={22} /><b>Since 2003</b><span>Teaching Tamil Nadu students</span></div>
        <div><BookOpen size={22} /><b>Prepared with educators</b><span>Clear, exam-focused notes</span></div>
        <div><BadgeCheck size={22} /><b>Verified by real people</b><span>Every payment is checked by hand</span></div>
      </section>

      <section className="ns-faq" id="faq">
        <div className="ns-section-title"><span className="ns-eyebrow">QUESTIONS</span><h2>Good to <em>know.</em></h2></div>
        <div className="ns-faq-list">
          {FAQ(settings.verificationHours).map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
        </div>
        {settings.supportText && <p className="ns-support-text">{settings.supportText}</p>}
      </section>
    </NotesShell>
  );
}
