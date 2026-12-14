/** The game's picture, drawn in code: the wearer ducking a cream pie with one lens already splatted, and the chef winding up the next thing. Used in the lobby and on the results. */
export const Art = ({ className = 'dds-art' }: { className?: string }) => <svg className={className} viewBox="0 0 320 200" role="img" aria-label="Someone in glasses ducks under a flying cream pie, one lens already splatted, while a grinning chef winds up a tomato behind the counter.">
  <rect width="320" height="200" rx="18" fill="#1b1548"/>
  <circle cx="252" cy="84" r="118" fill="#ff8a3c" opacity=".2"/><circle cx="252" cy="84" r="70" fill="#ffd24a" opacity=".2"/>
  {/* Tiles on the back wall. */}
  <g stroke="#fff6e5" strokeWidth="2" opacity=".1"><path d="M0 34 H320 M0 68 H320 M0 102 H320 M40 0 V136 M100 0 V136 M160 0 V136 M220 0 V136 M280 0 V136"/></g>
  {/* The chef, winding up. */}
  <g stroke="#0b1030" strokeWidth="5" strokeLinejoin="round" strokeLinecap="round">
    <path d="M214 196 V132 q0 -22 38 -22 q38 0 38 22 V196 z" fill="#fff6e5"/>
    <path d="M280 124 q22 -14 20 -52" fill="none" stroke="#0b1030" strokeWidth="19"/><path d="M280 124 q22 -14 20 -52" fill="none" stroke="#fff6e5" strokeWidth="10"/>
    <circle cx="252" cy="88" r="26" fill="#ffcf9f"/>
    <path d="M226 68 q-16 -6 -8 -24 q-4 -22 20 -20 q14 -16 28 0 q24 -2 20 20 q8 18 -8 24 z" fill="#fff6e5"/>
    <circle cx="300" cy="58" r="15" fill="#ff5748"/><path d="M293 46 l7 5 l7 -5 M300 51 v-8" fill="none" stroke="#3ddc84" strokeWidth="4"/>
  </g>
  <path d="M238 96 q14 16 28 0 z" fill="#0b1030"/><path d="M243 99 q9 5 18 0" stroke="#fff6e5" strokeWidth="3" fill="none"/>
  <g fill="#0b1030"><circle cx="242" cy="84" r="4"/><circle cx="262" cy="84" r="4"/></g><path d="M234 74 l12 4 M270 74 l-12 4" stroke="#0b1030" strokeWidth="4" strokeLinecap="round"/>
  {/* The counter. */}
  <g stroke="#0b1030" strokeWidth="5" strokeLinejoin="round"><rect x="184" y="150" width="150" height="60" rx="8" fill="#ff5748"/><rect x="176" y="140" width="160" height="16" rx="6" fill="#fff6e5"/></g>
  <g stroke="#0b1030" strokeWidth="4"><ellipse cx="214" cy="136" rx="17" ry="6" fill="#e9a857"/><path d="M200 133 q14 -14 28 0" fill="#fff6e5"/></g>
  {/* The pie in the air, with its whoosh. */}
  <g stroke="#fff6e5" strokeWidth="5" strokeLinecap="round" opacity=".8"><path d="M176 40 h34 M186 58 h40 M180 76 h26"/></g>
  <g transform="rotate(-18 136 58)" stroke="#0b1030" strokeWidth="5" strokeLinejoin="round">
    <path d="M100 62 h72 l-10 18 h-52 z" fill="#e9a857"/><ellipse cx="136" cy="62" rx="38" ry="11" fill="#c97f3a"/>
    <path d="M104 60 q4 -20 18 -12 q6 -16 18 -4 q12 -12 16 4 q14 -6 12 12 q-32 10 -64 0 z" fill="#fff6e5"/><circle cx="138" cy="40" r="6" fill="#ff5748"/>
  </g>
  {/* The wearer, ducking, one hand up to swat. */}
  <g stroke="#0b1030" strokeWidth="5" strokeLinejoin="round" strokeLinecap="round">
    <path d="M10 204 q0 -44 52 -44 q52 0 52 44 z" fill="#28c6e7"/>
    <path d="M110 176 q30 -8 30 -44" fill="none" strokeWidth="19"/><path d="M110 176 q30 -8 30 -44" fill="none" stroke="#28c6e7" strokeWidth="10"/>
    <path d="M128 136 l-6 -20 l9 14 l0 -22 l7 21 l5 -19 l2 22 l8 -12 l-5 22 q-10 10 -20 -6 z" fill="#ffcf9f" strokeWidth="4"/>
    <g transform="rotate(-10 64 132)"><circle cx="64" cy="132" r="34" fill="#ffcf9f"/><path d="M30 122 q6 -34 40 -30 q26 2 28 28 q-34 -18 -68 2 z" fill="#5a3a22"/>
      <rect x="34" y="124" width="28" height="22" rx="8" fill="#9fe8f7"/><rect x="70" y="124" width="28" height="22" rx="8" fill="#9fe8f7"/><path d="M62 134 h8" fill="none"/>
      <path d="M50 156 q14 -8 26 2" fill="none" strokeWidth="4"/></g>
  </g>
  {/* Cream on one lens and in the hair, dripping. */}
  <g fill="#fff6e5" stroke="#0b1030" strokeWidth="3.5" strokeLinejoin="round">
    <path d="M64 128 q-2 -12 10 -10 q4 -10 14 -2 q12 -4 10 8 q8 8 -4 12 q2 14 -6 2 q-6 10 -12 2 q-4 16 -8 -2 q-10 0 -4 -10 z"/>
    <path d="M36 98 q4 -14 16 -8 q8 -10 16 0 q12 -2 8 10 q-6 4 -10 0 q0 14 -6 2 q-8 6 -12 0 q-2 12 -6 2 z"/>
  </g>
  {/* Splats that already missed. */}
  <g fill="#ff5748" stroke="#0b1030" strokeWidth="3"><path d="M150 168 l6 -9 l3 10 l10 -3 l-6 9 l8 6 l-11 1 l0 10 l-7 -8 l-9 5 l4 -10 l-9 -5 z"/></g>
  <g fill="#ffd24a" stroke="#0b1030" strokeWidth="3"><path d="M20 30 l5 -8 l3 9 l9 -2 l-6 7 l6 7 l-9 -1 l-2 9 l-5 -8 l-8 3 l5 -8 l-7 -5 z"/></g>
</svg>;
