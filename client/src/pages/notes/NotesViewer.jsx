import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { ArrowLeft, Download, Loader2, Lock, Minus, Plus, RefreshCw } from 'lucide-react';
import api from '../../services/api';
import { errorMessage, openNote } from '../../services/notesApi';
import NotesShell from './NotesShell';
import { useNotesAuth } from './NotesAuthContext';
import { COPY } from './notesCopy';

GlobalWorkerOptions.workerSrc = workerUrl;

// Faint repeating watermark with the student's phone number (a deterrent, not DRM).
const watermarkImage = (text) => {
  if (!text) return 'none';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="260" height="180"><text x="130" y="90" fill="rgba(20,40,38,0.09)" font-family="sans-serif" font-size="20" font-weight="700" text-anchor="middle" transform="rotate(-24 130 90)">${text}</text></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
};

function PdfPage({ doc, pageNumber, scale, placeholderHeight, watermark }) {
  const holder = useRef(null);
  const canvas = useRef(null);
  const [visible, setVisible] = useState(false);
  const [height, setHeight] = useState(null);

  useEffect(() => {
    const node = holder.current;
    if (!node || !('IntersectionObserver' in window)) { setVisible(true); return undefined; }
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { rootMargin: '700px 0px' });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  // Renders from the in-memory document. No network request happens here.
  useEffect(() => {
    if (!visible) return undefined;
    let task; let cancelled = false;
    (async () => {
      try {
        const page = await doc.getPage(pageNumber);
        if (cancelled || !canvas.current) return;
        const viewport = page.getViewport({ scale });
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const el = canvas.current;
        el.width = Math.floor(viewport.width * dpr);
        el.height = Math.floor(viewport.height * dpr);
        el.style.width = `${viewport.width}px`;
        el.style.height = `${viewport.height}px`;
        setHeight(viewport.height);
        task = page.render({ canvas: el, canvasContext: el.getContext('2d'), viewport, transform: dpr === 1 ? null : [dpr, 0, 0, dpr, 0, 0] });
        await task.promise;
      } catch (error) { /* cancelled renders are expected while zooming/scrolling */ }
    })();
    return () => { cancelled = true; task?.cancel(); };
  }, [doc, pageNumber, scale, visible]);

  return (
    <div ref={holder} className="ns-pdf-page" style={{ minHeight: height || Math.round(placeholderHeight) }}>
      {visible ? <canvas ref={canvas} role="img" aria-label={COPY.viewer.page(pageNumber)} /> : null}
      <div className="ns-watermark" style={{ backgroundImage: watermarkImage(watermark) }} aria-hidden="true" />
      <span className="ns-pdf-pageno">{pageNumber}</span>
    </div>
  );
}

export default function NotesViewer() {
  const { id } = useParams();
  const [search] = useSearchParams();
  const isAdminPreview = search.get('as') === 'admin';
  const { student, ready } = useNotesAuth();

  // One signed-URL request per note. Reopening within the session reuses it (URL lives ~10 min).
  const access = useQuery({
    queryKey: isAdminPreview ? ['notes-admin', 'open', id] : ['notes-private', 'open', id, student?.id || 'anon'],
    queryFn: () => (isAdminPreview ? api.get(`/admin/notes/${id}/access`).then((r) => r.data) : openNote(id)),
    enabled: isAdminPreview || ready,
    staleTime: 8 * 60 * 1000,
    gcTime: 9 * 60 * 1000,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  const url = access.data?.url;
  const cache = useRef({ url: null, promise: null, buffer: null });
  const [doc, setDoc] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [zoom, setZoom] = useState(1);
  const [width, setWidth] = useState(0);
  const [baseSize, setBaseSize] = useState({ width: 612, height: 792 });
  const stage = useRef(null);

  // Download the PDF exactly once per open, keep the bytes in memory while mounted.
  useEffect(() => {
    if (!url) return undefined;
    if (cache.current.url !== url) {
      cache.current = {
        url,
        buffer: null,
        promise: fetch(url).then((response) => {
          if (!response.ok) throw new Error(response.status === 401 || response.status === 403 ? 'expired' : 'failed');
          return response.arrayBuffer();
        }),
      };
    }
    let active = true; let loading;
    setLoadError(''); setDoc(null);
    cache.current.promise.then(async (buffer) => {
      cache.current.buffer = buffer;
      if (!active) return;
      loading = getDocument({ data: new Uint8Array(buffer.slice(0)) }); // pdf.js takes ownership of its copy
      const pdf = await loading.promise;
      if (!active) { loading.destroy(); return; }
      const first = await pdf.getPage(1);
      const viewport = first.getViewport({ scale: 1 });
      setBaseSize({ width: viewport.width, height: viewport.height });
      setDoc(pdf);
    }).catch((error) => { if (active) setLoadError(error.message === 'expired' ? COPY.viewer.linkExpired : COPY.viewer.loadFailed); });
    return () => { active = false; loading?.destroy?.(); };
  }, [url]);

  useEffect(() => () => { cache.current = { url: null, promise: null, buffer: null }; }, []);

  useEffect(() => {
    const node = stage.current;
    if (!node) return undefined;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const scale = useMemo(() => (width ? Math.max(0.3, ((Math.min(width, 1000) - 16) / baseSize.width) * zoom) : 1), [width, baseSize.width, zoom]);

  const retry = useCallback(() => {
    cache.current = { url: null, promise: null, buffer: null };
    setLoadError('');
    access.refetch();
  }, [access]);

  const download = () => {
    if (!cache.current.buffer) return;
    const blob = new Blob([cache.current.buffer], { type: 'application/pdf' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `${(access.data?.note?.title || 'notes').replace(/[^\w\- ]+/g, '').trim() || 'notes'}.pdf`;
    document.body.appendChild(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 2000);
  };

  const status = access.error?.response?.status;
  const code = access.error?.response?.data?.code;
  const title = access.data?.note?.title || 'Notes';

  return (
    <NotesShell title={title} minimal>
      <section className="ns-viewer">
        <div className="ns-viewer-bar">
          <Link to={isAdminPreview ? '/admin/notes/class-10' : '/notes/my'} className="ns-back"><ArrowLeft size={16} /> {isAdminPreview ? COPY.viewer.backAdmin : COPY.viewer.backMine}</Link>
          <strong className="ns-viewer-title">{title}</strong>
          <div className="ns-viewer-tools">
            <button type="button" onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.2).toFixed(1)))} aria-label={COPY.viewer.zoomOut}><Minus size={16} /></button>
            <span aria-live="polite">{Math.round(zoom * 100)}%</span>
            <button type="button" onClick={() => setZoom((z) => Math.min(3, +(z + 0.2).toFixed(1)))} aria-label={COPY.viewer.zoomIn}><Plus size={16} /></button>
            <button type="button" onClick={download} disabled={!doc} aria-label={COPY.viewer.downloadAria}><Download size={16} /> <span className="ns-hide-sm">{COPY.viewer.download}</span></button>
          </div>
        </div>

        <div className="ns-viewer-stage" ref={stage}>
          {(access.isLoading || (url && !doc && !loadError)) && <div className="ns-viewer-state" role="status"><Loader2 className="ns-spin" size={28} /> {COPY.viewer.opening}</div>}

          {access.isError && (
            <div className="ns-viewer-state" role="alert">
              <Lock size={30} aria-hidden="true" />
              <h2>{status === 401 ? COPY.viewer.needLogin : code === 'LOCKED' ? COPY.viewer.locked : status === 429 ? COPY.viewer.waitTitle : COPY.viewer.unavailable}</h2>
              <p>{errorMessage(access.error)}</p>
              {status === 401 && <Link className="ns-button ns-button-primary" to="/notes/my">{COPY.viewer.login}</Link>}
              {code === 'LOCKED' && <Link className="ns-button ns-button-primary" to="/notes#store">{COPY.viewer.seeNotes}</Link>}
            </div>
          )}

          {loadError && (
            <div className="ns-viewer-state" role="alert">
              <p>{loadError}</p>
              <button type="button" className="ns-button ns-button-primary" onClick={retry}><RefreshCw size={16} /> {COPY.viewer.tryAgain}</button>
            </div>
          )}

          {doc && Array.from({ length: doc.numPages }, (_, index) => (
            <PdfPage key={index + 1} doc={doc} pageNumber={index + 1} scale={scale} placeholderHeight={baseSize.height * scale} watermark={access.data?.watermark} />
          ))}
        </div>
      </section>
    </NotesShell>
  );
}
