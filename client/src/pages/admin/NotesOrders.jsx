import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { AlertTriangle, Check, ExternalLink, KeyRound, MessageCircle, Minus, Plus, Search, ShieldOff, Trash2, UserPlus, X } from 'lucide-react';
import {
  Badge, Button, Card, EmptyState, Input, Modal, PageHeader, Select, Skeleton, Tabs, Textarea,
} from '../../design-system/components';
import {
  adminApprove, adminDeleteOrder, adminGetOrder, adminGrant, adminListOrders, adminListStudents, adminOrderScreenshot,
  adminReject, adminResetPassword, adminRevoke,
} from '../../services/notesAdminApi';
import { errorMessage, whatsappLink } from '../../services/notesApi';
import './notes-admin.css';

const EDITION = { cbse: 'CBSE', matric: 'Matric', both: 'Both' };
const fmt = (value) => (value ? new Date(value).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '-');
const waTo = (phone, text) => whatsappLink(`91${phone}`, text);
const pill = (status) => <span className={`na-pill na-pill-${status.toLowerCase()}`}>{status[0] + status.slice(1).toLowerCase()}</span>;

// Temporary password card: admin copies it or sends it on WhatsApp.
function TempPassword({ student, password }) {
  const message = `Hi ${student.name}, your temporary password for No.1 Vettri Academy notes is: ${password}\nLog in at ${window.location.origin}/notes/my with ${student.phone}. You will be asked to set a new password.`;
  return (
    <div className="na-temp" role="status">
      <KeyRound size={18} aria-hidden="true" />
      <span>Temporary password for <b>{student.name}</b>:</span><code>{password}</code>
      <Button variant="ghost" onClick={() => navigator.clipboard?.writeText(password).then(() => toast.success('Copied'))}>Copy</Button>
      <a className="va-button va-button--primary" href={waTo(student.phone, message)} target="_blank" rel="noreferrer"><MessageCircle size={16} /><span>Send on WhatsApp</span></a>
      <small>Shown once. The student must change it on first login.</small>
    </div>
  );
}

function ScreenshotViewer({ orderId, hasScreenshot }) {
  const [zoom, setZoom] = useState(1);
  const shot = useQuery({
    queryKey: ['notes-admin', 'screenshot', orderId],
    queryFn: () => adminOrderScreenshot(orderId),
    enabled: hasScreenshot,
    staleTime: 8 * 60 * 1000, gcTime: 9 * 60 * 1000, retry: false, refetchOnWindowFocus: false,
  });
  if (!hasScreenshot) return <div className="na-shot"><p style={{ padding: 16 }}>The screenshot was deleted after the 90-day retention period.</p></div>;
  return (
    <div className="na-shot">
      <div className="na-shot-bar">
        <button type="button" onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))} aria-label="Zoom out"><Minus size={14} /></button>
        <span>{Math.round(zoom * 100)}%</span>
        <button type="button" onClick={() => setZoom((z) => Math.min(4, z + 0.25))} aria-label="Zoom in"><Plus size={14} /></button>
        <button type="button" onClick={() => setZoom(1)}>Reset</button>
        {shot.data?.url && <a href={shot.data.url} target="_blank" rel="noreferrer" aria-label="Open in new tab"><ExternalLink size={16} /></a>}
      </div>
      <div className="na-shot-view">
        {shot.isLoading && <Skeleton lines={3} label="Loading screenshot" />}
        {shot.isError && <p className="na-error" role="alert">{errorMessage(shot.error)}</p>}
        {shot.data && (shot.data.isPdf
          ? <iframe title="Payment screenshot (PDF)" src={shot.data.url} />
          : <img src={shot.data.url} alt="Student payment screenshot" style={{ width: `${zoom * 100}%`, maxWidth: zoom <= 1 ? '100%' : 'none' }} />)}
      </div>
    </div>
  );
}

function OrderDetail({ orderId, onClose }) {
  const queryClient = useQueryClient();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [temp, setTemp] = useState(null);
  const detail = useQuery({ queryKey: ['notes-admin', 'order', orderId], queryFn: () => adminGetOrder(orderId), staleTime: 0 });
  const order = detail.data?.order;
  const access = detail.data?.access || [];

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['notes-admin', 'order', orderId] });
    queryClient.invalidateQueries({ queryKey: ['notes-admin', 'orders'] });
    queryClient.invalidateQueries({ queryKey: ['notes-admin', 'pending-count'] });
    queryClient.invalidateQueries({ queryKey: ['notes-admin', 'students'] });
  };
  const approve = useMutation({ mutationFn: () => adminApprove(orderId), onSuccess: () => { toast.success('Approved. Access granted.'); refresh(); }, onError: (e) => toast.error(errorMessage(e)) });
  const reject = useMutation({
    mutationFn: () => adminReject(orderId, reason),
    onSuccess: () => { toast.success('Order rejected'); setRejecting(false); setReason(''); refresh(); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const revoke = useMutation({ mutationFn: (accessId) => adminRevoke(accessId), onSuccess: () => { toast.success('Access revoked'); refresh(); }, onError: (e) => toast.error(errorMessage(e)) });
  const remove = useMutation({ mutationFn: () => adminDeleteOrder(orderId), onSuccess: () => { toast.success('Order deleted'); refresh(); onClose(); }, onError: (e) => toast.error(errorMessage(e)) });
  const reset = useMutation({ mutationFn: () => adminResetPassword(order.studentId), onSuccess: (r) => setTemp({ student: r.student, password: r.tempPassword }), onError: (e) => toast.error(errorMessage(e)) });

  if (detail.isLoading) return <Skeleton lines={5} label="Loading order" />;
  if (detail.isError) return <p className="na-error" role="alert">{errorMessage(detail.error)}</p>;

  const activeAccess = access.filter((a) => !a.revokedAt);
  return (
    <div className="na-detail">
      <ScreenshotViewer orderId={order.id} hasScreenshot={order.hasScreenshot} />
      <div style={{ display: 'grid', gap: 14, alignContent: 'start' }}>
        {order.duplicateUtrOrders?.length > 0 && (
          <div className="na-warnbox"><AlertTriangle size={16} aria-hidden="true" /> This UTR was also used on {order.duplicateUtrOrders.join(', ')}. Check before approving.</div>
        )}
        <dl className="na-dl">
          <div><dt>Status</dt><dd>{pill(order.status)}</dd></div>
          <div><dt>Student</dt><dd>{order.student.name}</dd></div>
          <div><dt>Phone</dt><dd><a href={waTo(order.student.phone, `Hi ${order.student.name}, this is No.1 Vettri Academy about order ${order.orderId}.`)} target="_blank" rel="noreferrer">{order.student.phone}</a></dd></div>
          {order.student.email && <div><dt>Email</dt><dd>{order.student.email}</dd></div>}
          <div><dt>Class</dt><dd>Class {order.classLevel}{order.classLevel === 10 ? ` · ${EDITION[order.edition]}` : ''}</dd></div>
          <div><dt>Amount</dt><dd><b>₹{order.amount}</b> (price at purchase)</dd></div>
          <div><dt>UTR</dt><dd>{order.utr || '-'}</dd></div>
          <div><dt>Submitted</dt><dd>{fmt(order.createdAt)}{order.resubmitCount ? ` · re-uploaded ${order.resubmitCount}×` : ''}</dd></div>
          {order.reviewedAt && <div><dt>Reviewed</dt><dd>{fmt(order.reviewedAt)}</dd></div>}
          {order.status === 'REJECTED' && <div><dt>Reason</dt><dd>{order.rejectReason}</dd></div>}
        </dl>

        {(order.status === 'PENDING' || order.status === 'REJECTED') && !rejecting && (
          <div className="na-actions" style={{ justifyContent: 'flex-start' }}>
            <Button icon={Check} busy={approve.isPending} onClick={() => approve.mutate()}>Approve & unlock</Button>
            {order.status === 'PENDING' && <Button variant="danger" icon={X} onClick={() => setRejecting(true)}>Reject</Button>}
          </div>
        )}
        {rejecting && (
          <div className="na-box">
            <Textarea label="Reason (shown to the student)" rows={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Screenshot is blurry or the amount is wrong" />
            <div className="na-actions">
              <Button variant="ghost" onClick={() => setRejecting(false)}>Cancel</Button>
              <Button variant="danger" busy={reject.isPending} disabled={reason.trim().length < 3} onClick={() => reject.mutate()}>Reject order</Button>
            </div>
          </div>
        )}

        <div className="na-box">
          <strong>Student access</strong>
          {access.length === 0 && <small>No access records.</small>}
          {access.map((a) => (
            <div className="na-access" key={a.id}>
              <span>Class {a.classLevel} · {EDITION[a.edition]} · {a.source === 'manual' ? 'manual' : 'order'} {a.revokedAt ? <Badge tone="pink">Revoked</Badge> : <Badge tone="teal">Active</Badge>}</span>
              {!a.revokedAt && <Button variant="ghost" icon={ShieldOff} busy={revoke.isPending} onClick={() => revoke.mutate(a.id)}>Revoke</Button>}
            </div>
          ))}
          {activeAccess.length === 0 && order.status === 'APPROVED' && <small>All access for this student is revoked.</small>}
        </div>

        <div className="na-actions" style={{ justifyContent: 'flex-start' }}>
          <Button variant="ghost" icon={KeyRound} busy={reset.isPending} onClick={() => reset.mutate()}>Reset student password</Button>
          {order.status === 'REJECTED' && <Button variant="ghost" icon={Trash2} busy={remove.isPending} onClick={() => { if (window.confirm('Delete this rejected order and its screenshot?')) remove.mutate(); }}>Delete order</Button>}
        </div>
        {temp && <TempPassword student={temp.student} password={temp.password} />}
      </div>
    </div>
  );
}

function OrdersTab() {
  const [status, setStatus] = useState('PENDING');
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [openId, setOpenId] = useState(null);
  useEffect(() => { const t = setTimeout(() => setQ(search.trim()), 300); return () => clearTimeout(t); }, [search]);

  const orders = useQuery({
    queryKey: ['notes-admin', 'orders', status, q],
    queryFn: () => adminListOrders({ ...(status !== 'ALL' ? { status } : {}), ...(q ? { q } : {}) }),
    staleTime: 15 * 1000,
    refetchInterval: 60 * 1000,
  });
  const counts = orders.data?.counts || {};
  const tabs = [
    { value: 'PENDING', label: 'Pending', count: counts.PENDING || 0 },
    { value: 'APPROVED', label: 'Approved', count: counts.APPROVED || 0 },
    { value: 'REJECTED', label: 'Rejected', count: counts.REJECTED || 0 },
    { value: 'ALL', label: 'All' },
  ];
  const rows = orders.data?.orders || [];

  return (
    <>
      <div className="na-toolbar">
        <Tabs items={tabs} value={status} onChange={setStatus} label="Order status" />
        <Input label="Search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name, phone, order ID or UTR" />
      </div>
      {orders.isLoading && <Skeleton lines={5} label="Loading orders" />}
      {orders.isError && <p className="na-error" role="alert">{errorMessage(orders.error)}</p>}
      {orders.isSuccess && rows.length === 0 && <EmptyState icon={Search} title="No orders here" description={q ? 'Nothing matches this search.' : 'New payments will appear here for verification.'} />}
      {rows.length > 0 && (
        <div className="na-table-wrap">
          <table className="na-table">
            <thead><tr><th>Order</th><th>Student</th><th>Class</th><th>Amount</th><th>UTR</th><th>Status</th><th>Submitted</th></tr></thead>
            <tbody>
              {rows.map((order) => (
                <tr key={order.id} className="na-clickable" tabIndex={0} onClick={() => setOpenId(order.id)} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setOpenId(order.id))}>
                  <td><b>{order.orderId}</b></td>
                  <td>{order.student.name}<br /><small>{order.student.phone}</small></td>
                  <td>Class {order.classLevel}{order.classLevel === 10 ? ` · ${EDITION[order.edition]}` : ''}</td>
                  <td>₹{order.amount}</td>
                  <td>{order.utr || '-'}{order.duplicateUtrOrders?.length > 0 && <><br /><span className="na-dupe"><AlertTriangle size={12} /> duplicate UTR</span></>}</td>
                  <td>{pill(order.status)}</td>
                  <td><small>{fmt(order.createdAt)}</small></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Modal open={Boolean(openId)} title="Review payment" description="Check the screenshot against the amount and UTR before approving." onClose={() => setOpenId(null)}>
        {openId && <OrderDetail key={openId} orderId={openId} onClose={() => setOpenId(null)} />}
      </Modal>
    </>
  );
}

function GrantForm() {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ phone: '', name: '', classLevel: '10', edition: 'matric' });
  const [temp, setTemp] = useState(null);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const grant = useMutation({
    mutationFn: () => adminGrant({ phone: form.phone, name: form.name || undefined, classLevel: Number(form.classLevel), edition: form.classLevel === '12' ? 'both' : form.edition }),
    onSuccess: (r) => {
      toast.success(`Access granted to ${r.student.name}`);
      setTemp(r.tempPassword ? { student: r.student, password: r.tempPassword } : null);
      queryClient.invalidateQueries({ queryKey: ['notes-admin', 'students'] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <Card title="Manually grant access" subtitle="For students who paid you directly on WhatsApp. Creates the account if the number is new.">
      <form className="na-form" onSubmit={(e) => { e.preventDefault(); grant.mutate(); }}>
        <div className="na-row">
          <Input label="Mobile number" value={form.phone} onChange={set('phone')} inputMode="tel" required placeholder="10-digit number" />
          <Input label="Name (needed only for a new account)" value={form.name} onChange={set('name')} />
        </div>
        <div className="na-row">
          <Select label="Class" value={form.classLevel} onChange={set('classLevel')}><option value="10">Class 10</option><option value="12">Class 12</option></Select>
          {form.classLevel === '10' && <Select label="Edition" value={form.edition} onChange={set('edition')}><option value="cbse">CBSE</option><option value="matric">Matriculation</option><option value="both">Both</option></Select>}
        </div>
        <div className="na-actions"><Button type="submit" icon={UserPlus} busy={grant.isPending}>Grant access</Button></div>
      </form>
      {temp && <TempPassword student={temp.student} password={temp.password} />}
    </Card>
  );
}

function StudentsTab() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [temp, setTemp] = useState(null);
  useEffect(() => { const t = setTimeout(() => setQ(search.trim()), 300); return () => clearTimeout(t); }, [search]);
  const students = useQuery({ queryKey: ['notes-admin', 'students', q], queryFn: () => adminListStudents(q), staleTime: 15 * 1000 });
  const reset = useMutation({ mutationFn: (id) => adminResetPassword(id), onSuccess: (r) => setTemp({ student: r.student, password: r.tempPassword }), onError: (e) => toast.error(errorMessage(e)) });
  const revoke = useMutation({ mutationFn: (id) => adminRevoke(id), onSuccess: () => { toast.success('Access revoked'); queryClient.invalidateQueries({ queryKey: ['notes-admin', 'students'] }); }, onError: (e) => toast.error(errorMessage(e)) });
  const rows = students.data?.students || [];
  return (
    <div style={{ display: 'grid', gap: 18 }}>
      <GrantForm />
      <Card title="Students" subtitle="Reset a forgotten password or revoke access.">
        <Input label="Search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name or phone" />
        {temp && <TempPassword student={temp.student} password={temp.password} />}
        {students.isLoading && <Skeleton lines={4} label="Loading students" />}
        {students.isSuccess && rows.length === 0 && <EmptyState title="No students found" />}
        {rows.length > 0 && (
          <div className="na-table-wrap">
            <table className="na-table">
              <thead><tr><th>Student</th><th>Active access</th><th>Joined</th><th aria-label="Actions" /></tr></thead>
              <tbody>
                {rows.map((s) => (
                  <tr key={s.id}>
                    <td><b>{s.name}</b><br /><small>{s.phone}</small></td>
                    <td>{s.access.length === 0 ? <small>None</small> : s.access.map((a) => (
                      <div className="na-access" key={a.id}>
                        <span>Class {a.classLevel} · {EDITION[a.edition]}</span>
                        <button type="button" className="na-icon-btn na-danger" onClick={() => { if (window.confirm(`Revoke Class ${a.classLevel} access for ${s.name}?`)) revoke.mutate(a.id); }} aria-label={`Revoke Class ${a.classLevel} access for ${s.name}`} title="Revoke"><ShieldOff size={15} /></button>
                      </div>
                    ))}</td>
                    <td><small>{fmt(s.createdAt)}</small></td>
                    <td className="na-row-actions"><Button variant="ghost" icon={KeyRound} busy={reset.isPending && reset.variables === s.id} onClick={() => reset.mutate(s.id)}>Reset password</Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

export default function NotesOrders() {
  const [tab, setTab] = useState('orders');
  return (
    <div className="na-page">
      <PageHeader eyebrow="Notes store" title="Notes orders" subtitle="Verify UPI payments, unlock access and help students who are locked out." />
      <Tabs items={[{ value: 'orders', label: 'Orders' }, { value: 'students', label: 'Students & access' }]} value={tab} onChange={setTab} label="Notes orders sections" />
      <Card>{tab === 'orders' ? <OrdersTab /> : <StudentsTab />}</Card>
    </div>
  );
}
