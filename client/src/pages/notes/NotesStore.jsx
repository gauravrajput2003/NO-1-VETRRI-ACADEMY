import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { MotionConfig, motion } from 'framer-motion';
import {
  ArrowRight, BadgeCheck, BookOpen, Check, ClipboardCheck, CreditCard, FileText, History, Library, ListChecks,
  Lock, LockOpen, MessageCircle, Network, ShieldCheck, Sigma, Sparkles, Target, Unlock, Upload, X,
} from 'lucide-react';
import { fetchNotes, whatsappLink } from '../../services/notesApi';
import NotesShell from './NotesShell';
import { useNotesSettings } from './useNotesSettings';

/* ─────────────────────────────  COPY (edit here)  ─────────────────────────────
   Hero headline alternates (swap into HERO_H1 below):
     1. "Learn it. Solve it. Score it."  /  "Full paisa vasool notes."
     2. "Short on time? Long on marks."  /  "Full paisa vasool notes."
   Rules: no prices, no invented numbers/ratings/testimonials, no refund promise unless set in Settings. */
const HERO_H1 = ['Every page is made to score.', 'Full paisa vasool notes.'];

// What's inside. Class 10 Maths uses the real contents of the guide
// (NCERT examples/exercise/exemplar with solutions, previous-year questions, MCQs, practice questions).
const INSIDE_MATHS_10 = [
  { icon: Network, title: 'Mind maps', text: 'See the whole chapter on one page.' },
  { icon: Sigma, title: 'Key formulae', text: 'No more flipping pages before the exam.' },
  { icon: ListChecks, title: 'Solved examples', text: 'Step-by-step, exactly how marks are given.' },
  { icon: ClipboardCheck, title: 'Exercise & exemplar solutions', text: 'Check your method, not just the answer.' },
  { icon: Target, title: 'MCQs & practice', text: 'Warm up your speed and accuracy.' },
  { icon: History, title: 'Previous-year questions', text: 'Know what boards love to ask.' },
];
// Generic cards for every other subject / class (kept deliberately modest).
const INSIDE_GENERIC = [
  { icon: Library, title: 'Organised by subject', text: 'Everything for your class in one library.' },
  { icon: Sigma, title: 'Key points & formulae', text: 'Revise fast before the exam.' },
  { icon: ListChecks, title: 'Solved examples', text: 'Learn the method, step by step.' },
  { icon: Target, title: 'Practice questions', text: 'Test yourself before the paper does.' },
];

const VALUE_LINES = [
  'Every subject in your class unlocked, not one chapter at a time',
  'New notes added by the academy appear in your library automatically',
  'Read on your phone, anytime, as many times as you want',
  'Prepared with educators, trusted since 2003',
];

const reveal = { hidden: { opacity: 0, y: 18 }, visible: { opacity: 1, y: 0, transition: { duration: 0.45, ease: [0.22, 1, 0.36, 1] } } };
const EDITIONS = [{ id: 'all', label: 'All' }, { id: 'cbse', label: 'CBSE' }, { id: 'matric', label: 'Matriculation' }];
const EDITION_LABEL = { cbse: 'CBSE', matric: 'Matriculation', both: 'All boards' };

const Reveal = ({ children, className, delay = 0, as: Tag = 'div' }) => {
  const Component = motion[Tag];
  return <Component className={className} variants={reveal} initial="hidden" whileInView="visible" viewport={{ once: true, amount: 0.2 }} transition={{ delay }}>{children}</Component>;
};

function NoteCard({ note }) {
  const canRead = note.unlocked;
  const checkout = `/notes/checkout?class=${note.classLevel}${note.classLevel === 10 && note.edition !== 'both' ? `&edition=${note.edition}` : ''}`;
  return (
    <article className={`ns-card${canRead ? '' : ' ns-card-locked'}${note.isSample ? ' ns-card-sample' : ''}`}>
      <div className="ns-card-cover">
        {note.coverUrl
          ? <img src={note.coverUrl} alt={`Cover of ${note.title}`} loading="lazy" decoding="async" />
          : <div className="ns-card-cover-fallback" aria-hidden="true"><FileText size={42} /></div>}
        {note.isSample
          ? <span className="ns-badge ns-badge-sample"><LockOpen size={13} /> FREE SAMPLE · read it now</span>
          : canRead
            ? <span className="ns-badge ns-badge-open"><LockOpen size={13} /> Unlocked</span>
            : <span className="ns-badge ns-badge-lock"><Lock size={13} /> Unlocks with your class pass</span>}
      </div>
      <div className="ns-card-body">
        <span className="ns-card-meta">{note.subject} · Class {note.classLevel} · {EDITION_LABEL[note.edition]}</span>
        <h3>{note.title}</h3>
        {note.description && <p>{note.description}</p>}
        <div className="ns-card-foot">
          {note.pageCount > 0 && <small>{note.pageCount} pages</small>}
          {canRead
            ? <Link className="ns-link-button" to={`/notes/read/${note.id}`}>{note.isSample ? 'Read the free sample' : 'Read now'} <ArrowRight size={16} /></Link>
            : <Link className="ns-link-button ns-link-muted" to={checkout}><Unlock size={15} /> Unlock Class {note.classLevel} notes</Link>}
        </div>
      </div>
    </article>
  );
}

const CardSkeleton = () => <div className="ns-card ns-skeleton" aria-hidden="true"><div className="ns-card-cover" /><div className="ns-card-body"><i /><i /><i className="short" /></div></div>;

const buildFaq = ({ hasSample, verificationTime }) => [
  hasSample && ['Can I see a sample first?', 'Yes. Free sample notes are open in the store above. Read one before you decide.'],
  ['What do I get after paying?', 'Every note in your class and edition, plus any new ones the academy adds later.'],
  ['How long does verification take?', verificationTime
    ? `We verify payments by hand. It is usually ${verificationTime}.`
    : 'We verify payments as quickly as possible. Message us on WhatsApp if it is urgent.'],
  ["I paid but I'm still locked.", 'Open “My Notes” to see your order status. If it still says pending, message us on WhatsApp with your Order ID.'],
  ['Can I download the notes?', 'You read them in your browser here. A download button is available in the reader once your access is approved. Notes are linked to your account, so please do not share them.'],
  ['Is Class 10 CBSE different from Matriculation?', 'Yes. Pick your edition at checkout. Each edition opens its own notes.'],
].filter(Boolean);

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

  const allNotes = data?.notes;
  const sample = useMemo(() => (allNotes || []).find((n) => n.isSample) || null, [allNotes]);
  const classNotes = useMemo(() => (allNotes || []).filter((n) => n.classLevel === classLevel), [allNotes, classLevel]);
  const editionNotes = useMemo(
    () => (classLevel === 10 && edition !== 'all' ? classNotes.filter((n) => n.edition === edition || n.edition === 'both') : classNotes),
    [classNotes, classLevel, edition],
  );
  const subjects = useMemo(() => {
    const counts = {};
    editionNotes.forEach((n) => { counts[n.subject] = (counts[n.subject] || 0) + 1; });
    return Object.entries(counts).map(([name, count]) => ({ name, count }));
  }, [editionNotes]);
  // Free samples first so they are the first thing a visitor can open.
  const shown = useMemo(() => {
    const list = subject === 'all' ? editionNotes : editionNotes.filter((n) => n.subject === subject);
    return [...list].sort((a, b) => Number(b.isSample) - Number(a.isSample));
  }, [editionNotes, subject]);
  const allUnlocked = classNotes.length > 0 && classNotes.every((n) => n.unlocked);

  const choose = (level) => { setClassLevel(level); setEdition('all'); setSubject('all'); };
  const goStore = () => document.getElementById('store')?.scrollIntoView({ behavior: 'smooth' });
  const unlockPath = `/notes/checkout?class=${classLevel}${classLevel === 10 && edition !== 'all' ? `&edition=${edition}` : ''}`;
  const unlock = () => navigate(unlockPath);
  const help = whatsappLink(settings.whatsappNumber, 'Hi No.1 Vettri Academy, I have a question about the notes.');
  const soon = whatsappLink(settings.whatsappNumber, `Hi No.1 Vettri Academy, please tell me when the Class ${classLevel} notes are live.`);
  const inside = classLevel === 10 ? INSIDE_MATHS_10 : INSIDE_GENERIC;
  const faq = buildFaq({ hasSample: Boolean(sample), verificationTime: settings.verificationTime });
  const verifySuffix = settings.verificationTime ? ` Usually ${settings.verificationTime}.` : '';
  const classEmpty = !isLoading && !isError && classNotes.length === 0;

  return (
    <MotionConfig reducedMotion="user">
      <NotesShell title="Class 10 & 12 Board Exam Notes" sample={sample} stickyBar>
        <section className="ns-hero">
          <div className="ns-hero-copy">
            <motion.span className="ns-eyebrow" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>CLASS 10 &amp; CLASS 12 · BOARD EXAM NOTES</motion.span>
            <motion.h1 initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }}>
              <span>{HERO_H1[0]}</span><em>{HERO_H1[1]}</em>
            </motion.h1>
            <motion.p initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.12 }}>
              Mind maps, key formulae, solved examples and practice questions, all in one place. One payment unlocks every subject for your class.
            </motion.p>
            <motion.div className="ns-hero-actions" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.2 }}>
              <button type="button" className="ns-button ns-button-primary" onClick={goStore}>Unlock my class notes <ArrowRight size={19} /></button>
              {sample && <Link className="ns-button ns-button-quiet" to={`/notes/read/${sample.id}`}><Sparkles size={18} /> Try a free sample</Link>}
            </motion.div>
            <ul className="ns-hero-points">
              <li><BookOpen aria-hidden="true" /> Mind maps &amp; key formulae</li>
              <li><Check aria-hidden="true" /> Worked examples &amp; practice</li>
              <li><CreditCard aria-hidden="true" /> Pay by UPI, access after verification</li>
            </ul>
          </div>
          <motion.div className="ns-hero-art" initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.6, delay: 0.1 }}>
            <div className="ns-hero-stage">
              <div className="ns-art-halo" /><div className="ns-art-orbit ns-orbit-a" /><div className="ns-art-orbit ns-orbit-b" />
              <div className="ns-hero-book ns-hero-book-back"><img src="/notes/cbsemaths/matriculation-cover.jpeg" alt="" /></div>
              <div className="ns-hero-book"><img src="/notes/cbsemaths/cbse-cover.jpeg" alt="No.1 Vettri board exam notes guide cover" /></div>
            </div>
            <div className="ns-art-note"><span>10<sup>TH</sup> · 12<sup>TH</sup></span><small>THINK · PRACTISE · PROGRESS</small></div>
          </motion.div>
        </section>

        <section className="ns-value-strip" aria-label="How the notes help"><span>UNDERSTAND THE CONCEPT</span><i>✦</i><span>FOLLOW THE SOLUTION</span><i>✦</i><span>PRACTISE TO PERFECTION</span></section>

        <section className="ns-inside" aria-labelledby="inside-title">
          <Reveal className="ns-section-title">
            <span className="ns-eyebrow">{classLevel === 10 ? 'INSIDE THE CLASS 10 MATHS GUIDE' : 'INSIDE YOUR NOTES'}</span>
            <h2 id="inside-title">What&apos;s inside the <em>magic</em></h2>
            <p>Everything you&apos;d normally hunt for in five different books.</p>
          </Reveal>
          <ul className="ns-inside-grid">
            {inside.map(({ icon: Icon, title, text }, index) => (
              <motion.li key={title} variants={reveal} initial="hidden" whileInView="visible" viewport={{ once: true, amount: 0.3 }} transition={{ delay: Math.min(index * 0.05, 0.25) }}>
                <span className="ns-inside-icon"><Icon size={22} aria-hidden="true" /></span>
                <h3>{title}</h3>
                <p>{text}</p>
              </motion.li>
            ))}
          </ul>
        </section>

        <section className="ns-store" id="store" aria-labelledby="store-title">
          <Reveal className="ns-section-title">
            <span className="ns-eyebrow">THE NOTES STORE</span>
            <h2 id="store-title">Pick your class,<br /><em>find your notes.</em></h2>
          </Reveal>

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
              <div>
                <strong>Very affordable price — unlock all Class {classLevel} notes</strong>
                <span>One payment opens every subject{classLevel === 10 ? ' in your edition' : ''}. Start reading as soon as we verify your payment.</span>
              </div>
              <button type="button" className="ns-button ns-button-primary" onClick={unlock}>Unlock Class {classLevel} notes <ArrowRight size={18} /></button>
            </div>
          )}

          {isLoading && <div className="ns-grid" aria-busy="true" aria-label="Loading notes">{Array.from({ length: 6 }, (_, i) => <CardSkeleton key={i} />)}</div>}
          {isError && (
            <div className="ns-empty" role="alert">
              <h3>We could not load the notes</h3><p>Check your connection and try again.</p>
              <button type="button" className="ns-button ns-button-primary" onClick={() => refetch()}>Try again</button>
            </div>
          )}
          {classEmpty && (
            <div className="ns-empty">
              <BookOpen size={34} aria-hidden="true" />
              <h3>Class {classLevel} notes are being prepared</h3>
              <p>Message us on WhatsApp and we&apos;ll tell you the moment they&apos;re live.</p>
              {soon && <a className="ns-button ns-button-primary" href={soon} target="_blank" rel="noreferrer"><MessageCircle size={18} /> Ask us on WhatsApp</a>}
            </div>
          )}
          {!isLoading && !isError && !classEmpty && shown.length === 0 && (
            <div className="ns-empty">
              <BookOpen size={34} aria-hidden="true" />
              <h3>No notes uploaded yet for this subject</h3>
              <p>Try another subject, or ask us what&apos;s coming next.</p>
              {help && <a className="ns-button ns-button-quiet" href={help} target="_blank" rel="noreferrer"><MessageCircle size={18} /> Ask us on WhatsApp</a>}
            </div>
          )}
          {shown.length > 0 && <div className="ns-grid">{shown.map((note) => <NoteCard key={note.id} note={note} />)}</div>}
        </section>

        <section className="ns-value" aria-labelledby="value-title">
          <div className="ns-value-inner">
            <Reveal className="ns-value-copy">
              <span className="ns-eyebrow">WHY THIS IS FULL PAISA VASOOL</span>
              <h2 id="value-title">One payment.<br /><em>Whole class. Every subject.</em></h2>
              <p className="ns-value-price">Very affordable price. Seen only when you check out.</p>
              <button type="button" className="ns-button ns-button-primary" onClick={() => navigate(`/notes/checkout?class=${classLevel}`)}>Unlock Class {classLevel} notes <ArrowRight size={18} /></button>
              {settings.guaranteeText && <p className="ns-guarantee"><ShieldCheck size={16} aria-hidden="true" /> {settings.guaranteeText}</p>}
            </Reveal>
            <Reveal className="ns-value-list" delay={0.08}>
              <ul>{VALUE_LINES.map((line) => <li key={line}><span><Check size={15} aria-hidden="true" /></span>{line}</li>)}</ul>
              <div className="ns-compare" role="group" aria-label="Comparison">
                <div className="ns-compare-bad"><b><X size={15} aria-hidden="true" /> Random PDFs from the internet</b><span>Unorganised, unchecked</span></div>
                <div className="ns-compare-good"><b><Check size={15} aria-hidden="true" /> Vettri notes</b><span>Organised by subject, made with educators</span></div>
              </div>
            </Reveal>
          </div>
        </section>

        <section className="ns-how" id="how">
          <Reveal className="ns-section-title">
            <span className="ns-eyebrow">HOW IT WORKS</span>
            <h2>Three steps to<br /><em>start reading.</em></h2>
          </Reveal>
          <ol className="ns-steps">
            {[
              [CreditCard, 'Pay with any UPI app', 'Scan the QR or tap “Open in UPI app”.'],
              [Upload, 'Upload your screenshot', 'Takes 30 seconds.'],
              [BadgeCheck, 'Start reading', `Once verified, every note in your class opens in your library.${verifySuffix}`],
            ].map(([Icon, title, text], index) => (
              <motion.li key={title} variants={reveal} initial="hidden" whileInView="visible" viewport={{ once: true, amount: 0.3 }} transition={{ delay: index * 0.07 }}>
                <span className="ns-step-no">0{index + 1}</span><Icon size={26} aria-hidden="true" /><h3>{title}</h3><p>{text}</p>
              </motion.li>
            ))}
          </ol>
        </section>

        <section className="ns-trust" aria-label="About the notes">
          <div><ShieldCheck size={22} /><b>Since 2003</b><span>Teaching Tamil Nadu students</span></div>
          <div><BookOpen size={22} /><b>Prepared with educators</b><span>Clear, exam-focused notes</span></div>
          <div><BadgeCheck size={22} /><b>Checked by real people</b><span>Every payment is verified by hand</span></div>
        </section>

        <section className="ns-faq" id="faq">
          <Reveal className="ns-section-title"><span className="ns-eyebrow">QUESTIONS</span><h2>Good to <em>know.</em></h2></Reveal>
          <div className="ns-faq-list">{faq.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}</div>
          {settings.supportText && <p className="ns-support-text">{settings.supportText}</p>}
        </section>

        <div className="ns-sticky-bar">
          <button type="button" className="ns-button ns-button-primary" onClick={unlock}>Unlock Class {classLevel} notes <ArrowRight size={18} /></button>
          {help && <a className="ns-sticky-wa" href={help} target="_blank" rel="noreferrer" aria-label="Ask us on WhatsApp"><MessageCircle size={22} /></a>}
        </div>
      </NotesShell>
    </MotionConfig>
  );
}
