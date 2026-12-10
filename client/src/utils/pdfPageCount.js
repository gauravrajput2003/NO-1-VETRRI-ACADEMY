// Counts pages in the browser so the server never has to parse PDFs. pdf.js is loaded on demand.
export async function countPdfPages(file) {
  try {
    const [{ getDocument, GlobalWorkerOptions }, worker] = await Promise.all([
      import('pdfjs-dist'),
      import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
    ]);
    GlobalWorkerOptions.workerSrc = worker.default;
    const task = getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
    const pdf = await task.promise;
    const pages = pdf.numPages;
    await task.destroy(); // frees the worker (the loading task owns the document)
    return pages;
  } catch (error) {
    console.warn('[notes] Could not count PDF pages (optional):', error?.message || error);
    return 0; // page count is optional metadata
  }
}