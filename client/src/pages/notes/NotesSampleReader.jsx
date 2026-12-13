import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { ArrowLeft, Download, ExternalLink, Loader2, MessageCircle, Minus, Moon, Plus } from 'lucide-react';
import { whatsappLink } from '../../services/notesApi';
import { useNotesSettings } from './useNotesSettings';
import { SAMPLE_FILES, formatMb } from './notesConfig';
import { COPY } from './notesCopy';
import './notes-store.css';

GlobalWorkerOptions.workerSrc = workerUrl;

const GAP = 12;
const MIN_ZOOM = 1;
const MAX_ZOOM = 3;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const storageKey = (board) => `ns-sample-page-${board}`;
const readSaved = (board) => { try { return Number(localStorage.getItem(storageKey(board))) || 0; } catch { return 0; } };
const writeSaved = (board, page) => { try { localStorage.setItem(storageKey(board), String(page)); } catch { /* private mode: fine */ } };
// Old / low-memory phones get a lower pixel density so the page cannot run out of memory.
const pixelRatio = () => Math.min(window.devicePixelRatio || 1, (navigator.deviceMemory && navigator.deviceMemory <= 2) ? 1.5 : 2);

/** One page. Real canvas only while `active` (the page in view and the ones next to it). Everything else is an empty box. */
function PageBox({ doc, n, width, height, active, dpr, preview, onPaint }) {
  const canvasRef = useRef(null);
  const [painted, setPainted] = useState(false);

  useEffect(() => {
    if (!active || !doc) return undefined;
    let cancelled = false; let task; let page;
    (async () => {
      try {
        page = await doc.getPage(n);
        if (cancelled || !canvasRef.current) return;
        const natural = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: (width / natural.width) * dpr });
        const canvas = canvasRef.current;
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        task = page.render({ canvasContext: canvas.getContext('2d'), canvas, viewport });
        await task.promise;
        if (cancelled) return;
        setPainted(true);
        onPaint?.(n, natural.height / natural.width);
      } catch (error) { /* a cancelled render is normal while scrolling */ } finally { page?.cleanup?.(); }
    })();
    return () => { cancelled = true; task?.cancel?.(); };
  }, [active, doc, n, width, dpr, onPaint]);

  // Free the picture memory as soon as the page is far away.
  useEffect(() => {
    if (active) return undefined;
    setPainted(false);
    return undefined;
  }, [active]);

  return (
    <div className="nr-box" data-page={n} style={{ width, height }} aria-label={COPY.viewer.page(n)} role="group">
      {n === 1 && preview && !painted && <img src={preview.url} width={preview.width} height={preview.height} alt="" decoding="async" fetchPriority="high" />}
      {!painted && n !== 1 && <div className="nr-skeleton" aria-hidden="true" />}
      {active && <canvas ref={canvasRef} style={{ visibility: painted ? 'visible' : 'hidden' }} role="img" aria-label={`Page ${n}`} />}
      <span className="nr-no" aria-hidden="true">{n}</span>
    </div>
  );
}

export default function NotesSampleReader() {
  const { board = 'cbse' } = useParams();
  const sample = SAMPLE_FILES[board];
  if (!sample) return <Navigate to="/notes" replace />;
  return <Reader sample={sample} board={board} />;
}

function Reader({ sample, board }) {
  const navigate = useNavigate();
  const settings = useNotesSettings();
  const R = COPY.reader;
  const total = sample.pages;
  const ratioRef = useRef(sample.pageHeight / sample.pageWidth);
  const [doc, setDoc] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [percent, setPercent] = useState(0);
  const [firstPainted, setFirstPainted] = useState(false);
  const [ratio, setRatio] = useState(sample.pageHeight / sample.pageWidth);
  const [zoom, setZoom] = useState(1);
  const [night, setNight] = useState(false);
  const [current, setCurrent] = useState(1);
  const [goto, setGoto] = useState('');
  const [resume, setResume] = useState(() => { const saved = readSaved(board); return saved > 1 && saved <= total ? saved : 0; });
  const [stageWidth, setStageWidth] = useState(() => (typeof window === 'undefined' ? 360 : window.innerWidth));
  const stageRef = useRef(null);
  const pagesRef = useRef(null);
  const zoomRef = useRef(1);
  const dpr = useMemo(pixelRatio, []);
  const wa = whatsappLink(settings.whatsappNumber, COPY.whatsapp.question);
  const checkoutPath = `/notes/checkout?class=10&edition=${board}`;

  // ── open the file with range requests; do NOT pull the whole book up front ──────
  useEffect(() => {
    let active = true;
    setError(''); setDoc(null); setPercent(0);
    const task = getDocument({
      url: new URL(sample.url, window.location.origin).href,
      rangeChunkSize: 262144,
      disableAutoFetch: true, // only fetch pages when they are needed
      // The file is not linearised (no qpdf here). With streaming on, pdf.js also starts one full download of the
      // whole book and waits for it, so on a slow phone page 1 took ~28 s. Ranges only: page 1 in a few seconds.
      // After the file is linearised with `npm run optimize:sample -- --optimize` streaming can be switched back on.
      disableStream: !sample.optimized,
      disableRange: false,
      isEvalSupported: false,
    });
    task.onProgress = ({ loaded, total: size }) => { if (active && size) setPercent(Math.min(100, Math.round((loaded / size) * 100))); };
    task.promise.then((pdf) => { if (active) setDoc(pdf); }).catch(() => { if (active) setError(R.loadFailed); });
    return () => { active = false; task.destroy(); };
  }, [sample.url, sample.optimized, attempt, R.loadFailed]);

  // ── layout: fit to width, then zoom ────────────────────────────────────────────
  useEffect(() => {
    const node = stageRef.current;
    if (!node) return undefined;
    const observer = new ResizeObserver(([entry]) => setStageWidth(Math.floor(entry.contentRect.width)));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const fitWidth = Math.max(240, Math.min(stageWidth, 860) - (stageWidth < 640 ? 8 : 24));
  zoomRef.current = zoom;
  const width = Math.round(fitWidth * zoom);
  const height = Math.round(width * ratio);
  const step = height + GAP;

  // which page is in view (cheap: one number from scroll position)
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const top = pagesRef.current ? pagesRef.current.getBoundingClientRect().top + window.scrollY : 0;
      const mid = window.scrollY + window.innerHeight * 0.45 - top;
      setCurrent(clamp(Math.floor(mid / step) + 1, 1, total));
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update); };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => { window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll); if (frame) cancelAnimationFrame(frame); };
  }, [step, total]);

  // remember the last page (after the reader stops moving for a moment)
  useEffect(() => {
    if (current <= 1) return undefined;
    const id = setTimeout(() => writeSaved(board, current), 500);
    return () => clearTimeout(id);
  }, [current, board]);

  // ── pinch zoom: scale smoothly while fingers move, re-render sharp when they lift ──
  useEffect(() => {
    const node = stageRef.current;
    if (!node) return undefined;
    let startDistance = 0; let startZoom = 1; let live = 1;
    const distance = (touches) => Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY);
    const onStart = (e) => { if (e.touches.length === 2) { startDistance = distance(e.touches); startZoom = zoomRef.current; live = 1; } };
    const onMove = (e) => {
      if (e.touches.length !== 2 || !startDistance || !pagesRef.current) return;
      live = clamp((startZoom * distance(e.touches)) / startDistance, MIN_ZOOM, MAX_ZOOM) / startZoom;
      pagesRef.current.style.transform = `scale(${live})`;
    };
    const onEnd = (e) => {
      if (!startDistance || e.touches.length >= 2) return;
      startDistance = 0;
      if (pagesRef.current) pagesRef.current.style.transform = '';
      setZoom(clamp(Math.round(startZoom * live * 20) / 20, MIN_ZOOM, MAX_ZOOM));
    };
    node.addEventListener('touchstart', onStart, { passive: true });
    node.addEventListener('touchmove', onMove, { passive: true });
    node.addEventListener('touchend', onEnd, { passive: true });
    node.addEventListener('touchcancel', onEnd, { passive: true });
    return () => { node.removeEventListener('touchstart', onStart); node.removeEventListener('touchmove', onMove); node.removeEventListener('touchend', onEnd); node.removeEventListener('touchcancel', onEnd); };
  }, []);

  const onPaint = useCallback((n, pageRatio) => {
    if (n === 1) setFirstPainted(true);
    if (Math.abs(pageRatio - ratioRef.current) > 0.01 && n === 1) { ratioRef.current = pageRatio; setRatio(pageRatio); }
  }, []);

  const jump = (n) => {
    const page = clamp(Number(n) || 1, 1, total);
    document.querySelector(`[data-page="${page}"]`)?.scrollIntoView({ block: 'start' });
    setCurrent(page);
  };
  const submitGoto = (e) => { e.preventDefault(); if (goto) { jump(goto); setGoto(''); } };

  const preview = { url: sample.previewUrl, width: sample.previewWidth, height: sample.previewHeight };

  return (
    <main className={`ns-page nr-page${night ? ' nr-night' : ''}`}>
      <header className="nr-bar">
        <div className="nr-row nr-row-main">
          <Link to="/notes" className="nr-back"><ArrowLeft size={20} /> {R.back}</Link>
          <span className="nr-indicator" aria-live="polite">{R.page(current, total)}</span>
          <a className="nr-btn nr-btn-gold" href={sample.downloadUrl} download={sample.downloadName} aria-label={R.download}><Download size={19} /><span className="nr-btn-text">{R.download}</span></a>
        </div>
        <div className="nr-row">
          <button type="button" className="nr-btn" onClick={() => setZoom((z) => clamp(Math.round((z - 0.25) * 100) / 100, MIN_ZOOM, MAX_ZOOM))} aria-label={R.zoomOut} disabled={zoom <= MIN_ZOOM}><Minus size={19} /></button>
          <button type="button" className="nr-btn" onClick={() => setZoom((z) => clamp(Math.round((z + 0.25) * 100) / 100, MIN_ZOOM, MAX_ZOOM))} aria-label={R.zoomIn} disabled={zoom >= MAX_ZOOM}><Plus size={19} /></button>
          <button type="button" className={`nr-btn${night ? ' is-on' : ''}`} aria-pressed={night} onClick={() => setNight((v) => !v)}><Moon size={18} /><span className="nr-btn-text">{R.night}</span></button>
          <form className="nr-goto" onSubmit={submitGoto}>
            <input type="number" inputMode="numeric" min="1" max={total} value={goto} onChange={(e) => setGoto(e.target.value)} placeholder={`1-${total}`} aria-label={R.goTo} />
            <button type="submit" className="nr-btn">{R.go}</button>
          </form>
          <a className="nr-btn" href={sample.url} target="_blank" rel="noreferrer" aria-label={R.newTab}><ExternalLink size={18} /><span className="nr-btn-text">{R.newTab}</span></a>
        </div>
        {!firstPainted && !error && <div className="nr-progress" role="progressbar" aria-valuenow={percent} aria-valuemin="0" aria-valuemax="100"><i style={{ width: `${Math.max(6, percent)}%` }} /></div>}
      </header>

      {!firstPainted && !error && <p className="nr-status" role="status"><Loader2 className="ns-spin" size={18} /> {R.loading(total)}</p>}
      {error && (
        <div className="nr-end" role="alert">
          <p>{error}</p>
          <button type="button" className="ns-button ns-button-gold" onClick={() => setAttempt((a) => a + 1)}>{R.retry}</button>
          <a className="ns-button ns-button-quiet" href={sample.url} target="_blank" rel="noreferrer">{R.troubleLink}</a>
        </div>
      )}
      {resume > 0 && (
        <div className="nr-resume" role="status">
          <span>{R.continueFrom(resume)}</span>
          <button type="button" className="nr-btn nr-btn-gold" onClick={() => { const page = resume; setResume(0); requestAnimationFrame(() => jump(page)); }}>{R.continueFrom(resume)}</button>
          <button type="button" className="nr-btn" onClick={() => { setResume(0); writeSaved(board, 0); }}>{R.startOver}</button>
        </div>
      )}

      <div className="nr-stage" ref={stageRef}>
        <div className="nr-pages" ref={pagesRef}>
          {Array.from({ length: total }, (_, index) => {
            const n = index + 1;
            return <PageBox key={n} doc={doc} n={n} width={width} height={height} active={Boolean(doc) && Math.abs(n - current) <= 1} dpr={dpr} preview={preview} onPaint={onPaint} />;
          })}
        </div>
        <div className="nr-end">
          <h2>{R.endTitle}</h2>
          <button type="button" className="ns-button ns-button-gold" onClick={() => navigate(checkoutPath)}>{R.getNotes(10)}</button>
          {wa && <a className="ns-button ns-button-quiet" href={wa} target="_blank" rel="noreferrer"><MessageCircle size={18} /> {COPY.footer.whatsapp}</a>}
        </div>
        <p className="nr-trouble">{R.trouble} <a href={sample.url} target="_blank" rel="noreferrer">{R.troubleLink}</a> · {formatMb(sample.bytes)}</p>
      </div>

      <div className="nr-bottom">
        <button type="button" className="ns-button ns-button-gold" onClick={() => navigate(checkoutPath)}>{R.getNotes(10)}</button>
      </div>
    </main>
  );
}
