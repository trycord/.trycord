import { useWinterSeason } from '../../platform/useWinterSeason';
import './winter-app-decor.css';

export function WinterAppDecor() {
  const active = useWinterSeason();
  if (!active) return null;
  return <div className="tc-app-winter" aria-hidden="true" data-eg-material="frosted-glass">
    <i className="tc-app-winter-flake tc-app-winter-flake--one" />
    <i className="tc-app-winter-flake tc-app-winter-flake--two" />
    <i className="tc-app-winter-flake tc-app-winter-flake--three" />
    <i className="tc-app-winter-flake tc-app-winter-flake--four" />
    <span className="tc-app-winter-ornaments"><i /><i /><i /></span>
  </div>;
}
