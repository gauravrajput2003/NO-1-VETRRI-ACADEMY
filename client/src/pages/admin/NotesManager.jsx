import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { ArrowDown, ArrowUp, Eye, FileText, Pencil, Plus, Trash2, Upload } from 'lucide-react';
import {
  Badge, Button, Card, EmptyState, Input, Modal, PageHeader, Select, Skeleton, Textarea,
} from '../../design-system/components';
import {
  adminAddSubject, adminCreateNote, adminDeleteNote, adminGetSettings, adminListNotes, adminListSubjects,
  adminReorder, adminSaveSettings, adminSetFlags, adminUpdateNote, adminUsage,
} from '../../services/notesAdminApi';
import { errorMessage, fetchPublicSettings } from '../../services/notesApi';
import { compressImage, formatBytes } from '../../utils/imageCompress';
import { countPdfPages } from '../../utils/pdfPageCount';
import './notes-admin.css';

const CLOUDINARY_DASHBOARD = 'https://console.cloudinary.com/';
const NEW_SUBJECT = '__new__';
const EDITIONS = [['both', 'Both (CBSE + Matriculation)'], ['cbse', 'CBSE'], ['matric', 'Matriculation']];
const EDITION_LABEL = { cbse: 'CBSE', matric: 'Matric', both: 'Both' };

const emptyForm = (classLevel) => ({
  title: '', subject: '', newSubject: '', edition: classLevel === 12 ? 'both' : 'cbse', description: '',
  isSample: false, isPublished: false, order: '', pdf: null, cover: null, pageCount: 0, removeCover: false,
});

// ── Class price (saved to Settings; shown to students only at checkout) ─────────
function PriceCard({ classLevel }) {
  const queryClient = useQueryClient();
  const settings = useQuery({ queryKey: ['notes-admin', 'settings'], queryFn: adminGetSettings, staleTime: 30 * 1000 });
  const key = `class${classLevel}`;
  const saved = settings.data?.settings?.prices?.[key];
  const [value, setValue] = useState('');
  useEffect(() => { if (saved !== undefined) setValue(String(saved || '')); }, [saved]);

  const save = useMutation({
    mutationFn: () => adminSaveSettings({ prices: { [key]: value === '' ? 0 : Number(value) } }),
    onSuccess: () => { toast.success('Class price saved'); queryClient.invalidateQueries({ queryKey: ['notes-admin', 'settings'] }); queryClient.invalidateQueries({ queryKey: ['notes', 'settings'] }); },
    onError: (error) => toast.error(errorMessage(error)),
  });
  const invalid = value !== '' && (!/^\d+$/.test(value) || Number(value) > 100000);

  return (
    <Card title="Class price (₹)" subtitle="Shown to students only at checkout.">
      <form className="na-price" onSubmit={(event) => { event.preventDefault(); if (!invalid) save.mutate(); }}>
        <Input
          label={`Class ${classLevel} price (₹)`}
          type="text" inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value.trim())}
          placeholder="e.g. 499" error={invalid ? 'Enter a whole number of rupees' : undefined}
          hint="One price unlocks every note in this class. Leave empty or 0 to close checkout (students are told to contact you on WhatsApp)."
          disabled={settings.isLoading}
        />
        <Button type="submit" busy={save.isPending} disabled={invalid || settings.isLoading}>Save price</Button>
      </form>
      {settings.data && !Number(saved) && <p className="na-warn">No price set: checkout is closed for Class {classLevel}.</p>}
    </Card>
  );
}

// ── Storage & usage (from our own DB; no Cloudinary API calls) ───────────────────
function UsageCard() {
  const usage = useQuery({ queryKey: ['notes-admin', 'usage'], queryFn: adminUsage, staleTime: 30 * 1000 });
  const u = usage.data?.usage;
  return (
    <Card title="Storage & usage" subtitle="Counted from our own records. No extra Cloudinary calls are made.">
      {usage.isLoading ? <Skeleton lines={2} /> : u && (
        <div className="na-usage">
          <div><strong>{u.totalNotes}</strong><span>notes uploaded</span></div>
          <div><strong>{formatBytes(u.notesBytes)}</strong><span>PDFs + covers</span></div>
          <div><strong>{u.screenshotCount}</strong><span>payment screenshots ({formatBytes(u.screenshotBytes)})</span></div>
        </div>
      )}
      <a className="na-link" href={CLOUDINARY_DASHBOARD} target="_blank" rel="noreferrer">Open Cloudinary dashboard for real credit usage</a>
    </Card>
  );
}

// ── Create / edit form ─────────────────────────────────────────────────────────
function NoteForm({ classLevel, note, subjects, maxPdfMb, onDone, onCancel }) {
  const queryClient = useQueryClient();
  const editing = Boolean(note);
  const [form, setForm] = useState(() => (note ? {
    ...emptyForm(classLevel), title: note.title, subject: note.subject, edition: note.edition, description: note.description,
    isSample: note.isSample, isPublished: note.isPublished, order: String(note.order), pageCount: note.pageCount,
  } : emptyForm(classLevel)));
  const [progress, setProgress] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pdfInput = useRef(null);
  const set = (key) => (event) => setForm((f) => ({ ...f, [key]: event.target.type === 'checkbox' ? event.target.checked : event.target.value }));

  const choosePdf = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setError('');
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) { setError('Only PDF files are allowed.'); event.target.value = ''; return; }
    if (file.size > maxPdfMb * 1024 * 1024) {
      setError(`The PDF is ${formatBytes(file.size)}. Compress the PDF below ${maxPdfMb}MB, e.g. with ilovepdf.`);
      event.target.value = ''; setForm((f) => ({ ...f, pdf: null })); return;
    }
    const pageCount = await countPdfPages(file);
    setForm((f) => ({ ...f, pdf: file, pageCount: pageCount || f.pageCount }));
  };

  const chooseCover = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setError('');
    try { const small = await compressImage(file, { maxSide: 600, quality: 0.82 }); setForm((f) => ({ ...f, cover: small, removeCover: false })); } catch (cause) { setError(cause.message); }
  };

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    const subject = form.subject === NEW_SUBJECT ? form.newSubject.trim() : form.subject;
    if (form.title.trim().length < 2) return setError('Enter a title.');
    if (!subject) return setError('Choose a subject.');
    if (!editing && !form.pdf) return setError('Choose a PDF file.');
    setBusy(true); setProgress(0);
    try {
      if (form.subject === NEW_SUBJECT) await adminAddSubject(subject);
      const body = new FormData();
      body.append('title', form.title.trim());
      body.append('subject', subject);
      if (!editing) body.append('classLevel', String(classLevel));
      if (classLevel === 10) body.append('edition', form.edition);
      body.append('description', form.description);
      body.append('isSample', String(form.isSample));
      body.append('isPublished', String(form.isPublished));
      if (form.order !== '') body.append('order', form.order);
      if (form.pageCount) body.append('pageCount', String(form.pageCount));
      if (form.pdf) body.append('pdf', form.pdf, form.pdf.name);
      if (form.cover) body.append('cover', form.cover, form.cover.name);
      if (form.removeCover) body.append('removeCover', 'true');
      const onProgress = (e) => e.total && setProgress(Math.round((e.loaded / e.total) * 100));
      if (editing) await adminUpdateNote(note.id, body, onProgress); else await adminCreateNote(body, onProgress);
      toast.success(editing ? 'Note updated' : 'Note uploaded');
      queryClient.invalidateQueries({ queryKey: ['notes-admin'] });
      queryClient.invalidateQueries({ queryKey: ['notes'] });
      onDone?.();
    } catch (cause) { setError(errorMessage(cause)); } finally { setBusy(false); }
  };

  return (
    <form className="na-form" onSubmit={submit} noValidate>
      <Input label="Title" value={form.title} onChange={set('title')} required maxLength={160} placeholder="e.g. Real Numbers: complete notes" />
      <div className="na-row">
        <Input label="Class" value={`Class ${classLevel}`} disabled readOnly hint="Set by this page." />
        <Select label="Subject" value={form.subject} onChange={set('subject')} required>
          <option value="">Choose subject</option>
          {subjects.map((s) => <option key={s} value={s}>{s}</option>)}
          <option value={NEW_SUBJECT}>+ Add new subject…</option>
        </Select>
      </div>
      {form.subject === NEW_SUBJECT && <Input label="New subject name" value={form.newSubject} onChange={set('newSubject')} maxLength={60} placeholder="e.g. Business Maths" />}
      {classLevel === 10 && (
        <Select label="Edition" value={form.edition} onChange={set('edition')}>
          {EDITIONS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </Select>
      )}
      <Textarea label="Description / chapter name (optional)" rows={2} maxLength={500} value={form.description} onChange={set('description')} />
      <div className="na-row">
        <label className="na-file">
          <span>PDF file {editing ? '(choose to replace)' : '(required)'} · max {maxPdfMb}MB</span>
          <input ref={pdfInput} type="file" accept="application/pdf,.pdf" onChange={choosePdf} />
          {form.pdf && <small>{form.pdf.name} · {formatBytes(form.pdf.size)}{form.pageCount ? ` · ${form.pageCount} pages` : ''}</small>}
        </label>
        <label className="na-file">
          <span>Cover image (optional, resized to 600px)</span>
          <input type="file" accept="image/jpeg,image/png,image/webp" onChange={chooseCover} />
          {form.cover && <small>{form.cover.name} · {formatBytes(form.cover.size)}</small>}
        </label>
      </div>
      {editing && note.coverUrl && !form.cover && (
        <label className="na-check"><input type="checkbox" checked={form.removeCover} onChange={set('removeCover')} /> Remove current cover</label>
      )}
      <div className="na-row na-row-toggles">
        <label className="na-check"><input type="checkbox" checked={form.isSample} onChange={set('isSample')} /> <span><b>Free sample</b> (anyone can preview)</span></label>
        <label className="na-check"><input type="checkbox" checked={form.isPublished} onChange={set('isPublished')} /> <span><b>Published</b> (untick to keep as draft)</span></label>
        <Input label="Display order" type="number" min="0" value={form.order} onChange={set('order')} placeholder="auto" />
      </div>
      {busy && <div className="na-progress" role="progressbar" aria-valuenow={progress} aria-valuemin="0" aria-valuemax="100"><i style={{ width: `${progress}%` }} /><span>{progress < 100 ? `Uploading ${progress}%` : 'Saving…'}</span></div>}
      {error && <p className="na-error" role="alert">{error}</p>}
      <div className="na-actions">
        {onCancel && <Button variant="ghost" onClick={onCancel} disabled={busy}>Cancel</Button>}
        <Button type="submit" icon={editing ? Pencil : Upload} busy={busy}>{editing ? 'Save changes' : 'Upload note'}</Button>
      </div>
    </form>
  );
}

// ── Page ───────────────────────────────────────────────────────────────────────
export default function NotesManager({ classLevel }) {
  const queryClient = useQueryClient();
  const [subjectFilter, setSubjectFilter] = useState('');
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [showForm, setShowForm] = useState(false);

  useEffect(() => { const t = setTimeout(() => setDebounced(search.trim()), 250); return () => clearTimeout(t); }, [search]);
  useEffect(() => { setSubjectFilter(''); setSearch(''); setEditing(null); setShowForm(false); }, [classLevel]);

  const notesQuery = useQuery({
    queryKey: ['notes-admin', 'list', classLevel, subjectFilter, debounced],
    queryFn: () => adminListNotes({ classLevel, ...(subjectFilter ? { subject: subjectFilter } : {}), ...(debounced ? { q: debounced } : {}) }),
    staleTime: 15 * 1000,
  });
  const subjectsQuery = useQuery({ queryKey: ['notes-admin', 'subjects'], queryFn: adminListSubjects, staleTime: 60 * 1000 });
  const publicSettings = useQuery({ queryKey: ['notes', 'settings'], queryFn: fetchPublicSettings, staleTime: 10 * 60 * 1000 });
  const maxPdfMb = publicSettings.data?.settings?.maxPdfMb || 10;
  const subjects = useMemo(() => (subjectsQuery.data?.subjects || []).map((s) => s.name), [subjectsQuery.data]);
  const notes = notesQuery.data?.notes || [];

  const refresh = () => { queryClient.invalidateQueries({ queryKey: ['notes-admin'] }); queryClient.invalidateQueries({ queryKey: ['notes'] }); };
  const flag = useMutation({
    mutationFn: ({ id, ...flags }) => adminSetFlags(id, flags),
    onSuccess: refresh,
    onError: (error) => toast.error(errorMessage(error)),
  });
  const remove = useMutation({
    mutationFn: (id) => adminDeleteNote(id),
    onSuccess: () => { toast.success('Note deleted'); setDeleting(null); refresh(); },
    onError: (error) => toast.error(errorMessage(error)),
  });
  const reorder = useMutation({
    mutationFn: (items) => adminReorder(items),
    onSuccess: refresh,
    onError: (error) => toast.error(errorMessage(error)),
  });

  const setOrder = (note, value) => {
    const order = Number(value);
    if (!Number.isFinite(order) || order === note.order) return;
    reorder.mutate([{ id: note.id, order }]);
  };
  const move = (index, direction) => {
    const other = notes[index + direction];
    const current = notes[index];
    if (!other) return;
    // Give them distinct values even when both currently share the same order.
    const a = other.order === current.order ? current.order + direction : other.order;
    reorder.mutate([{ id: current.id, order: a }, { id: other.id, order: current.order }]);
  };

  return (
    <div className="na-page">
      <PageHeader
        eyebrow="Notes store"
        title={`Class ${classLevel} notes`}
        subtitle="Upload PDFs, set the class price and manage what students can see."
        actions={<Button icon={Plus} onClick={() => { setShowForm((v) => !v); setEditing(null); }}>{showForm ? 'Close form' : 'Upload note'}</Button>}
      />

      <div className="na-top">
        <PriceCard classLevel={classLevel} />
        <UsageCard />
      </div>

      {showForm && (
        <Card title={`Upload a Class ${classLevel} note`} subtitle={`PDF only, up to ${maxPdfMb}MB. Files are private: students get a short-lived link only after they have access.`}>
          <NoteForm classLevel={classLevel} subjects={subjects} maxPdfMb={maxPdfMb} onDone={() => setShowForm(false)} onCancel={() => setShowForm(false)} />
        </Card>
      )}

      <Card title="Uploaded notes">
        <div className="na-filters">
          <Select label="Subject" value={subjectFilter} onChange={(e) => setSubjectFilter(e.target.value)}>
            <option value="">All subjects</option>
            {subjects.map((s) => <option key={s} value={s}>{s}</option>)}
          </Select>
          <Input label="Search title" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by title" />
        </div>

        {notesQuery.isLoading && <Skeleton lines={4} label="Loading notes" />}
        {notesQuery.isError && <p className="na-error" role="alert">{errorMessage(notesQuery.error)} <Button variant="ghost" onClick={() => notesQuery.refetch()}>Retry</Button></p>}
        {notesQuery.isSuccess && notes.length === 0 && (
          <EmptyState icon={FileText} title="No notes yet" description={debounced || subjectFilter ? 'No notes match these filters.' : `Upload the first Class ${classLevel} note to get started.`} />
        )}

        {notes.length > 0 && (
          <div className="na-table-wrap">
            <table className="na-table">
              <thead><tr><th>Order</th><th>Note</th><th>Subject</th><th>File</th><th>Published</th><th>Sample</th><th aria-label="Actions" /></tr></thead>
              <tbody>
                {notes.map((note, index) => (
                  <tr key={note.id} className={note.isPublished ? '' : 'is-draft'}>
                    <td className="na-order">
                      <input type="number" aria-label={`Display order for ${note.title}`} defaultValue={note.order} key={`${note.id}-${note.order}`} onBlur={(e) => setOrder(note, e.target.value)} />
                      <span>
                        <button type="button" aria-label="Move up" disabled={index === 0 || reorder.isPending} onClick={() => move(index, -1)}><ArrowUp size={14} /></button>
                        <button type="button" aria-label="Move down" disabled={index === notes.length - 1 || reorder.isPending} onClick={() => move(index, 1)}><ArrowDown size={14} /></button>
                      </span>
                    </td>
                    <td>
                      <div className="na-note">
                        {note.coverUrl ? <img src={note.coverUrl} alt="" loading="lazy" /> : <span className="na-thumb"><FileText size={18} /></span>}
                        <div><strong>{note.title}</strong><small>{classLevel === 10 && <Badge tone="teal">{EDITION_LABEL[note.edition]}</Badge>} {!note.isPublished && <Badge tone="gold">Draft</Badge>}</small></div>
                      </div>
                    </td>
                    <td>{note.subject}</td>
                    <td>{note.hasFile ? <>{formatBytes(note.fileSize)}{note.pageCount ? ` · ${note.pageCount}p` : ''}</> : <Badge tone="pink">No PDF yet</Badge>}</td>
                    <td><label className="na-switch"><input type="checkbox" checked={note.isPublished} disabled={flag.isPending || (!note.hasFile && !note.isPublished)} onChange={(e) => flag.mutate({ id: note.id, isPublished: e.target.checked })} aria-label={`Published: ${note.title}`} /><i /></label></td>
                    <td><label className="na-switch"><input type="checkbox" checked={note.isSample} disabled={flag.isPending} onChange={(e) => flag.mutate({ id: note.id, isSample: e.target.checked })} aria-label={`Free sample: ${note.title}`} /><i /></label></td>
                    <td className="na-row-actions">
                      {note.hasFile && <a className="na-icon-btn" href={`/notes/read/${note.id}?as=admin`} target="_blank" rel="noreferrer" aria-label={`Preview ${note.title}`} title="Preview"><Eye size={16} /></a>}
                      <button type="button" className="na-icon-btn" onClick={() => { setEditing(note); setShowForm(false); }} aria-label={`Edit ${note.title}`} title="Edit / replace file"><Pencil size={16} /></button>
                      <button type="button" className="na-icon-btn na-danger" onClick={() => setDeleting(note)} aria-label={`Delete ${note.title}`} title="Delete"><Trash2 size={16} /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={Boolean(editing)} title={editing ? `Edit: ${editing.title}` : ''} description="Choose a new PDF or cover to replace the current file. The old file is deleted from storage." onClose={() => setEditing(null)}>
        {editing && <NoteForm key={editing.id} classLevel={classLevel} note={editing} subjects={subjects} maxPdfMb={maxPdfMb} onDone={() => setEditing(null)} onCancel={() => setEditing(null)} />}
      </Modal>

      <Modal
        open={Boolean(deleting)}
        title="Delete this note?"
        description={deleting ? `“${deleting.title}” will be removed and its file deleted from Cloudinary. This cannot be undone.` : ''}
        onClose={() => setDeleting(null)}
        actions={<><Button variant="ghost" onClick={() => setDeleting(null)}>Cancel</Button><Button variant="danger" busy={remove.isPending} onClick={() => remove.mutate(deleting.id)}>Delete note</Button></>}
      />
    </div>
  );
}
