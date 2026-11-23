import { useEffect, useMemo, useState } from 'react';
import api from '../../services/api';
import { Avatar, Badge, Button, EmptyState, IconButton, PageHeader, Skeleton } from '../../design-system/components';
import { ArrowUpDown, Grid2X2, List, Search } from 'lucide-react';

export default function MyStudents() {
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [grade, setGrade] = useState('');
  const [board, setBoard] = useState('');
  const [sort, setSort] = useState('name');
  const [view, setView] = useState(() => localStorage.getItem('va-students-view') || 'table');

  useEffect(() => { api.get('/teacher/students').then(r => { if (r.data.success) setStudents(r.data.students); }).finally(() => setLoading(false)); }, []);

  useEffect(() => localStorage.setItem('va-students-view', view), [view]);
  useEffect(() => {
    const timeout = window.setTimeout(() => setDebouncedSearch(search), 250);
    return () => window.clearTimeout(timeout);
  }, [search]);

  const grades = useMemo(() => [...new Set(students.map((student) => student.grade).filter(Boolean))].sort(), [students]);
  const boards = useMemo(() => [...new Set(students.map((student) => student.board).filter(Boolean))].sort(), [students]);
  const filtered = useMemo(() => {
    const query = debouncedSearch.trim().toLowerCase();
    return students
      .filter((student) => !query || `${student.displayName || student.name} ${student.studentId || ''} ${student.grade || ''} ${student.board || ''} ${student.course?.title || ''}`.toLowerCase().includes(query))
      .filter((student) => !grade || student.grade === grade)
      .filter((student) => !board || student.board === board)
      .sort((a, b) => {
        if (sort === 'grade') return String(a.grade || '').localeCompare(String(b.grade || ''));
        if (sort === 'activity') return String(b.lastActive || '').localeCompare(String(a.lastActive || ''));
        return String(a.displayName || a.name || '').localeCompare(String(b.displayName || b.name || ''));
      });
  }, [students, debouncedSearch, grade, board, sort]);

  const assignedChip = (value) => value ? <Badge tone="teal">{value}</Badge> : <Badge tone="gray" dot>Not assigned</Badge>;
  const studentCard = (student) => (
    <article className="va-student-card" key={student._id}>
      <div className="va-student-card__identity">
        <Avatar name={student.displayName || student.name} tone="teal" />
        <div><strong>{student.displayName || student.name}</strong><span>{student.studentId || 'Student ID unavailable'}</span></div>
      </div>
      <div className="va-student-card__chips">{assignedChip(student.grade)}{assignedChip(student.board)}{assignedChip(student.course?.title)}</div>
      <div className="va-student-card__performance"><span>Attendance / performance</span><div><i style={{ width: `${Math.min(100, Number(student.attendancePercent || 0))}%` }} /></div></div>
      <footer><span>{student.lastActive ? `Active ${student.lastActive}` : 'Last active unavailable'}</span><Button variant="ghost" href={`/teacher/students/${student._id}`}>View profile</Button></footer>
    </article>
  );

  return <div className="va-dashboard-stack">
    <PageHeader title="My Students" subtitle={`${students.length} students assigned to you`} />
    <section className="va-card va-student-directory">
      <header className="va-student-toolbar">
        <label className="va-search"><Search size={17} aria-hidden="true" /><span className="va-sr-only">Search students</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search name, ID or course…" /></label>
        <select className="va-input" value={grade} onChange={(event) => setGrade(event.target.value)} aria-label="Filter by grade"><option value="">All grades</option>{grades.map((value) => <option key={value} value={value}>{value}</option>)}</select>
        <select className="va-input" value={board} onChange={(event) => setBoard(event.target.value)} aria-label="Filter by board"><option value="">All boards</option>{boards.map((value) => <option key={value} value={value}>{value}</option>)}</select>
        <Button variant="ghost" icon={ArrowUpDown} onClick={() => setSort(sort === 'name' ? 'grade' : sort === 'grade' ? 'activity' : 'name')}>Sort: {sort}</Button>
        <div className="va-student-view-toggle" aria-label="Student view"><IconButton icon={List} label="Table view" className={view === 'table' ? 'is-active' : ''} onClick={() => setView('table')} /><IconButton icon={Grid2X2} label="Card view" className={view === 'cards' ? 'is-active' : ''} onClick={() => setView('cards')} /></div>
      </header>
      {loading ? <Skeleton lines={8} label="Loading students" /> : !filtered.length ? <EmptyState title="No students match" description="Adjust the filters or try another search." /> : view === 'cards'
        ? <div className="va-student-cards">{filtered.map(studentCard)}</div>
        : <div className="va-student-table-scroll" data-lenis-prevent><table className="va-student-table"><thead><tr><th>Name</th><th>Grade</th><th>Board</th><th>Course</th><th>Status</th><th>Actions</th></tr></thead><tbody>{filtered.map((student) => <tr key={student._id}><td><div className="va-person-cell"><Avatar name={student.displayName || student.name} size="sm" /><div><strong>{student.displayName || student.name}</strong><span>{student.studentId || 'Student ID unavailable'}</span></div></div></td><td>{assignedChip(student.grade)}</td><td>{assignedChip(student.board)}</td><td>{assignedChip(student.course?.title)}</td><td><div className="va-student-mini-progress"><span>{student.attendancePercent ?? 0}% attendance</span><div><i style={{ width: `${Math.min(100, Number(student.attendancePercent || 0))}%` }} /></div></div></td><td><Button variant="ghost" href={`/teacher/students/${student._id}`}>View profile</Button></td></tr>)}</tbody></table></div>}
    </section>
  </div>;
}
