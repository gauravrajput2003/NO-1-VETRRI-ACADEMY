import { Link } from 'react-router-dom';
import { trackSampleClick } from '../../services/notesApi';
import { SAMPLE_FILES } from './notesConfig';

/**
 * Every "Try free sample" button on the site is this one component, so they all open the same
 * reader and all report one anonymous count ("source" = which button: bar, header, hero, sticky, section).
 */
export default function SampleLink({ source, board = 'cbse', className, children, ...rest }) {
  const file = SAMPLE_FILES[board];
  return (
    <Link to={file.readerPath} className={className} onClick={() => trackSampleClick(source, board)} {...rest}>
      {children}
    </Link>
  );
}
