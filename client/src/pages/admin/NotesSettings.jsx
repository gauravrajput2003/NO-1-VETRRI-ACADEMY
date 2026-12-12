import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Button, Card, Input, PageHeader, Skeleton, Textarea } from '../../design-system/components';
import { adminGetSettings, adminSaveSettings, adminUploadQr } from '../../services/notesAdminApi';
import { errorMessage } from '../../services/notesApi';
import { compressImage } from '../../utils/imageCompress';
import './notes-admin.css';

export default function NotesSettings() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ['notes-admin', 'settings'], queryFn: adminGetSettings, staleTime: 30 * 1000 });
  const settings = query.data?.settings;
  const [form, setForm] = useState({ upiId: '', payeeName: '', whatsappNumber: '', supportText: '', verificationHours: '24', verificationTime: '', guaranteeText: '' });
  useEffect(() => {
    if (settings) setForm({ upiId: settings.upiId, payeeName: settings.payeeName, whatsappNumber: settings.whatsappNumber, supportText: settings.supportText, verificationHours: String(settings.verificationHours), verificationTime: settings.verificationTime || '', guaranteeText: settings.guaranteeText || '' });
  }, [settings]);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const invalidate = () => { queryClient.invalidateQueries({ queryKey: ['notes-admin', 'settings'] }); queryClient.invalidateQueries({ queryKey: ['notes', 'settings'] }); };

  const save = useMutation({
    mutationFn: () => adminSaveSettings({ ...form, verificationHours: Number(form.verificationHours) }),
    onSuccess: () => { toast.success('Settings saved'); invalidate(); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const qr = useMutation({
    mutationFn: async (file) => { const body = new FormData(); body.append('qr', await compressImage(file, { maxSide: 1000, quality: 0.9 })); return adminUploadQr(body); },
    onSuccess: () => { toast.success('QR image updated'); invalidate(); },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <div className="na-page">
      <PageHeader eyebrow="Notes store" title="Notes settings" subtitle="Payment details students see at checkout. Class prices are set on each class page." />
      <Card title="Payment & support">
        {query.isLoading ? <Skeleton lines={5} /> : (
          <form className="na-form" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
            <div className="na-row">
              <Input label="UPI ID" value={form.upiId} onChange={set('upiId')} placeholder="name@bank" hint="Used for the Copy button and the “Open in UPI app” link." />
              <Input label="Payee name" value={form.payeeName} onChange={set('payeeName')} />
            </div>
            <div className="na-row">
              <Input label="WhatsApp number" value={form.whatsappNumber} onChange={set('whatsappNumber')} inputMode="tel" placeholder="919876543210" hint="With country code. Used for every “Message us” button in the notes store." />
              <Input label="Verification time (hours)" type="number" min="1" max="168" value={form.verificationHours} onChange={set('verificationHours')} hint="Shown as “usually verified within X hours”." />
            </div>
            <div className="na-row">
              <Input label="Store page: verification time (optional)" value={form.verificationTime} onChange={set('verificationTime')} maxLength={80} placeholder="within 24 hours" hint="Shown on the store as “Usually within …”. Hidden while empty." />
              <Input label="Store page: guarantee line (optional)" value={form.guaranteeText} onChange={set('guaranteeText')} maxLength={200} placeholder="Only add a promise you will honour" hint="Shown under the unlock button. Hidden while empty." />
            </div>
            <Textarea label="Support text (optional)" rows={2} maxLength={300} value={form.supportText} onChange={set('supportText')} />
            <div className="na-actions"><Button type="submit" busy={save.isPending}>Save settings</Button></div>
          </form>
        )}
      </Card>
      <Card title="UPI QR image" subtitle="Shown to students on the payment step.">
        <div className="na-form">
          {settings?.qrImageUrl ? <img className="na-qr-preview" src={settings.qrImageUrl} alt="Current UPI QR code" /> : <p>No QR image set.</p>}
          <label className="na-file"><span>Upload a new QR image (JPG, PNG or WebP)</span><input type="file" accept="image/jpeg,image/png,image/webp" disabled={qr.isPending} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) qr.mutate(f); }} /></label>
        </div>
      </Card>
    </div>
  );
}
