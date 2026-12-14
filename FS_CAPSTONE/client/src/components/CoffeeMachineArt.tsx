import React from 'react';

// Ilustrasi mesin espresso (vektor, tetap tajam di semua ukuran layar)
// beserta lingkaran dan garis penghubung ke dua kartu.
export const CoffeeMachineArt: React.FC<{ className?: string }> = ({ className }) => (
  <svg viewBox="0 20 460 420" className={`anim-naik ${className ?? ''}`} aria-hidden="true">
    <defs>
      {/* Warna bodi hijau: kiri gelap, tengah terang, kanan gelap */}
      <linearGradient id="bodi" x1="0" x2="1" y1="0" y2="0">
        <stop offset="0" stopColor="#10291e" />
        <stop offset="0.22" stopColor="#2f6b50" />
        <stop offset="0.55" stopColor="#1b4532" />
        <stop offset="1" stopColor="#0d2319" />
      </linearGradient>
      <linearGradient id="krom" x1="0" x2="1" y1="0" y2="0">
        <stop offset="0" stopColor="#7d817f" />
        <stop offset="0.2" stopColor="#f7f8f6" />
        <stop offset="0.45" stopColor="#b4b8b5" />
        <stop offset="0.7" stopColor="#eef0ed" />
        <stop offset="1" stopColor="#6f7371" />
      </linearGradient>
      <linearGradient id="panel" x1="0" x2="0" y1="0" y2="1">
        <stop offset="0" stopColor="#8d918e" />
        <stop offset="0.25" stopColor="#d9dcd8" />
        <stop offset="1" stopColor="#f1f2ee" />
      </linearGradient>
      <radialGradient id="merah" cx="0.35" cy="0.3" r="0.75">
        <stop offset="0" stopColor="#ff8a73" />
        <stop offset="0.45" stopColor="#ee4129" />
        <stop offset="1" stopColor="#9c2112" />
      </radialGradient>
      <linearGradient id="cangkir" x1="0" x2="1" y1="0" y2="0">
        <stop offset="0" stopColor="#c92f1b" />
        <stop offset="0.3" stopColor="#ff6a50" />
        <stop offset="1" stopColor="#a82414" />
      </linearGradient>
      <radialGradient id="bayang">
        <stop offset="0" stopColor="#1b4532" stopOpacity="0.4" />
        <stop offset="1" stopColor="#1b4532" stopOpacity="0" />
      </radialGradient>
    </defs>

    {/* Lingkaran dan garis penghubung */}
    <g fill="none" stroke="#1b4532" strokeOpacity="0.16" strokeWidth="1.5">
      <circle cx="230" cy="230" r="205" />
      <circle cx="230" cy="230" r="170" />
      <path d="M0 230H25M435 230H460" />
    </g>
    <circle className="anim-titik" cx="25" cy="230" r="5" fill="#ee4129" />
    <circle className="anim-titik" cx="435" cy="230" r="5" fill="#ee4129" />

    <ellipse cx="230" cy="422" rx="195" ry="17" fill="url(#bayang)" />

    {/* Cangkir di atas dan pagar penahan */}
    {[150, 258].map((x) => (
      <g key={x}>
        <path d={`M${x} 74L${x + 7} 46H${x + 45}L${x + 52} 74Z`} fill="#faf6ea" stroke="#d6c9a8" />
        <path d={`M${x + 5} 66H${x + 47}`} stroke="#ee4129" strokeWidth="4" />
      </g>
    ))}
    <path d="M94 78V64Q94 58 100 58H360Q366 58 366 64V78" fill="none" stroke="url(#krom)" strokeWidth="5" />
    <rect x="76" y="73" width="308" height="14" rx="7" fill="url(#krom)" />

    {/* Dinding belakang area seduh */}
    <rect x="94" y="196" width="272" height="168" fill="url(#panel)" />
    <rect x="82" y="196" width="30" height="168" fill="url(#bodi)" />
    <rect x="348" y="196" width="30" height="168" fill="url(#bodi)" />

    {/* Kepala mesin */}
    <rect x="70" y="84" width="320" height="124" rx="24" fill="url(#bodi)" />
    <path d="M96 94H364" stroke="#fff" strokeOpacity="0.22" strokeWidth="3" strokeLinecap="round" />
    <rect x="82" y="196" width="296" height="5" rx="2.5" fill="url(#krom)" />

    {/* Manometer */}
    <circle cx="230" cy="143" r="42" fill="url(#krom)" />
    <circle cx="230" cy="143" r="34" fill="#fdfbf4" />
    <path d="M209 160A27 27 0 1 1 251 160" fill="none" stroke="#1b4532" strokeWidth="5" strokeDasharray="1.5 7" />
    <path className="anim-jarum" d="M230 143L248 126" stroke="#ee4129" strokeWidth="3" strokeLinecap="round" />
    <circle cx="230" cy="143" r="4.5" fill="#1b4532" />
    <path d="M204 134A28 28 0 0 1 226 115" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" opacity="0.8" />

    {/* Dua kenop */}
    {[128, 332].map((x) => (
      <g key={x}>
        <circle cx={x} cy="145" r="25" fill="url(#krom)" />
        <circle cx={x} cy="145" r="19" fill="url(#merah)" />
        <path d={`M${x} 131V142`} stroke="#fff" strokeWidth="3.5" strokeLinecap="round" />
      </g>
    ))}

    {/* Kepala seduh dan portafilter */}
    <rect x="195" y="206" width="70" height="22" rx="4" fill="url(#krom)" />
    <rect x="184" y="227" width="92" height="23" rx="8" fill="url(#krom)" />
    <path d="M211 250H225L222 266H214ZM235 250H249L246 266H238Z" fill="url(#krom)" />
    <path d="M192 241L128 282" stroke="url(#krom)" strokeWidth="13" strokeLinecap="round" />
    <path d="M169 256L122 286" stroke="#ee4129" strokeWidth="23" strokeLinecap="round" />
    <path d="M163 253L122 279" stroke="#fff" strokeOpacity="0.35" strokeWidth="5" strokeLinecap="round" />

    {/* Pipa uap */}
    <path d="M318 206V222Q318 232 324 244L342 322" fill="none" stroke="#7d817f" strokeWidth="9" strokeLinecap="round" />
    <path d="M318 206V222Q318 232 324 244L342 322" fill="none" stroke="#f1f2ee" strokeWidth="3" strokeLinecap="round" />

    {/* Aliran kopi */}
    <path className="anim-kopi" d="M218 267V318M242 267V318" stroke="#6b3a1e" strokeWidth="3" strokeLinecap="round" />

    {/* Nampan tetes */}
    <path d="M92 354H368L392 377H68Z" fill="url(#krom)" />
    <path d="M110 360H350M100 366H360M90 372H370" stroke="#4d5250" strokeWidth="2" strokeLinecap="round" />

    {/* Cangkir */}
    <ellipse cx="230" cy="366" rx="48" ry="6" fill="#000" opacity="0.18" />
    <path d="M265 325H274a15 15 0 0 1 0 30H260" fill="none" stroke="url(#cangkir)" strokeWidth="8" />
    <path d="M193 315H267V334C267 357 252 367 230 367S193 357 193 334Z" fill="url(#cangkir)" />
    <ellipse cx="230" cy="315" rx="37" ry="7" fill="#ffd9cf" />
    <ellipse cx="230" cy="316" rx="31" ry="5" fill="#7a4322" />

    {/* Uap panas dari cangkir */}
    <g fill="none" stroke="#7d8c84" strokeWidth="4" strokeLinecap="round">
      {[
        { d: 'M200 308q-9-11 0-22t0-22', delay: '0s' },
        { d: 'M231 300q9-11 0-22t0-22', delay: '0.9s' },
        { d: 'M261 308q-9-11 0-22t0-22', delay: '1.7s' },
      ].map(({ d, delay }) => (
        <path key={d} className="anim-uap" style={{ animationDelay: delay }} d={d} />
      ))}
    </g>

    {/* Alas dan kaki */}
    <rect x="68" y="376" width="324" height="34" rx="10" fill="url(#bodi)" />
    <rect x="80" y="381" width="300" height="2.5" rx="1" fill="#fff" opacity="0.2" />
    <rect x="92" y="409" width="34" height="12" rx="4" fill="#0d2319" />
    <rect x="334" y="409" width="34" height="12" rx="4" fill="#0d2319" />
  </svg>
);