const NotesSettings = require('../models/NotesSettings');
const { normalizeWhatsapp, priceKey } = require('../utils/notesHelpers');

const getSettings = async () => NotesSettings.findOneAndUpdate(
  { key: 'default' },
  { $setOnInsert: { key: 'default' } },
  { new: true, upsert: true, setDefaultsOnInsert: true },
).lean();

// WhatsApp number comes from Settings; NOTES_WHATSAPP_NUMBER is only a fallback.
const resolveWhatsapp = (settings) => normalizeWhatsapp(settings?.whatsappNumber) || normalizeWhatsapp(process.env.NOTES_WHATSAPP_NUMBER);

const getPrice = (settings, classLevel) => Number(settings?.prices?.[priceKey(classLevel)]) || 0;

const buildUpiLink = (settings, amount) => {
  if (!settings.upiId) return '';
  const params = new URLSearchParams({ pa: settings.upiId, pn: settings.payeeName || 'No.1 Vettri Academy', am: String(amount), cu: 'INR' });
  return `upi://pay?${params.toString().replace(/\+/g, '%20')}`;
};

module.exports = { getSettings, resolveWhatsapp, getPrice, buildUpiLink };