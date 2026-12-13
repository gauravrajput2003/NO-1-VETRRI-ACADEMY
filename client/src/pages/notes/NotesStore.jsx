import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { MotionConfig, motion } from 'framer-motion';
import {
  ArrowRight, BadgeCheck, BookOpen, Check, ClipboardCheck, Clock3, CreditCard, Download, FileText, History, Library, ListChecks,
  Lock, LockOpen, MessageCircle, Network, ShieldCheck, Sigma, Target, Upload, Users, X,
} from 'lucide-react';
import { fetchNotes, whatsappLink } from '../../services/notesApi';
import NotesShell from './NotesShell';
import SampleLink from './SampleLink';
import { useNotesSettings } from './useNotesSettings';
import { CLASS_12_ENABLED, COVERS, SAMPLE_FILES, formatMb } from './notesConfig';
import { COPY } from './notesCopy';

// Icon names used in notesCopy.js -> components. Text is never edited here; see notesCopy.js.
const ICONS = {
  users: Users, book: BookOpen, card: CreditCard, clock: Clock3, upload: Upload, badge: BadgeCheck, shield: ShieldCheck,
  network: Network, sigma: Sigma, list: ListChecks, clipboard: ClipboardCheck, target: Target, history: History, library: Library,
};

const LEVELS = CLASS_12_ENABLED ? [10, 12] : [10];
const reveal = { hidden: { opacity: 0, y: 18 }, visible: { opacity: 1, y: 0, transition: { duration: 0.45, ease: [0.22, 1, 0.36, 1] } } };
const BOARD_IDS = ['all', 'cbse', 'matric'];
const SAMPLE_BOARDS = ['cbse', 'matric']; // free samples shown side by side under the hero

const Reveal = ({ children, className, delay = 0 }) => (
  <motion.div className={className} variants={reveal} initial="hidden" whileInView="visible" viewport={{ once: true, amount: 0.2 }} transition={{ delay }}>{children}</motion.div>
);

function NoteCard({ note }) {
  const canRead = note.unlocked;
  const t = COPY.store;
  const checkout = `/notes/checkout?class=${note.classLevel}${note.classLevel === 10 && note.edition !== 'both' ? `&edition=${note.edition}` : ''}`;
  return (
    <article className={`ns-card${canRead ? '' : ' ns-card-locked'}${note.isSample ? ' ns-card-sample' : ''}`}>
      <div className="ns-card-cover">
        {note.coverUrl
          ? <img src={note.coverUrl} alt={t.cover(note.title)} loading="lazy" decoding="async" width="600" height="450" />
          : <div className="ns-card-cover-fallback" aria-hidden="true"><FileText size={42} /></div>}
        {note.isSample
          ? <span className="ns-badge ns-badge-sample"><LockOpen size={14} /> {t.badgeSample}</span>
          : canRead
            ? <span className="ns-badge ns-badge-open"><LockOpen size={14} /> {t.badgeOpen}</span>
            : <span className="ns-badge ns-badge-lock"><Lock size={14} /> {t.badgeLocked}</span>}
      </div>
      <div className="ns-card-body">
        <span className="ns-card-meta">{t.cardMeta(note.subject, note.classLevel, t.boardNames[note.edition])}</span>
        <h3>{note.title}</h3>
        {note.description && <p>{note.description}</p>}
        <div className="ns-card-foot">
          {note.pageCount > 0 && <small>{t.pages(note.pageCount)}</small>}
          {canRead
            ? <Link className="ns-link-button" to={`/notes/read/${note.id}`}>{note.isSample ? t.readSample : t.readNow} <ArrowRight size={16} /></Link>
            : <Link className="ns-link-button ns-link-muted" to={checkout}>{t.getNotes(note.classLevel)} <ArrowRight size={16} /></Link>}
        </div>
      </div>
    </article>
  );
}

const CardSkeleton = () => <div className="ns-card ns-skeleton" aria-hidden="true"><div className="ns-card-cover" /><div className="ns-card-body"><i /><i /><i className="short" /></div></div>;

const buildFaq = ({ verificationTime }) => {
  const f = COPY.faq;
  return [
    f.sample,
    f.afterPay,
    [f.howLong[0], verificationTime ? f.howLongTime(verificationTime) : f.howLongDefault],
    f.locked,
    f.download,
    f.board,
    f.parent,
  ];
};

export default function NotesStore() {
  const navigate = useNavigate();
  const settings = useNotesSettings();
  const [classLevel, setClassLevel] = useState(10);
  const [board, setBoard] = useState('all');
  const [subject, setSubject] = useState('all');
  const t = COPY.store;
  const sample = SAMPLE_FILES.cbse; // hero / bar / header always offer the CBSE sample
  const sampleSize = formatMb(sample.bytes);
  const coverCbse = COVERS['cbse-cover'];
  const coverMatric = COVERS['matriculation-cover'];

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['notes', 'list'],
    queryFn: () => fetchNotes(),
    staleTime: 2 * 60 * 1000,
  });

  const allNotes = data?.notes;
  const classNotes = useMemo(() => (allNotes || []).filter((n) => n.classLevel === classLevel && LEVELS.includes(n.classLevel)), [allNotes, classLevel]);
  const boardNotes = useMemo(
    () => (classLevel === 10 && board !== 'all' ? classNotes.filter((n) => n.edition === board || n.edition === 'both') : classNotes),
    [classNotes, classLevel, board],
  );
  const subjects = useMemo(() => {
    const counts = {};
    boardNotes.forEach((n) => { counts[n.subject] = (counts[n.subject] || 0) + 1; });
    return Object.entries(counts).map(([name, count]) => ({ name, count }));
  }, [boardNotes]);
  // Free samples first so they are the first thing a visitor can open.
  const shown = useMemo(() => {
    const list = subject === 'all' ? boardNotes : boardNotes.filter((n) => n.subject === subject);
    return [...list].sort((a, b) => Number(b.isSample) - Number(a.isSample));
  }, [boardNotes, subject]);
  const allUnlocked = classNotes.length > 0 && classNotes.every((n) => n.unlocked);

  const choose = (level) => { setClassLevel(level); setBoard('all'); setSubject('all'); };
  const unlock = () => navigate(`/notes/checkout?class=${classLevel}${classLevel === 10 && board !== 'all' ? `&edition=${board}` : ''}`);
  const help = whatsappLink(settings.whatsappNumber, COPY.whatsapp.question);
  const soon = whatsappLink(settings.whatsappNumber, COPY.whatsapp.soon(classLevel));
  const inside = classLevel === 10 ? COPY.inside.class10 : COPY.inside.other;
  const faq = buildFaq({ verificationTime: settings.verificationTime });
  const classEmpty = !isLoading && !isError && classNotes.length === 0;
  const whatItems = COPY.what.items.map((item, index, all) => (
    index === all.length - 1 && settings.verificationTime ? { ...item, text: item.text + COPY.what.usually(settings.verificationTime) } : item
  ));

  return (
    <MotionConfig reducedMotion="user">
      <NotesShell title={CLASS_12_ENABLED ? 'Class 10 and 12 Board Exam Notes' : 'Class 10 Board Exam Notes'} stickyBar announce>
        <section className="ns-hero">
          <div className="ns-hero-copy">
            <span className="ns-eyebrow">{COPY.hero.eyebrow}</span>
            <h1>
              <span>{COPY.hero.h1[0]}</span><em>{COPY.hero.h1[1]}</em>
            </h1>
            {/* Hero text paints at once (no fade): it is the largest element on a phone screen. */}
            <p>{COPY.hero.sub}</p>
            <div className="ns-hero-actions">
              <SampleLink source="hero" className="ns-button ns-button-gold"><BookOpen size={20} aria-hidden="true" /> {COPY.hero.sample}</SampleLink>
              <a className="ns-button ns-button-quiet" href={sample.downloadUrl} download={sample.downloadName}><Download size={19} aria-hidden="true" /> {COPY.hero.download(sampleSize)}</a>
              <button type="button" className="ns-button ns-button-teal" onClick={() => navigate('/notes/checkout?class=10')}>{t.getNotes(10)} <ArrowRight size={18} /></button>
            </div>
            <p className="ns-hero-helper">{COPY.hero.helper}</p>
            <ul className="ns-hero-points">
              {COPY.hero.chips.map((chip, index) => {
                const Icon = [BookOpen, Check, CreditCard][index] || Check;
                return <li key={chip}><Icon aria-hidden="true" /> {chip}</li>;
              })}
            </ul>
          </div>
          <motion.div className="ns-hero-art" initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.6, delay: 0.1 }}>
            <div className="ns-hero-stage">
              <div className="ns-art-halo" /><div className="ns-art-orbit ns-orbit-a" /><div className="ns-art-orbit ns-orbit-b" />
              <div className="ns-hero-book ns-hero-book-back"><img src={coverMatric.url} width={coverMatric.width} height={coverMatric.height} alt="" loading="lazy" decoding="async" /></div>
              <div className="ns-hero-book"><img src={coverCbse.url} width={coverCbse.width} height={coverCbse.height} alt={COPY.hero.imageAlt} fetchPriority="high" decoding="async" /></div>
            </div>
            <div className="ns-art-note"><span>{COPY.hero.badgeTop.map((n, i) => <span key={n}>{i > 0 && ' · '}{n}<sup>TH</sup></span>)}</span><small>{COPY.hero.badgeSmall}</small></div>
          </motion.div>
        </section>

        <section className="ns-sample" id="sample" aria-labelledby="sample-title">
          <div className="ns-section-title">
            <span className="ns-eyebrow">{COPY.sampleSection.eyebrow}</span>
            <h2 id="sample-title">{COPY.sampleSection.title}</h2>
            <p>{COPY.sampleSection.textBoth}</p>
          </div>
          <div className="ns-sample-cards">
            {SAMPLE_BOARDS.map((id) => {
              const file = SAMPLE_FILES[id];
              const book = COPY.sampleSection.book[id];
              const size = formatMb(file.bytes);
              return (
                <article key={id} className="ns-sample-card">
                  <SampleLink source="section" board={id} className="ns-sample-preview" aria-label={`${COPY.hero.sample}: ${book}`}>
                    <img src={file.previewUrl} width={file.previewWidth} height={file.previewHeight} alt={COPY.sampleSection.previewAlt(book)} loading="lazy" decoding="async" />
                  </SampleLink>
                  <h3>{COPY.sampleSection.cardTitle(book)}</h3>
                  <p className="ns-sample-meta">{COPY.sampleSection.cardMeta(file.pages, size)}</p>
                  <div className="ns-sample-actions">
                    <SampleLink source="section" board={id} className="ns-button ns-button-gold"><BookOpen size={20} aria-hidden="true" /> {COPY.hero.sample}</SampleLink>
                    <a className="ns-button ns-button-quiet" href={file.downloadUrl} download={file.downloadName}><Download size={19} aria-hidden="true" /> {COPY.hero.download(size)}</a>
                  </div>
                  <p className="ns-sample-fallback">{COPY.sampleSection.notStarting} <a href={file.url} target="_blank" rel="noreferrer">{COPY.sampleSection.openNewTab}</a></p>
                </article>
              );
            })}
          </div>
        </section>

        <section className="ns-what" aria-label={COPY.what.ariaLabel}>
          <ul>
            {whatItems.map(({ icon, title, text }) => {
              const Icon = ICONS[icon];
              return <li key={title}><span className="ns-what-icon"><Icon size={22} aria-hidden="true" /></span><div><h2>{title}</h2><p>{text}</p></div></li>;
            })}
          </ul>
        </section>

        <section className="ns-value-strip" aria-hidden="true"><span>{COPY.strip[0]}</span><i>✦</i><span>{COPY.strip[1]}</span><i>✦</i><span>{COPY.strip[2]}</span></section>

        <section className="ns-inside" aria-labelledby="inside-title">
          <Reveal className="ns-section-title">
            <span className="ns-eyebrow">{classLevel === 10 ? COPY.inside.eyebrow10 : COPY.inside.eyebrowOther}</span>
            <h2 id="inside-title">{COPY.inside.titleStart} <em>{COPY.inside.titleAccent}</em></h2>
            <p>{COPY.inside.sub}</p>
          </Reveal>
          <ul className="ns-inside-grid">
            {inside.map(({ icon, title, text }, index) => {
              const Icon = ICONS[icon];
              return (
                <motion.li key={title} variants={reveal} initial="hidden" whileInView="visible" viewport={{ once: true, amount: 0.3 }} transition={{ delay: Math.min(index * 0.05, 0.25) }}>
                  <span className="ns-inside-icon"><Icon size={22} aria-hidden="true" /></span>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </motion.li>
              );
            })}
          </ul>
        </section>

        <section className="ns-store" id="store" aria-labelledby="store-title">
          <Reveal className="ns-section-title">
            <span className="ns-eyebrow">{t.eyebrow}</span>
            <h2 id="store-title">{t.titleLine1}<br /><em>{t.titleLine2}</em></h2>
          </Reveal>

          {LEVELS.length > 1 && (
            <div className="ns-tabs" role="tablist" aria-label={t.classLabel}>
              {LEVELS.map((level) => (
                <button key={level} type="button" role="tab" aria-selected={classLevel === level} className={classLevel === level ? 'is-active' : ''} onClick={() => choose(level)}>Class {level}</button>
              ))}
            </div>
          )}

          {classLevel === 10 && (
            <div className="ns-chips" role="group" aria-label={t.boardLabel}>
              {BOARD_IDS.map((id) => <button key={id} type="button" aria-pressed={board === id} className={board === id ? 'is-active' : ''} onClick={() => { setBoard(id); setSubject('all'); }}>{t.boards[id]}</button>)}
            </div>
          )}
          {subjects.length > 0 && (
            <div className="ns-chips" role="group" aria-label={t.subjectLabel}>
              <button type="button" aria-pressed={subject === 'all'} className={subject === 'all' ? 'is-active' : ''} onClick={() => setSubject('all')}>{t.allSubjects}</button>
              {subjects.map((s) => <button key={s.name} type="button" aria-pressed={subject === s.name} className={subject === s.name ? 'is-active' : ''} onClick={() => setSubject(s.name)}>{s.name} <b>{s.count}</b></button>)}
            </div>
          )}

          {!allUnlocked && (
            <div className="ns-unlock-banner">
              <div>
                <strong>{t.banner.title(classLevel)}</strong>
                <span>{classLevel === 10 ? t.banner.textBoard : t.banner.textClass}</span>
              </div>
              <button type="button" className="ns-button ns-button-primary" onClick={unlock}>{t.getNotes(classLevel)} <ArrowRight size={18} /></button>
            </div>
          )}

          {isLoading && <div className="ns-grid" aria-busy="true" aria-label={t.loading}>{Array.from({ length: 6 }, (_, i) => <CardSkeleton key={i} />)}</div>}
          {isError && (
            <div className="ns-empty" role="alert">
              <h3>{t.loadErrorTitle}</h3><p>{t.loadErrorText}</p>
              <button type="button" className="ns-button ns-button-primary" onClick={() => refetch()}>{t.tryAgain}</button>
            </div>
          )}
          {classEmpty && (
            <div className="ns-empty">
              <BookOpen size={34} aria-hidden="true" />
              <h3>{t.comingSoonTitle(classLevel)}</h3>
              <p>{t.comingSoonText}</p>
              {soon && <a className="ns-button ns-button-primary" href={soon} target="_blank" rel="noreferrer"><MessageCircle size={18} /> {COPY.footer.whatsapp}</a>}
            </div>
          )}
          {!isLoading && !isError && !classEmpty && shown.length === 0 && (
            <div className="ns-empty">
              <BookOpen size={34} aria-hidden="true" />
              <h3>{t.noSubjectTitle}</h3>
              <p>{t.noSubjectText}</p>
              {help && <a className="ns-button ns-button-quiet" href={help} target="_blank" rel="noreferrer"><MessageCircle size={18} /> {COPY.footer.whatsapp}</a>}
            </div>
          )}
          {shown.length > 0 && <div className="ns-grid">{shown.map((note) => <NoteCard key={note.id} note={note} />)}</div>}
        </section>

        <section className="ns-value" aria-labelledby="value-title">
          <div className="ns-value-inner">
            <Reveal className="ns-value-copy">
              <span className="ns-eyebrow">{COPY.value.eyebrow}</span>
              <h2 id="value-title">{COPY.value.titleLine1}<br /><em>{COPY.value.titleLine2}</em></h2>
              <p className="ns-value-price">{COPY.value.priceNote}</p>
              <button type="button" className="ns-button ns-button-primary" onClick={() => navigate(`/notes/checkout?class=${classLevel}`)}>{t.getNotes(classLevel)} <ArrowRight size={18} /></button>
              {settings.guaranteeText && <p className="ns-guarantee"><ShieldCheck size={16} aria-hidden="true" /> {settings.guaranteeText}</p>}
            </Reveal>
            <Reveal className="ns-value-list" delay={0.08}>
              <ul>{COPY.value.lines.map((line) => <li key={line}><span><Check size={16} aria-hidden="true" /></span>{line}</li>)}</ul>
              <div className="ns-compare" role="group" aria-label={COPY.value.compareAria}>
                <div className="ns-compare-bad"><b><X size={16} aria-hidden="true" /> {COPY.value.bad.title}</b><span>{COPY.value.bad.text}</span></div>
                <div className="ns-compare-good"><b><Check size={16} aria-hidden="true" /> {COPY.value.good.title}</b><span>{COPY.value.good.text}</span></div>
              </div>
            </Reveal>
          </div>
        </section>

        <section className="ns-how" id="how">
          <Reveal className="ns-section-title">
            <span className="ns-eyebrow">{COPY.how.eyebrow}</span>
            <h2>{COPY.how.titleLine1}<br /><em>{COPY.how.titleLine2}</em></h2>
          </Reveal>
          <ol className="ns-steps">
            {COPY.how.steps.map(({ icon, title, text }, index, all) => {
              const Icon = ICONS[icon];
              const line = index === all.length - 1 && settings.verificationTime ? text + COPY.how.usually(settings.verificationTime) : text;
              return (
                <motion.li key={title} variants={reveal} initial="hidden" whileInView="visible" viewport={{ once: true, amount: 0.3 }} transition={{ delay: index * 0.07 }}>
                  <span className="ns-step-no" aria-hidden="true">0{index + 1}</span><Icon size={28} aria-hidden="true" /><h3>{title}</h3><p>{line}</p>
                </motion.li>
              );
            })}
          </ol>
        </section>

        <section className="ns-trust" aria-label={COPY.trustAria}>
          {COPY.trust.map(({ icon, title, text }) => {
            const Icon = ICONS[icon];
            return <div key={title}><Icon size={24} /><b>{title}</b><span>{text}</span></div>;
          })}
        </section>

        <section className="ns-faq" id="faq">
          <Reveal className="ns-section-title"><span className="ns-eyebrow">{COPY.faq.eyebrow}</span><h2>{COPY.faq.titleStart} <em>{COPY.faq.titleAccent}</em></h2></Reveal>
          <div className="ns-faq-list">{faq.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}</div>
          {settings.supportText && <p className="ns-support-text">{settings.supportText}</p>}
        </section>

        <div className="ns-sticky-bar">
          <SampleLink source="sticky" className="ns-button ns-button-gold"><BookOpen size={19} aria-hidden="true" /> {COPY.sticky.sample}</SampleLink>
          <button type="button" className="ns-button ns-button-quiet" onClick={unlock}>{COPY.sticky.get}</button>
        </div>
      </NotesShell>
    </MotionConfig>
  );
}
