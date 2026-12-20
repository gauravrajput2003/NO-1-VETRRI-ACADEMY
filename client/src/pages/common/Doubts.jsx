import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, MessageCircle, Plus, Send, Paperclip } from 'lucide-react';
import { Avatar, Badge, Button, EmptyState, IconButton, Modal, PageHeader, Skeleton, StatusChip } from '../../design-system/components';
import Timestamp, { formatDaySeparator } from '../../design-system/Timestamp';
import './discussions.css';
import toast from 'react-hot-toast';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import MediaRecorderInput from '../../components/MediaRecorderInput';

export default function Doubts() {
  const { user } = useAuth();
  const { socket } = useSocket();
  const [doubts, setDoubts] = useState([]);
  const [selected, setSelected] = useState(null);
  const [replies, setReplies] = useState([]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [recipient, setRecipient] = useState('');
  const [people, setPeople] = useState([]);
  const [reply, setReply] = useState('');
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [status, setStatus] = useState('');
  const [createFile, setCreateFile] = useState(null);
  const [retention, setRetention] = useState(180);
  const [createOpen, setCreateOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [mobileConversationOpen, setMobileConversationOpen] = useState(false);
  const detailRequest = useRef(0);
  const [teacherRows, setTeacherRows] = useState([]);
  const [activeTeacher, setActiveTeacher] = useState(null);
  const [teacherSearch, setTeacherSearch] = useState('');
  const isAdmin = user?.role === 'admin';
  const loadTeachers = async () => {
    try { const { data } = await api.get('/doubts/admin/by-teacher', { params: { status } }); setTeacherRows(data.teachers || []); }
    catch (error) { toast.error(error.response?.data?.message || 'Unable to load teachers'); }
  };
  const openTeacher = (row) => { setActiveTeacher(row.teacher); setSelected(null); setReplies([]); setPage(1); };
  const closeTeacher = () => { setActiveTeacher(null); setSelected(null); setReplies([]); setDoubts([]); setMobileConversationOpen(false); loadTeachers(); };
  const reload = async () => {
    try { const { data } = await api.get('/doubts', { params: { page, status, limit: 20, ...(isAdmin && activeTeacher ? { teacherId: activeTeacher._id } : {}) } }); setDoubts(data.doubts || []); setPages(data.pagination?.pages || 1); }
    catch (error) { toast.error(error.response?.data?.message || 'Unable to load discussions'); }
  };
  useEffect(() => {
    if (user?.role === 'admin') loadTeachers(); else reload();
    if (user?.role === 'teacher') api.get('/teacher/students').then(({ data }) => setPeople(data.students || [])).catch(() => {});
    if (user?.role === 'student') api.get('/doubts/teachers/search').then(({ data }) => setPeople(data.teachers || [])).catch(() => {});
    if (user?.role === 'admin') {
      api.get('/admin/teachers').then(({ data }) => setPeople(data.teachers || [])).catch(() => {});
      api.get('/doubts/admin/retention').then(({ data }) => setRetention(data.retentionDays)).catch(() => {});
    }
  }, [user?.role]);
  useEffect(() => { if (isAdmin) { loadTeachers(); if (activeTeacher) reload(); } else reload(); }, [page, status, activeTeacher?._id]);
  useEffect(() => { if (!selected && doubts.length && (!isAdmin || activeTeacher)) detail(doubts[0], false); }, [doubts]);
  useEffect(() => {
    if (!socket) return;
    const refresh = (event) => { if (isAdmin) { loadTeachers(); if (activeTeacher) reload(); } else reload(); if (selected && (!event?.doubtId || String(event.doubtId) === selected._id)) detail(selected); };
    socket.on('doubt:reply', refresh); socket.on('doubt:status', refresh); socket.on('connect', refresh);
    if (selected) socket.emit('join:room', { room: `doubt:${selected._id}` });
    return () => { socket.off('doubt:reply', refresh); socket.off('doubt:status', refresh); socket.off('connect', refresh); if (selected) socket.emit('leave:room', { room: `doubt:${selected._id}` }); };
  }, [socket, selected?._id, page, status, activeTeacher?._id]);
  const detail = async (item, openMobile = true) => {
    const request = ++detailRequest.current;
    setSelected(item); setReplies([]); setDetailLoading(true); setDetailError('');
    if (openMobile) setMobileConversationOpen(true);
    try { const { data } = await api.get(`/doubts/${item._id}`); if (request === detailRequest.current) { setSelected(data.doubt); setReplies(data.replies || []); } }
    catch (error) { if (request === detailRequest.current) setDetailError(error.response?.data?.message || 'Unable to open discussion. Please retry.'); }
    finally { if (request === detailRequest.current) setDetailLoading(false); }
  };
  const upload = async (attachmentFile) => {
    if (!attachmentFile) return [];
    const form = new FormData(); form.append('file', attachmentFile);
    const { data } = await api.post('/doubts/attachments', form, { headers: { 'Content-Type': 'multipart/form-data' } });
    return data.attachment ? [data.attachment] : [];
  };
  const create = async (event) => {
    event.preventDefault(); setBusy(true);
    try {
      const attachments = await upload(createFile);
      const payload = { title, description, attachments,
        ...(user.role === 'student' ? { assignedTeachers: recipient ? [recipient] : [] } : { targetStudentId: recipient }) };
      const { data } = await api.post('/doubts', payload);
      setTitle(''); setDescription(''); setCreateFile(null); setRecipient(''); setCreateOpen(false); await reload(); await detail(data.doubt); toast.success('Discussion started');
    } catch (error) { toast.error(error.response?.data?.message || 'Unable to start discussion'); }
    finally { setBusy(false); }
  };
  const addReply = async (event) => {
    event.preventDefault(); if (!selected) return; setBusy(true);
    try { const attachments = await upload(file); await api.post(`/doubts/${selected._id}/replies`, { message: reply.trim(), attachments });
      setReply(''); setFile(null); await detail(selected); await reload(); }
    catch (error) { toast.error(error.response?.data?.message || 'Unable to reply'); }
    finally { setBusy(false); }
  };
  const updateStatus = async (next) => {
    try { await api.patch(`/doubts/${selected._id}/status`, { status: next }); await detail(selected); await reload(); }
    catch (error) { toast.error(error.response?.data?.message || 'Unable to update status'); }
  };
  const remove = async (replyId) => {
    const reason = window.prompt('Reason for removing this content'); if (!reason) return;
    try { await api.delete(`/doubts/${selected._id}/content`, { data: { type: replyId ? 'reply' : 'doubt', replyId, reason } }); if (replyId) await detail(selected); else setSelected(null); await reload(); }
    catch { toast.error('Unable to remove content'); }
  };
  const attachments = (items, replyId) => (items || []).map((attachment, index) => <div key={attachment._id || index} className="space-y-1">
    {attachment.attachmentType === 'image' && <img src={attachment.url} alt={attachment.originalFilename || 'Discussion image'} className="max-w-xs max-h-56 rounded-lg" />}
    {attachment.attachmentType === 'voice' && <audio controls src={attachment.url} />}
    <button className="text-gold underline text-sm" onClick={async () => {
      if (attachment.attachmentType !== 'pdf' && attachment.mimeType !== 'application/pdf') { window.open(attachment.url, '_blank', 'noopener,noreferrer'); return; }
      const popup = window.open('', '_blank'); if (popup) popup.opener = null;
      try { const { data } = await api.get(replyId ? `/doubts/${selected._id}/replies/${replyId}/attachments/${index}/download` : `/doubts/${selected._id}/attachments/${index}/download`); if (popup) popup.location.href = data.url; else toast.error('Allow popups to open this PDF'); }
      catch { popup?.close(); toast.error('Attachment unavailable'); }
    }}>{attachment.originalFilename || 'Open attachment'}</button>
  </div>);
  const resolve = async () => {
    try { await api.patch(`/doubts/${selected._id}/status`, { status: 'resolved' }); await detail(selected); await reload(); }
    catch (error) { toast.error(error.response?.data?.message || 'Unable to update status'); }
  };
  return <div className="va-discussions"><PageHeader title="Academic Discussions" subtitle="A dedicated space for questions, feedback and thoughtful answers." actions={user?.role !== 'admin' && <Button icon={Plus} onClick={() => setCreateOpen(true)}>Start a discussion</Button>} />
    {user?.role !== 'admin' && <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Start a discussion" description="Choose a recipient and add your question or study material."><form onSubmit={create} className="va-form-stack va-discussion-create"><label>Title<input required aria-label="Discussion title" className="input-field" placeholder="A clear title for your question" maxLength="150" value={title} onChange={(event) => setTitle(event.target.value)} /></label>
      <textarea required aria-label="Discussion question" className="input-field min-h-24" maxLength="5000" placeholder="Explain your question" value={description} onChange={(event) => setDescription(event.target.value)} />
      <select aria-label="Discussion recipient" className="input-field" value={recipient} onChange={(event) => setRecipient(event.target.value)} required={user?.role === 'teacher'}><option value="">{user?.role === 'teacher' ? 'Select student' : 'Select teacher (optional)'}</option>{people.map((person) => <option key={person._id} value={person._id}>{person.displayName || person.name}</option>)}</select>
      <input aria-label="Discussion attachment" className="input-field" type="file" accept="image/*,.pdf,audio/*" onChange={(event) => setCreateFile(event.target.files?.[0] || null)} /><MediaRecorderInput onFile={setCreateFile} />{createFile && <p className="va-secondary va-small">Attached: {createFile.name}</p>}
      <Button type="submit" disabled={busy} icon={Send}>{busy ? 'Creating…' : 'Create discussion'}</Button></form></Modal>}
    <div className="va-discussions-toolbar"><label className="va-search va-discussion-search"><input id="discussion-search" aria-label="Search discussions" placeholder="Search discussions…" onChange={(event) => {
      const query = event.target.value.trim().toLowerCase();
      if (!query) { reload(); return; }
      setDoubts((items) => items.filter((item) => `${item.title} ${item.description || ''}`.toLowerCase().includes(query)));
    }} /></label><select className="input-field max-w-xs" aria-label="Filter discussion status" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}><option value="">All statuses</option>{['open', 'teacher_responded', 'waiting_for_student', 'resolved', 'closed'].map((value) => <option key={value} value={value}>{value.replaceAll('_', ' ')}</option>)}</select></div>
    {user.role === 'admin' && <div className="glass-card p-4 flex flex-wrap gap-3 items-center"><label>Retention days<input className="input-field w-28" type="number" min="30" max="3650" value={retention} onChange={(event) => setRetention(event.target.value)} /></label><button className="text-gold" onClick={async () => { try { await api.put('/doubts/admin/retention', { retentionDays: Number(retention) }); toast.success('Retention saved'); } catch { toast.error('Unable to update retention'); } }}>Save retention</button><button className="text-gold" onClick={async () => { try { const { data } = await api.get('/doubts/admin/export', { params: { format: 'csv', status }, responseType: 'blob' }); const url = URL.createObjectURL(data); const link = document.createElement('a'); link.href = url; link.download = 'discussions.csv'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 60000); } catch { toast.error('Export failed'); } }}>Export discussions</button></div>}
    <div className={`va-discussion-workspace ${mobileConversationOpen ? 'is-conversation-open' : ''}`}>{isAdmin && !activeTeacher ? <aside className="va-card va-discussion-inbox"><header><MessageCircle size={20} /><h2>Teachers</h2><Badge>{teacherRows.length}</Badge></header><label className="va-search va-discussion-search"><input aria-label="Search teachers" placeholder="Search teacher name" value={teacherSearch} onChange={(event) => setTeacherSearch(event.target.value)} /></label><div className="va-discussion-threads">{!teacherRows.length && <EmptyState icon={MessageCircle} title="No teacher conversations" description="Teachers appear here once students ask them doubts." />}{teacherRows.filter((row) => (row.teacher.displayName || row.teacher.name || '').toLowerCase().includes(teacherSearch.trim().toLowerCase())).map((row) => <button type="button" key={row._id} className="va-discussion-thread va-teacher-thread" onClick={() => openTeacher(row)}><Avatar name={row.teacher.displayName || row.teacher.name} src={row.teacher.profilePic} /><div className="va-teacher-thread__body"><div className="va-discussion-thread__top"><span className="va-discussion-thread__title">{row.teacher.displayName || row.teacher.name}</span><Timestamp mode="relative" value={row.lastActivityAt} /></div><span className="va-discussion-thread__preview">{row.lastTitle}</span><span className="va-discussion-thread__meta"><span>{row.studentCount} {row.studentCount === 1 ? 'student' : 'students'} | {row.doubtCount} {row.doubtCount === 1 ? 'chat' : 'chats'}</span>{row.openCount > 0 && <span className="va-discussion-unread">{row.openCount} unanswered</span>}</span></div></button>)}</div></aside> : <aside className="va-card va-discussion-inbox"><header>{isAdmin && activeTeacher && <IconButton icon={ChevronLeft} label="Back to all teachers" onClick={closeTeacher} />}<MessageCircle size={20} /><h2>{isAdmin && activeTeacher ? (activeTeacher.displayName || activeTeacher.name) : 'Discussions'}</h2><Badge>{doubts.length}</Badge></header><div className="va-discussion-threads">{!doubts.length && <EmptyState icon={MessageCircle} title="No discussions here" description="Try another status or start a conversation." />}{doubts.map((item) => <button type="button" key={item._id} aria-pressed={selected?._id === item._id} className={`va-discussion-thread ${selected?._id === item._id ? 'is-selected' : ''}`} onClick={() => detail(item)}><div className="va-discussion-thread__top"><span className="va-discussion-thread__title">{item.title}</span><Timestamp mode="relative" value={item.lastActivityAt || item.updatedAt || item.createdAt} /></div><span className="va-discussion-thread__preview">{item.description || 'No preview available'}</span><span className="va-discussion-thread__meta"><span className={`va-discussion-status va-discussion-status--${item.status}`}>{item.status.replaceAll('_', ' ')}</span>{item.unreadRepliesCount > 0 ? <span className="va-discussion-unread">{item.unreadRepliesCount} unread</span> : <span>Read</span>}</span></button>)}</div><footer><button disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button><span>{page}/{pages}</span><button disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button></footer></aside> }
      <section className="va-card va-discussion-detail" aria-label="Discussion conversation" aria-busy={detailLoading}>{detailLoading ? <Skeleton lines={5} /> : detailError ? <div role="alert"><p>{detailError}</p><Button onClick={() => detail(selected)}>Retry discussion</Button></div> : selected ? <><div className="va-discussion-detail__heading"><IconButton className="va-discussion-back" icon={ChevronLeft} label="Back to discussions" onClick={() => setMobileConversationOpen(false)} /><div><StatusChip status={selected.status} /><h2>{selected.title}</h2><Timestamp mode="relative" value={selected.lastActivityAt || selected.updatedAt || selected.createdAt} /></div>{<label className="va-discussion-status-control"><span>Thread status</span><select aria-label="Update discussion status" className="input-field" value={selected.status} onChange={(event) => updateStatus(event.target.value)}>{['open', 'teacher_responded', 'waiting_for_student', 'resolved', 'closed'].map((value) => <option key={value} value={value}>{value.replaceAll('_', ' ')}</option>)}</select></label>}</div><p className="va-discussion-question">{selected.description}</p>
        {attachments(selected.attachments)}
        {user.role === 'admin' && <div className="space-y-2"><label>Assigned teachers<select multiple aria-label="Assigned teachers" className="input-field" value={(selected.assignedTeachers || []).map((person) => person._id || person)} onChange={async (event) => { try { await api.patch(`/doubts/${selected._id}/assign`, { assignedTeachers: [...event.target.selectedOptions].map((option) => option.value) }); await detail(selected); } catch { toast.error('Unable to reassign'); } }}>{people.map((person) => <option key={person._id} value={person._id}>{person.name}</option>)}</select></label><button className="text-red-300" onClick={() => remove()}>Remove abusive discussion</button></div>}
        <div className="va-discussion-messages" data-lenis-prevent>{replies.map((item, index) => {
          const mine = String(item.senderId?._id || item.senderId) === String(user?._id);
          const previous = replies[index - 1];
          const day = formatDaySeparator(item.createdAt);
          const showDay = !previous || formatDaySeparator(previous.createdAt) !== day;
          const author = item.senderId?.displayName || item.senderId?.name || item.senderRole;
          return <div key={item._id} className="va-discussion-message-wrap">
            {showDay && <div className="va-discussion-day"><span>{day}</span></div>}
            <div className={`va-discussion-message ${mine ? 'is-own' : ''}`}>
              {!mine && <Avatar name={author} size="sm" />}
              <div className="va-discussion-bubble">
                <div className="va-discussion-bubble__author"><strong>{author}</strong><Badge tone={item.senderRole === 'admin' ? 'pink' : item.senderRole === 'teacher' ? 'gold' : 'teal'}>{item.senderRole}</Badge></div>
                {item.message && <p>{item.message}</p>}
                {attachments(item.attachments, item._id)}
                <div className="va-discussion-bubble__time"><Timestamp value={item.createdAt} />{item.updatedAt && item.updatedAt !== item.createdAt && <span> · edited</span>}</div>
                {user.role === 'admin' && <button className="text-red-300 text-xs" onClick={() => remove(item._id)}>Remove abusive reply</button>}
              </div>
            </div>
          </div>;
        })}</div>
        <form onSubmit={addReply} className="va-discussion-composer"><textarea aria-label="Write a reply" className="input-field min-h-20" value={reply} onChange={(event) => setReply(event.target.value)} placeholder="Write a thoughtful reply…" /><div><label className="va-discussion-attachment"><Paperclip size={17} /> Attach file<input type="file" aria-label="Reply attachment" accept="image/*,.pdf,audio/*" onChange={(event) => setFile(event.target.files?.[0] || null)} /></label><MediaRecorderInput onFile={setFile} /><Button type="submit" disabled={busy || (!reply.trim() && !file)} icon={Send}>{busy ? 'Sending…' : 'Send reply'}</Button></div>{file && <p className="va-small">Attached: {file.name}</p>}</form></> : <EmptyState icon={MessageCircle} title="Your conversations live here" description="Choose a discussion to read the question and replies." />}</section></div>
  </div>;
}
