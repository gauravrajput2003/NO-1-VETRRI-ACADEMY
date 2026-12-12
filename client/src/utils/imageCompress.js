import { COPY } from '../pages/notes/notesCopy';

// Client-side image compression (saves upload time and Cloudinary storage).
const loadBitmap = async (file) => {
  if (window.createImageBitmap) {
    try { return await createImageBitmap(file); } catch { /* fall through to <img> */ }
  }
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('unreadable')); };
    img.src = url;
  });
};

/**
 * Resize so the longest side is <= maxSide and re-encode as JPEG.
 * Returns the original file if it is already smaller than the result.
 */
export async function compressImage(file, { maxSide = 1600, quality = 0.7 } = {}) {
  if (!file.type.startsWith('image/')) return file;
  let bitmap;
  try { bitmap = await loadBitmap(file); } catch {
    throw new Error(COPY.errors.imageUnreadable);
  }
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff'; // JPEG has no transparency
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
  if (!blob) return file;
  if (blob.size >= file.size && scale === 1 && file.type === 'image/jpeg') return file;
  const name = `${file.name.replace(/\.[^.]+$/, '') || 'image'}.jpg`;
  return new File([blob], name, { type: 'image/jpeg', lastModified: Date.now() });
}

export const formatBytes = (bytes = 0) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
};