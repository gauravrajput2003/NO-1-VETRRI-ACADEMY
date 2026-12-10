/**
 * Cloudinary implementation of the Notes storage provider interface:
 *
 *   upload({ buffer, kind, folder, filename, mimetype }) -> asset
 *   signedUrl(asset, { expiresInSeconds })               -> { url, expiresAt }
 *   remove(asset)                                        -> boolean
 *
 * An "asset" is { provider, publicId, resourceType, deliveryType, format, bytes, url? }.
 *
 * Free-plan rules baked in here:
 *  - PDFs / screenshots are `authenticated` (no public URL works) and are never transformed.
 *  - Covers are resized ONCE on upload (<=600px wide, JPEG); no derived sizes are ever requested.
 *  - Expiring links use the API download URL (verified in scripts/cloudinarySmoke.js).
 */
const cloudinary = require('../../config/cloudinary');
const { errorCrit, logDev } = require('../../utils/logger');

const root = () => (process.env.NOTES_STORAGE_ROOT || 'vettri').replace(/^\/+|\/+$/g, '');

const KINDS = {
  // Private, original file only.
  pdf: { resourceType: 'raw', deliveryType: 'authenticated' },
  // Private. resourceType is chosen from the mimetype (images stay `image`, PDFs `raw`).
  screenshot: { resourceType: null, deliveryType: 'authenticated' },
  // Public marketing image, resized once at upload time.
  cover: {
    resourceType: 'image',
    deliveryType: 'upload',
    options: { transformation: [{ width: 600, crop: 'limit', quality: 80 }], format: 'jpg' },
  },
  // Public image uploaded as-is (UPI QR). No transformation so the QR stays scannable.
  publicImage: { resourceType: 'image', deliveryType: 'upload' },
};

const toFriendlyError = (error) => {
  const err = new Error(error?.message || 'Storage upload failed');
  err.status = error?.http_code && error.http_code < 500 ? 400 : 502;
  err.storageError = true;
  return err;
};

const upload = ({ buffer, kind, folder, filename, mimetype = '' }) => new Promise((resolve, reject) => {
  const spec = KINDS[kind];
  if (!spec) return reject(new Error(`Unknown storage kind: ${kind}`));
  if (!buffer?.length) return reject(new Error('No file data provided'));
  const resourceType = spec.resourceType || (mimetype.startsWith('image/') ? 'image' : 'raw');
  const options = {
    folder: `${root()}/${folder}`.replace(/\/+/g, '/'),
    resource_type: resourceType,
    type: spec.deliveryType,
    public_id: filename,
    use_filename: false,
    unique_filename: false,
    overwrite: false,
    ...(spec.options || {}),
  };
  const stream = cloudinary.uploader.upload_stream(options, (error, result) => {
    if (error) {
      errorCrit('[NotesStorage] upload failed:', error.message);
      return reject(toFriendlyError(error));
    }
    logDev('[NotesStorage] uploaded', result.public_id);
    resolve({
      provider: 'cloudinary',
      publicId: result.public_id,
      resourceType: result.resource_type,
      deliveryType: result.type,
      format: result.format || '',
      bytes: result.bytes,
      ...(spec.deliveryType === 'upload' ? { url: result.secure_url } : {}),
    });
  });
  stream.end(buffer);
});

const signedUrl = (asset, { expiresInSeconds = 600 } = {}) => {
  if (!asset?.publicId) throw new Error('Asset has no stored file');
  const expiresAt = Math.floor(Date.now() / 1000) + expiresInSeconds;
  const url = cloudinary.utils.private_download_url(
    asset.publicId,
    asset.resourceType === 'raw' ? '' : (asset.format || ''),
    { resource_type: asset.resourceType, type: asset.deliveryType || 'authenticated', expires_at: expiresAt },
  );
  return { url, expiresAt: new Date(expiresAt * 1000) };
};

const remove = async (asset) => {
  if (!asset?.publicId) return false;
  try {
    const result = await cloudinary.uploader.destroy(asset.publicId, {
      resource_type: asset.resourceType || 'raw',
      type: asset.deliveryType || 'authenticated',
      invalidate: true,
    });
    return result?.result === 'ok' || result?.result === 'not found';
  } catch (error) {
    errorCrit('[NotesStorage] delete failed:', error.message);
    return false;
  }
};

module.exports = { name: 'cloudinary', upload, signedUrl, remove };
