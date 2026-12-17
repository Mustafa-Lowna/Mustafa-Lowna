import * as si from 'simple-icons';

const SIMPLE_ICON_MAP = {
  html5: si.siHtml5,
  css3: si.siCss,
  css: si.siCss,
  javascript: si.siJavascript,
  typescript: si.siTypescript,
  reactjs: si.siReact,
  react: si.siReact,
  nextjs: si.siNextdotjs,
  nodejs: si.siNodedotjs,
  expressjs: si.siExpress,
  express: si.siExpress,
  mongodb: si.siMongodb,
  postgresql: si.siPostgresql,
  tailwindcss: si.siTailwindcss,
  bootstrap: si.siBootstrap,
  docker: si.siDocker,
  git: si.siGit,
  github: si.siGithub,
  coreldraw: si.siCoreldraw,
  canva: si.siCanva,
  figma: si.siFigma,
  instagram: si.siInstagram
};

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  const n = parseInt(clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function relativeLuminance(hex) {
  const [r, g, b] = hexToRgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function resolveBrandColor(rawHex, themeMode, themePalette) {
  if (!rawHex) return themePalette.text;
  const hex = rawHex.startsWith('#') ? rawHex : `#${rawHex}`;
  const lum = relativeLuminance(hex);

  if (themeMode === 'dark') {
    if (lum < 0.14) return themePalette.text;
    return hex;
  }

  // Light theme (#FBF3EC): keep rich contrast for bright yellows/cyans.
  if (lum > 0.62) {
    const [r, g, b] = hexToRgb(hex).map((v) => Math.max(0, Math.round(v * 0.62)));
    return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
  }
  if (lum < 0.04) return themePalette.text;
  return hex;
}

const CUSTOM_ICONS = {
  adobeillustrator: {
    hex: '#FF9A00',
    render: (color) =>
      `<rect x="1.5" y="1.5" width="21" height="21" rx="4.5" fill="none" stroke="${color}" stroke-width="2"/>` +
      `<path d="M7.2 16.5 L9.8 7.5 L11.4 7.5 L14 16.5 M8.1 13.5 H13.1" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>` +
      `<path d="M16.4 10.6 V16.5" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round"/>` +
      `<circle cx="16.4" cy="8.1" r="1.05" fill="${color}"/>`
  },
  adobephotoshop: {
    hex: '#31A8FF',
    render: (color) =>
      `<rect x="1.5" y="1.5" width="21" height="21" rx="4.5" fill="none" stroke="${color}" stroke-width="2"/>` +
      `<path d="M6.8 16.5 V7.6 H10.2 C12.1 7.6 13.1 8.6 13.1 10.2 C13.1 11.8 12.1 12.8 10.2 12.8 H6.8" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>` +
      `<path d="M17.5 11.2 C16.9 10.6 15.8 10.4 15.1 10.9 C14.3 11.4 14.5 12.4 15.5 12.8 L16.7 13.2 C17.7 13.6 17.9 14.8 17 15.6 C16.1 16.3 14.7 16.2 14 15.4" fill="none" stroke="${color}" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/>`
  },
  restapis: {
    hex: null,
    render: (color, accent) =>
      `<path d="M7.5 5.5 C5.8 5.5 5.5 6.8 5.5 8.2 V10.2 C5.5 11.2 4.4 12 3.5 12 C4.4 12 5.5 12.8 5.5 13.8 V15.8 C5.5 17.2 5.8 18.5 7.5 18.5" fill="none" stroke="${color}" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"/>` +
      `<path d="M16.5 5.5 C18.2 5.5 18.5 6.8 18.5 8.2 V10.2 C18.5 11.2 19.6 12 20.5 12 C19.6 12 18.5 12.8 18.5 13.8 V15.8 C18.5 17.2 18.2 18.5 16.5 18.5" fill="none" stroke="${color}" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"/>` +
      `<line x1="9.5" y1="12" x2="14.5" y2="12" stroke="${accent}" stroke-width="1.8" stroke-linecap="round"/>` +
      `<circle cx="9.2" cy="12" r="1.6" fill="${accent}"/>` +
      `<circle cx="14.8" cy="12" r="1.6" fill="${accent}"/>`
  },
  uiuxdesign: {
    hex: null,
    render: (color, accent) =>
      `<rect x="2.5" y="3.5" width="19" height="17" rx="3" fill="none" stroke="${color}" stroke-width="1.8"/>` +
      `<line x1="2.5" y1="8.5" x2="21.5" y2="8.5" stroke="${color}" stroke-width="1.6"/>` +
      `<rect x="5.5" y="11" width="5.5" height="6.5" rx="1.2" fill="${accent}"/>` +
      `<line x1="13.2" y1="12" x2="18.5" y2="12" stroke="${color}" stroke-width="1.7" stroke-linecap="round"/>` +
      `<line x1="13.2" y1="15.5" x2="17" y2="15.5" stroke="${color}" stroke-width="1.7" stroke-linecap="round"/>`
  },
  linkedin: {
    hex: '#0A66C2',
    render: (color) =>
      `<path d="M19.5 2 H4.5 C3.1 2 2 3.1 2 4.5 V19.5 C2 20.9 3.1 22 4.5 22 H19.5 C20.9 22 22 20.9 22 19.5 V4.5 C22 3.1 20.9 2 19.5 2 Z M8.1 18.8 H5.2 V9.7 H8.1 V18.8 Z M6.65 8.4 C5.7 8.4 5 7.65 5 6.75 C5 5.85 5.7 5.1 6.65 5.1 C7.6 5.1 8.3 5.85 8.3 6.75 C8.3 7.65 7.6 8.4 6.65 8.4 Z M18.8 18.8 H15.9 V14.1 C15.9 12.95 15.85 11.5 14.3 11.5 C12.7 11.5 12.45 12.75 12.45 14.0 V18.8 H9.6 V9.7 H12.35 V10.95 H12.4 C12.8 10.2 13.75 9.45 15.15 9.45 C18.1 9.45 18.8 11.4 18.8 13.95 V18.8 Z" fill="${color}"/>`
  },
  portfolio: {
    hex: null,
    render: (color, accent) =>
      `<circle cx="12" cy="12" r="9.5" fill="none" stroke="${color}" stroke-width="1.8"/>` +
      `<ellipse cx="12" cy="12" rx="4.4" ry="9.5" fill="none" stroke="${accent}" stroke-width="1.6"/>` +
      `<line x1="2.8" y1="9" x2="21.2" y2="9" stroke="${color}" stroke-width="1.5"/>` +
      `<line x1="2.8" y1="15" x2="21.2" y2="15" stroke="${color}" stroke-width="1.5"/>`
  },
  email: {
    hex: null,
    render: (color, accent) =>
      `<rect x="2.2" y="4.5" width="19.6" height="15" rx="3" fill="none" stroke="${color}" stroke-width="1.85"/>` +
      `<path d="M3.2 6.2 L12 13.2 L20.8 6.2" fill="none" stroke="${accent}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>`
  }
};

function normalizeKey(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Returns normalized 24x24 SVG markup for any stack or social icon.
 */
export function getIconSvg(name, themeMode, themePalette) {
  const key = normalizeKey(name);
  const official = SIMPLE_ICON_MAP[key];
  if (official?.path) {
    const color = resolveBrandColor(official.hex, themeMode, themePalette);
    return {
      markup: `<path d="${official.path}" fill="${color}"/>`,
      color,
      source: 'simple-icons'
    };
  }

  const custom = CUSTOM_ICONS[key];
  if (custom) {
    const color = custom.hex
      ? resolveBrandColor(custom.hex, themeMode, themePalette)
      : themePalette.text;
    const accent = themePalette.squares[3];
    return {
      markup: custom.render(color, accent),
      color,
      source: 'custom'
    };
  }

  // Clean fallback vector line icon
  const fallbackColor = themePalette.text;
  return {
    markup:
      `<rect x="3" y="3" width="18" height="18" rx="4" fill="none" stroke="${fallbackColor}" stroke-width="1.8"/>` +
      `<path d="M8 15 L12 9 L16 15" fill="none" stroke="${themePalette.squares[3]}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`,
    color: fallbackColor,
    source: 'fallback'
  };
}
