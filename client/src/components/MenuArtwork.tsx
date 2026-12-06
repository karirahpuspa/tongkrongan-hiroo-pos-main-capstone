import React, { useState } from 'react';
import { MenuItem } from '../types/pos';

interface MenuArtworkProps {
  menu: Pick<MenuItem, 'name' | 'category' | 'illustration_key' | 'image_url'> & {
    code?: string;
  };
  className?: string;
}

const PALETTES: Record<string, { bg: string; accent: string }> = {
  kopi_susu: { bg: '#EEE2CB', accent: '#6B3E26' },
  americano: { bg: '#EEE2CB', accent: '#2E1F18' },
  cafe_latte: { bg: '#EEE2CB', accent: '#9A5B32' },
  kopi_tubruk: { bg: '#EEE2CB', accent: '#4A2C1D' },
  matcha: { bg: '#EEE2CB', accent: '#5A8B27' },
  lemon_tea: { bg: '#EEE2CB', accent: '#C68B19' },
  teh_manis: { bg: '#EEE2CB', accent: '#A8581E' },
  air_mineral: { bg: '#EEE2CB', accent: '#2C6B7C' },
  pisang_goreng: { bg: '#EEE2CB', accent: '#B86614' },
  kentang_goreng: { bg: '#EEE2CB', accent: '#C97B18' },
  roti_bakar: { bg: '#EEE2CB', accent: '#7B3F1D' },
  mie_goreng: { bg: '#EEE2CB', accent: '#B9431C' },
  chicken_katsu: { bg: '#EEE2CB', accent: '#9B481B' },
};

// Format foto yang dicoba, berurutan, di client/public/menu/
const FORMATS = ['jpg', 'jpeg', 'png', 'webp'];

// Foto online (Wikimedia Commons) per kode menu. Ganti nama file di sini bila kurang cocok.
const ONLINE_PHOTOS: Record<string, string> = {
  'KOP-01': 'Es_kopi_susu_kekinian_di_Yogyakarta%2C_Indonesia.jpg',
  'KOP-02': 'Ice_coffee_image.jpg',
  'KOP-03': 'Caffe_Latte_cup.jpg',
  'KOP-04': 'Javanese_Kopi_Tubruk.jpg',
  'NON-01': 'Matcha_Latte_im_Glas.jpg',
  'NON-02': 'Iced_lemon_tea.jpg',
  'NON-03': 'ES_TEH_MANIS.jpg',
  'NON-04': 'A_bottle_of_Aqua_mineral_water.JPG',
  'CEM-01': 'Pisang_goreng_klasik.jpg',
  'CEM-02': 'French_Fries.JPG',
  'CEM-03': 'Roti_bakar.jpg',
  'MAK-01': 'Mi_goreng.JPG',
  'MAK-02': 'Foto_Makanan_Chicken_Katsu.jpg',
};

// Foto estetik dari Pexels (angka = nomor foto di akhir tautan pexels.com/photo/...)
const PEXELS_PHOTOS: Record<string, number> = {
  'KOP-01': 10738363,
  'KOP-02': 17576001,
  'KOP-03': 10633964,
  'KOP-04': 10589829,
  'KOP-14': 4409246,
  'NON-01': 8004562,
  'NON-02': 40594,
  'NON-04': 31012801,
  'CEM-02': 2235832,
  'MAK-02': 6249394,
};

export const MenuArtwork: React.FC<MenuArtworkProps> = ({ menu, className = '' }) => {
  const [failed, setFailed] = useState<string[]>([]);

  // Urutan: unggahan Owner, foto di folder, Pexels, Wikimedia, lalu ilustrasi
  const online = menu.code ? ONLINE_PHOTOS[menu.code] : undefined;
  const pexels = menu.code ? PEXELS_PHOTOS[menu.code] : undefined;
  const sources = [
    menu.image_url,
    ...(menu.code ? FORMATS.map((ext) => `/menu/${menu.code}.${ext}`) : []),
    pexels &&
      `https://images.pexels.com/photos/${pexels}/pexels-photo-${pexels}.jpeg?auto=compress&cs=tinysrgb&w=800&h=600&fit=crop`,
    online && `https://commons.wikimedia.org/wiki/Special:FilePath/${online}?width=800`,
  ].filter((src): src is string => Boolean(src));
  const photo = sources.find((src) => !failed.includes(src));

  if (photo) {
    return (
      <div className={`relative overflow-hidden bg-crema ${className}`}>
        <img
          key={photo}
          src={photo}
          alt={menu.name}
          referrerPolicy="no-referrer"
          onError={() => setFailed((prev) => [...prev, photo])}
          className="h-full w-full object-cover sepia-[.2] saturate-[.9] brightness-[.97]"
        />
      </div>
    );
  }

  const palette = PALETTES[menu.illustration_key] ?? {
    bg: '#EEE2CB',
    accent: '#8D3B19',
  };

  return (
    <div
      className={`relative flex items-center justify-center overflow-hidden ${className}`}
      style={{ backgroundColor: palette.bg }}
      aria-label={menu.name}
    >
      <svg
        viewBox="0 0 160 110"
        className="h-full w-full p-2"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <circle cx="80" cy="55" r="42" fill="#FAF6EA" stroke="#1B4532" strokeWidth="1.5" />
        {renderMotif(menu.illustration_key, menu.category, palette.accent)}
      </svg>
    </div>
  );
};

function renderMotif(key: string, category: string, accent: string) {
  if (key === 'kopi_susu' || key === 'americano' || key === 'teh_manis' || key === 'lemon_tea') {
    return (
      <g>
        {/* Iced cup */}
        <path
          d="M58 34H102L96 86H64L58 34Z"
          fill="#FFFFFF"
          stroke="#1B4532"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <path
          d="M61 52H99L96 86H64L61 52Z"
          fill={accent}
          opacity="0.88"
        />
        <path
          d="M55 34H105"
          stroke="#1B4532"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <path
          d="M84 18L78 48"
          stroke="#1B4532"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <rect x="67" y="42" width="10" height="10" rx="2" fill="#FAF6EA" stroke="#1B4532" strokeWidth="1.5" />
        <rect x="81" y="44" width="9" height="9" rx="2" fill="#FAF6EA" stroke="#1B4532" strokeWidth="1.5" />
      </g>
    );
  }

  if (key === 'matcha') {
    return (
      <g>
        <path
          d="M58 36H102L96 86H64L58 36Z"
          fill="#FFFFFF"
          stroke="#1B4532"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <path d="M60 48H100L98 63H62L60 48Z" fill="#659826" />
        <path d="M62 63H98L96 86H64L62 63Z" fill="#EFE7D6" />
        <path d="M88 18L80 46" stroke="#1B4532" strokeWidth="2.5" strokeLinecap="round" />
      </g>
    );
  }

  if (key === 'cafe_latte' || key === 'kopi_tubruk' || category === 'Kopi') {
    return (
      <g>
        <path
          d="M54 44H98V66C98 77 89 84 76 84C63 84 54 77 54 66V44Z"
          fill="#FFFFFF"
          stroke="#1B4532"
          strokeWidth="2"
        />
        <path
          d="M98 49H105C109 49 112 52 112 57C112 62 109 65 105 65H98"
          stroke="#1B4532"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <ellipse cx="76" cy="44" rx="22" ry="6" fill={accent} stroke="#1B4532" strokeWidth="2" />
        <path d="M68 44C72 41 80 41 84 44" stroke="#FAF6EA" strokeWidth="2" strokeLinecap="round" />
        <path d="M46 86H106" stroke="#1B4532" strokeWidth="2" strokeLinecap="round" />
      </g>
    );
  }

  if (key === 'air_mineral') {
    return (
      <g>
        <rect x="68" y="26" width="24" height="58" rx="6" fill="#FFFFFF" stroke="#1B4532" strokeWidth="2" />
        <rect x="74" y="19" width="12" height="7" rx="2" fill={accent} stroke="#1B4532" strokeWidth="2" />
        <rect x="68" y="45" width="24" height="16" fill={accent} opacity="0.85" />
      </g>
    );
  }

  if (key === 'kentang_goreng') {
    return (
      <g>
        <path d="M63 30L67 54M72 26L74 54M81 25L81 54M90 27L88 54M97 32L93 54" stroke="#EAB308" strokeWidth="4.5" strokeLinecap="round" />
        <path d="M58 50H102L95 84H65L58 50Z" fill="#C93B2B" stroke="#1B4532" strokeWidth="2" strokeLinejoin="round" />
        <circle cx="80" cy="67" r="6" fill="#F5E74B" stroke="#1B4532" strokeWidth="1.5" />
      </g>
    );
  }

  if (key === 'pisang_goreng' || key === 'roti_bakar' || category === 'Cemilan') {
    return (
      <g>
        <ellipse cx="80" cy="74" rx="34" ry="10" fill="#FFFFFF" stroke="#1B4532" strokeWidth="2" />
        <rect x="56" y="44" width="22" height="22" rx="4" fill="#F4C77B" stroke="#1B4532" strokeWidth="2" />
        <rect x="76" y="38" width="24" height="24" rx="4" fill="#E39D46" stroke="#1B4532" strokeWidth="2" />
        <path d="M62 50H72M82 46H94" stroke="#4A2C1D" strokeWidth="2.5" strokeLinecap="round" />
      </g>
    );
  }

  // Makanan (Mie Goreng / Chicken Katsu)
  return (
    <g>
      <path
        d="M48 56H112C110 74 96 84 80 84C64 84 50 74 48 56Z"
        fill="#FFFFFF"
        stroke="#1B4532"
        strokeWidth="2"
      />
      <path d="M54 56C60 44 100 44 106 56" fill={accent} stroke="#1B4532" strokeWidth="2" />
      <circle cx="80" cy="46" r="8" fill="#FFFDF5" stroke="#1B4532" strokeWidth="1.5" />
      <circle cx="80" cy="46" r="4" fill="#F59E0B" />
    </g>
  );
}