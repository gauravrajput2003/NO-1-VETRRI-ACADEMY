/**
 * Storage provider selector for the Notes store.
 * To move to S3 / Cloudflare R2 later, add `s3Provider.js` exporting the same three
 * functions (upload, signedUrl, remove) and set NOTES_STORAGE_PROVIDER=s3.
 */
const providers = {
  cloudinary: () => require('./cloudinaryProvider'),
};

const name = () => (process.env.NOTES_STORAGE_PROVIDER || 'cloudinary').toLowerCase();

const provider = () => {
  const load = providers[name()];
  if (!load) throw new Error(`Unsupported NOTES_STORAGE_PROVIDER: ${name()}`);
  return load();
};

module.exports = {
  providerName: name,
  upload: (args) => provider().upload(args),
  signedUrl: (asset, options) => provider().signedUrl(asset, options),
  remove: (asset) => provider().remove(asset),
};
