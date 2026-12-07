/** The game's picture, drawn in code: a teapot that is not quite a teapot, under the giant's glasses. Used in the lobby and on the results. */
export const Art = ({ className = 'tt-art' }: { className?: string }) => <svg className={className} viewBox="0 0 320 200" role="img" aria-label="A teapot with a mouse's ears and tail, caught in a pool of light under a giant pair of glasses.">
  <rect width="320" height="200" rx="18" fill="#141c52"/>
  {/* The gaze: a cone of light from the glasses to a pool on the floor. */}
  <path d="M120 44 L52 176 L268 176 L200 44 Z" fill="#fff3c4" opacity=".16"/>
  <ellipse cx="160" cy="170" rx="118" ry="20" fill="#ffd24a"/><ellipse cx="160" cy="170" rx="118" ry="20" fill="none" stroke="#fff6e5" strokeWidth="3" strokeDasharray="2 9" strokeLinecap="round"/>
  {/* The giant's glasses. */}
  <g stroke="#0b1030" strokeWidth="5"><rect x="92" y="14" width="60" height="36" rx="14" fill="#28c6e7"/><rect x="168" y="14" width="60" height="36" rx="14" fill="#28c6e7"/><path d="M152 30 h16 M92 28 L70 20 M228 28 L250 20" fill="none" strokeLinecap="round"/></g>
  <path d="M104 24 q10 -6 22 -2 M180 24 q10 -6 22 -2" stroke="#fff6e5" strokeWidth="4" fill="none" strokeLinecap="round"/>
  {/* The tail and the ears give it away. */}
  <path d="M214 150 q40 6 44 -22 q2 -18 -14 -16" fill="none" stroke="#ff9ab0" strokeWidth="6" strokeLinecap="round"/>
  <g stroke="#0b1030" strokeWidth="4"><circle cx="134" cy="84" r="17" fill="#ffd2dc"/><circle cx="186" cy="84" r="17" fill="#ffd2dc"/></g>
  {/* The teapot. */}
  <g stroke="#0b1030" strokeWidth="5" strokeLinejoin="round">
    <path d="M104 132 q-34 -6 -30 -34 q2 -10 12 -8" fill="none" strokeLinecap="round"/><path d="M212 124 q26 -4 34 -30 l14 6 q-8 40 -44 46 z" fill="#fff6e5"/>
    <ellipse cx="160" cy="128" rx="58" ry="44" fill="#fff6e5"/><path d="M106 116 q54 -22 108 0" fill="none" stroke="#ff5748" strokeWidth="9"/><path d="M130 88 q30 -12 60 0 l-4 10 q-26 -8 -52 0 z" fill="#ff5748"/><circle cx="160" cy="78" r="8" fill="#ff5748"/>
  </g>
  <g fill="#0b1030"><circle cx="142" cy="134" r="6"/><circle cx="178" cy="134" r="6"/><ellipse cx="160" cy="148" rx="5" ry="4" fill="#ff9ab0" stroke="#0b1030" strokeWidth="2.5"/></g>
  <g fill="#fff6e5"><circle cx="144" cy="132" r="2"/><circle cx="180" cy="132" r="2"/></g>
  <path d="M148 150 l-22 -4 M148 154 l-20 6 M172 150 l22 -4 M172 154 l20 6" stroke="#0b1030" strokeWidth="2.5" strokeLinecap="round"/>
  {/* Crumbs. */}
  <g fill="#ffe45c" stroke="#0b1030" strokeWidth="2.5" strokeLinejoin="round"><path d="M70 176 l8 -13 l8 13 z"/><path d="M238 182 l7 -11 l7 11 z"/><path d="M96 188 l6 -10 l6 10 z"/></g>
</svg>;
