import { useId } from 'react';
import { useWinterSeason } from '../../platform/useWinterSeason';
import './winter-app-decor.css';

const bulbs = [
  { x: 9, y: 12, color: '#ffc481' },
  { x: 33, y: 17, color: '#ec6355' },
  { x: 61, y: 12, color: '#c4e7f7' },
  { x: 89, y: 17, color: '#ffac5c' },
  { x: 115, y: 12, color: '#ec7064' },
] as const;

const snow = [
  [5, -12], [13, -3], [26, -8], [39, -15], [49, -5],
  [61, -11], [72, -2], [81, -7], [89, -13], [96, -5],
] as const;

export function WinterAppDecor() {
  const active = useWinterSeason();
  const id = 'winter-' + useId();
  if (!active) return null;
  return <div className="tc-app-winter" aria-hidden="true" data-eg-material="frosted-glass">
    <svg className="tc-app-winter-garland" aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id={id + '-halo'}>
          <stop offset="0" stopColor="#ffc17a" stopOpacity=".42" />
          <stop offset="1" stopColor="#ffc17a" stopOpacity="0" />
        </radialGradient>
        <path id={id + '-sprig'} d="M1 0Q15 1 24 7M5 1l8 7M9 2l9 6m-5-5 9 3M5 0l11 1m-6 1 9 1M2 0l8 5" />
        <pattern id={id + '-garland'} width="132" height="28" patternUnits="userSpaceOnUse">
          <path d="M0 5C22 14 43 14 66 5S111 -4 132 5" fill="none" stroke="#1b382f" strokeWidth="2" />
          <g fill="none" strokeLinecap="round" strokeWidth="1.15">
            <g stroke="#36614e">
              <use href={'#' + id + '-sprig'} x="0" y="3" />
              <use href={'#' + id + '-sprig'} x="21" y="2" />
              <use href={'#' + id + '-sprig'} x="43" y="3" />
              <use href={'#' + id + '-sprig'} x="70" y="2" />
              <use href={'#' + id + '-sprig'} x="99" y="2" />
              <use href={'#' + id + '-sprig'} x="111" y="3" />
            </g>
            <g stroke="#60917a" opacity=".8" transform="translate(132 0) scale(-1 1)">
              <use href={'#' + id + '-sprig'} x="5" y="1" />
              <use href={'#' + id + '-sprig'} x="31" y="4" />
              <use href={'#' + id + '-sprig'} x="58" y="3" />
              <use href={'#' + id + '-sprig'} x="86" y="2" />
              <use href={'#' + id + '-sprig'} x="108" y="3" />
            </g>
          </g>
          {bulbs.map(({ x, y, color }) => <g key={x} className="tc-app-winter-bulb" transform={`translate(${x} ${y})`}>
            <circle r="8" fill={`url(#${id}-halo)`} />
            <path d="M0-8v4" stroke="#567061" strokeWidth="1" />
            <ellipse rx="2.3" ry="3" fill={color} />
            <ellipse cx="-.65" cy="-.9" rx=".7" ry="1.2" fill="#fff5e3" opacity=".8" />
          </g>)}
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id}-garland)`} />
    </svg>
    {snow.map(([left, delay]) => <i key={left} className="tc-app-winter-flake"
      style={{ insetInlineStart: left + '%', animationDelay: delay + 's' }} />)}
  </div>;
}
