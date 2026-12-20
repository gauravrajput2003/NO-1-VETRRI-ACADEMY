import meta from './sampleMeta.json';

/**
 * Switches and file locations for the notes store (one place).
 *
 * CLASS_12_ENABLED: while false, Class 12 is hidden from every student page (tabs, text, checkout, buttons).
 * The admin Class 12 page and the server are not affected. Review the text in notesCopy.js before switching it on.
 */
export const CLASS_12_ENABLED = false;

/**
 * Free sample files. The numbers (size, pages, hashes) are READ FROM THE REAL FILE by
 * `npm run optimize:sample` and stored in sampleMeta.json. They are not typed in by hand.
 * Only the clean paths below are used by the site. The original with spaces in its name is never linked.
 */
export const SAMPLE_FILES = {
  cbse: {
    ...meta.cbse,
    board: 'cbse',
    readerPath: '/notes/sample/cbse',
    downloadName: 'Vettri-Class10-CBSE-Maths-Sample.pdf',
    // On Vercel this path is rewritten to the file and sent with Content-Disposition: attachment (see vercel.json).
    // The dev server has no rewrites, so it falls back to the plain file (the download attribute still names it).
    downloadUrl: import.meta.env.PROD ? '/notes/samples/download/Vettri-Class10-CBSE-Maths-Sample.pdf' : meta.cbse.url,
  },
  matric: {
    ...meta.matric,
    board: 'matric',
    readerPath: '/notes/sample/matric',
    downloadName: 'Vettri-Class10-Matric-Maths-Sample.pdf',
    downloadUrl: import.meta.env.PROD ? '/notes/samples/download/Vettri-Class10-Matric-Maths-Sample.pdf' : meta.matric.url,
  },
};

export const formatMb = (bytes) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

// Hero cover images (WebP) with their real sizes, so the page does not jump while they load.
export const COVERS = meta.covers;
