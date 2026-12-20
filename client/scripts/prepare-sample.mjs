/**
 * Prepares the free samples for the notes store:  npm run optimize:sample   (from client/)
 *
 *  INPUTS (never modified):
 *    cbse    public/notes/cbsemaths/Sample 10th Cbse Maths E-book.pdf
 *    matric  public/notes/matricmaths/Sample-10th-Matriculation- maths -Ebook.pdf
 *  OUTPUT for each board:
 *    public/notes/samples/<board>-maths-class10-sample.v1.pdf        clean name, no spaces; bump v1 -> v2 when the book changes
 *    public/notes/samples/<board>-maths-class10-sample.v1-p1.webp    first-page preview (shown instantly while the reader loads)
 *  and src/pages/notes/sampleMeta.json with the real size / pages / hashes read from each file (used by the site).
 *
 * Optimising: if Ghostscript (gs) and qpdf are installed a file over 15 MB is compressed (/ebook) and linearised.
 * Without them (or when the file is already small) the output is a byte-for-byte copy. Force with --optimize.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(root, 'public/notes/samples');
const META = path.join(root, 'src/pages/notes/sampleMeta.json');
const VERSION = 'v1';
const SAMPLES = {
  cbse: 'public/notes/cbsemaths/Sample 10th Cbse Maths E-book.pdf',
  matric: 'public/notes/matricmaths/Sample-10th-Matriculation- maths -Ebook.pdf',
};
const LIMIT_OPTIMIZE = 15 * 1024 * 1024; // optimise automatically above this size
const LIMIT_STOP = 25 * 1024 * 1024; // stop and ask a human above this size (after optimising)

const sha256 = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const has = (cmd) => spawnSync(cmd, ['--version'], { stdio: 'ignore', shell: false }).status === 0;
const mb = (n) => `${(n / 1024 / 1024).toFixed(2)} MB`;
const pdfjs = await import(pathToFileURL(path.join(root, 'node_modules/pdfjs-dist/legacy/build/pdf.mjs')).href);
const { createCanvas, loadImage } = await import(pathToFileURL(path.join(root, 'node_modules/@napi-rs/canvas/index.js')).href).catch(() => import('@napi-rs/canvas'));
fs.mkdirSync(OUT_DIR, { recursive: true });

async function prepare(board, relInput) {
  const INPUT = path.join(root, relInput);
  if (!fs.existsSync(INPUT)) throw new Error(`Original not found:\n  ${INPUT}`);
  const base = `${board}-maths-class10-sample.${VERSION}`;
  const OUT_PDF = path.join(OUT_DIR, `${base}.pdf`);
  const originalBytes = fs.statSync(INPUT).size;
  const originalHash = sha256(INPUT);
  console.log(`[${board}] original: ${mb(originalBytes)}  sha256 ${originalHash}`);

  const wantOptimize = process.argv.includes('--optimize') || originalBytes > LIMIT_OPTIMIZE;
  const gs = ['gswin64c', 'gs'].find(has);
  let optimized = false;
  if (wantOptimize && gs && has('qpdf')) {
    const tmp = path.join(OUT_DIR, `${base}.tmp.pdf`);
    const run1 = spawnSync(gs, ['-sDEVICE=pdfwrite', '-dPDFSETTINGS=/ebook', '-dNOPAUSE', '-dBATCH', '-dQUIET', '-dColorConversionStrategy=/LeaveColorUnchanged', `-sOutputFile=${tmp}`, INPUT], { stdio: 'inherit' });
    const run2 = run1.status === 0 && spawnSync('qpdf', ['--linearize', tmp, OUT_PDF], { stdio: 'inherit' });
    fs.rmSync(tmp, { force: true });
    if (!run2 || run2.status > 1) throw new Error('Optimising failed; nothing was written.');
    optimized = true;
  } else {
    if (wantOptimize) console.warn('Ghostscript and/or qpdf not found. Copying the file unchanged.\n  Install both, then run:  npm run optimize:sample -- --optimize');
    fs.copyFileSync(INPUT, OUT_PDF);
  }
  const servedBytes = fs.statSync(OUT_PDF).size;
  const servedHash = sha256(OUT_PDF);
  console.log(`[${board}] served:   ${mb(servedBytes)}  sha256 ${servedHash}  (${optimized ? 'optimised + linearised' : 'byte-for-byte copy'})`);
  if (servedBytes > LIMIT_STOP) { console.error(`STOP: ${mb(servedBytes)} is over 25 MB even after optimising. Ask before shipping this file.`); process.exit(2); }

  // read the real file: pages, outline, text vs scanned
  const doc = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(OUT_PDF)), useSystemFonts: true, verbosity: 0 }).promise;
  const outline = await doc.getOutline();
  const first = await doc.getPage(1);
  const size = first.getViewport({ scale: 1 });
  const text = await first.getTextContent();
  const scanned = text.items.reduce((s, i) => s + (i.str?.length || 0), 0) < 20;

  // first-page preview (720px wide WebP)
  const viewport = first.getViewport({ scale: 720 / size.width });
  const { canvas, context } = doc.canvasFactory.create(Math.ceil(viewport.width), Math.ceil(viewport.height));
  await first.render({ canvasContext: context, canvas, viewport }).promise;
  const webp = await canvas.encode('webp', 80);
  fs.writeFileSync(path.join(OUT_DIR, `${base}-p1.webp`), webp);
  console.log(`[${board}] pages: ${doc.numPages} | outline: ${outline?.length ? 'yes' : 'no'} | ${scanned ? 'scanned images' : 'real text'} | preview ${(webp.length / 1024).toFixed(0)} KB`);

  const entry = {
    version: VERSION,
    source: path.basename(INPUT),
    url: `/notes/samples/${base}.pdf`,
    previewUrl: `/notes/samples/${base}-p1.webp`,
    previewWidth: canvas.width,
    previewHeight: canvas.height,
    bytes: servedBytes,
    pages: doc.numPages,
    pageWidth: Math.round(size.width),
    pageHeight: Math.round(size.height),
    hasOutline: Boolean(outline && outline.length),
    scannedImages: scanned,
    sha256: servedHash,
    originalBytes,
    originalSha256: originalHash,
    optimized,
  };
  await doc.cleanup?.();
  return entry;
}

const meta = {};
for (const [board, input] of Object.entries(SAMPLES)) meta[board] = await prepare(board, input);

// hero covers -> WebP (smaller, with real width/height so the page does not jump while loading)
meta.covers = {};
for (const name of ['cbse-cover', 'matriculation-cover']) {
  const src = path.join(root, `public/notes/cbsemaths/${name}.jpeg`);
  if (!fs.existsSync(src)) continue;
  const img = await loadImage(src);
  const width = Math.min(520, img.width);
  const height = Math.round((img.height * width) / img.width);
  const cv = createCanvas(width, height);
  cv.getContext('2d').drawImage(img, 0, 0, width, height);
  const buf = await cv.encode('webp', 82);
  fs.writeFileSync(path.join(root, `public/notes/cbsemaths/${name}.webp`), buf);
  meta.covers[name] = { url: `/notes/cbsemaths/${name}.webp`, width, height, bytes: buf.length, jpegBytes: fs.statSync(src).size };
}
// small logo for the notes pages (the original PNG is 336 KB for a 46 px image)
{
  const img = await loadImage(path.join(root, 'src/assets/academy-logo.png'));
  const cv = createCanvas(96, Math.round((img.height * 96) / img.width));
  cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
  fs.writeFileSync(path.join(root, 'src/pages/notes/academy-logo-96.webp'), await cv.encode('webp', 85));
}

fs.writeFileSync(META, `${JSON.stringify(meta, null, 2)}\n`);
console.log(`Wrote ${path.relative(root, META)}`);
process.exit(0);
