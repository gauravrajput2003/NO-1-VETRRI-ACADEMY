import { Link } from 'react-router-dom';
import { ArrowRight, ShoppingCart } from 'lucide-react';
import { COPY } from './notesCopy';

/**
 * The ONE gold button on the notes pages. Every buy button/link in the notes store is this component,
 * so the label comes from a single copy key (COPY.buy.label) and the style is the only gold fill on screen.
 * `edition` pre-selects the board at checkout (Class 10: 'cbse' or 'matric').
 */
export const checkoutPath = ({ classLevel = 10, edition } = {}) => (
  `/notes/checkout?class=${classLevel}${classLevel === 10 && edition && edition !== 'all' ? `&edition=${edition}` : ''}`
);

export default function BuyButton({ edition, classLevel = 10, className = '', compact = false, icon = true, ...rest }) {
  return (
    <Link to={checkoutPath({ classLevel, edition })} className={`ns-button ns-button-buy${compact ? ' ns-button-compact' : ''} ${className}`.trim()} {...rest}>
      {icon && <ShoppingCart size={compact ? 17 : 20} aria-hidden="true" />}
      <span>{COPY.buy.label}</span>
      {!compact && <ArrowRight size={19} aria-hidden="true" />}
    </Link>
  );
}
