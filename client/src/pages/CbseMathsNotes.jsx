import { Navigate } from 'react-router-dom';

// The old Class 10 Maths page and its "choose how to get the notes" modal are replaced by the
// notes store at /notes. Kept as a redirect so existing links and bookmarks keep working.
export default function CbseMathsNotes() {
  return <Navigate to="/notes" replace />;
}