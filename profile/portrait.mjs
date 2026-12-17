import { access } from 'node:fs/promises';
import { resolve } from 'node:path';
import sharp from 'sharp';

/**
 * Generates the processed cropped portrait asset (preserving the original file)
 * and extracts a 40x40 7-shade contribution-grid matrix for light and dark themes.
 */
export async function buildPortraitGrids({ sourcePath, processedPath, themes }) {
  const absSource = resolve(process.cwd(), sourcePath);
  const absProcessed = resolve(process.cwd(), processedPath);

  await access(absSource);

  const meta = await sharp(absSource).metadata();
  const srcW = meta.width || 1000;
  const srcH = meta.height || 1000;

  // Center-crop tightly around head, face, and upper shoulders while preserving proportions.
  const cropSize = Math.round(Math.min(srcW * 0.68, srcH * 0.56));
  const left = Math.max(0, Math.round((srcW - cropSize) / 2));
  const top = Math.max(0, Math.round(srcH * 0.055));
  const safeWidth = Math.min(cropSize, srcW - left);
  const safeHeight = Math.min(cropSize, srcH - top);
  const finalSize = Math.min(safeWidth, safeHeight);

  // Save clean 800x800 portrait asset without altering the original uploaded photo.
  await sharp(absSource)
    .extract({ left, top, width: finalSize, height: finalSize })
    .resize(800, 800, { kernel: 'lanczos3' })
    .jpeg({ quality: 92, mozjpeg: true })
    .toFile(absProcessed);

  // Downsample to 40x40 with balanced tone preservation for crisp facial details.
  const { data: rgba } = await sharp(absSource)
    .extract({ left, top, width: finalSize, height: finalSize })
    .resize(40, 40, { kernel: 'lanczos3' })
    .modulate({ brightness: 1.03, saturation: 0.92 })
    .linear(1.06, -6)
    .sharpen({ sigma: 0.85, m1: 0.6, m2: 1.4 })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const W = 40;
  const H = 40;
  const lum = new Float32Array(W * H);
  const sat = new Float32Array(W * H);

  for (let i = 0; i < W * H; i++) {
    const r = rgba[i * 4];
    const g = rgba[i * 4 + 1];
    const b = rgba[i * 4 + 2];
    lum[i] = 0.299 * r + 0.587 * g + 0.114 * b;
    sat[i] = Math.max(r, g, b) - Math.min(r, g, b);
  }

  // Flood-fill from outer border (excluding bottom clothing edge) to detect studio background.
  const isBg = new Uint8Array(W * H);
  const queue = [];
  const tryEnqueue = (x, y) => {
    if (x < 0 || x >= W || y < 0 || y >= H) return;
    const idx = y * W + x;
    if (isBg[idx]) return;
    // Studio backdrop is bright and low-saturation.
    if (lum[idx] >= 182 && sat[idx] <= 34) {
      isBg[idx] = 1;
      queue.push(idx);
    }
  };

  for (let x = 0; x < W; x++) {
    tryEnqueue(x, 0);
  }
  for (let y = 0; y < 30; y++) {
    tryEnqueue(0, y);
    tryEnqueue(W - 1, y);
  }

  let head = 0;
  while (head < queue.length) {
    const idx = queue[head++];
    const x = idx % W;
    const y = Math.floor(idx / W);
    tryEnqueue(x + 1, y);
    tryEnqueue(x - 1, y);
    tryEnqueue(x, y + 1);
    if (y < 32) tryEnqueue(x, y - 1);
  }

  // Build 7-shade palettes anchored directly to config.theme[theme].squares.
  const lightBase = themes.light.squares; // [0..4]
  const darkBase = themes.dark.squares;   // [0..4]

  const lightPalette = [
    { fill: lightBase[0], opacity: 0.32 }, // 0: empty/faint studio background
    { fill: lightBase[0], opacity: 1 },    // 1: lightest skin highlight
    { fill: lightBase[1], opacity: 1 },    // 2: soft skin tone
    { fill: '#F3A69E', opacity: 1 },       // 3: mid skin tone (interpolated between #F7C6BF and #F08A80)
    { fill: lightBase[2], opacity: 1 },    // 4: facial contour / shadow
    { fill: lightBase[3], opacity: 1 },    // 5: eyebrows / eyes / lips
    { fill: lightBase[4], opacity: 1 }     // 6: hair / deep suit / pupils
  ];

  const darkPalette = [
    { fill: darkBase[0], opacity: 0.36 },  // 0: empty/faint background
    { fill: '#3B0B0E', opacity: 1 },       // 1: dark hair / suit base (interpolated between #24100F and #5A0D12)
    { fill: darkBase[1], opacity: 1 },     // 2: deep shadow / suit lapels / hair edge
    { fill: darkBase[2], opacity: 1 },     // 3: eyebrows / lips / facial shadow
    { fill: '#BD1319', opacity: 1 },       // 4: mid skin tone (interpolated between #9A1218 and #E1141A)
    { fill: darkBase[3], opacity: 1 },     // 5: lit skin
    { fill: darkBase[4], opacity: 1 }      // 6: skin highlights (forehead, nose, cheekbones)
  ];

  const lightGrid = [];
  const darkGrid = [];

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const idx = y * W + x;
      const v = lum[idx];
      const bg = isBg[idx] === 1;

      // Light theme: darker pixels -> higher accent intensity (level 6); bright bg -> level 0.
      let lightLevel = 0;
      if (!bg) {
        if (v < 46) lightLevel = 6;
        else if (v < 95) lightLevel = 5;
        else if (v < 138) lightLevel = 4;
        else if (v < 170) lightLevel = 3;
        else if (v < 196) lightLevel = 2;
        else lightLevel = 1;
      }

      // Dark theme: brighter facial pixels -> brighter glowing red/coral; hair/suit stay subtle maroon so face stands out; bg -> level 0.
      let darkLevel = 0;
      if (!bg) {
        if (v < 38) darkLevel = 1;
        else if (v < 72) darkLevel = 2;
        else if (v < 108) darkLevel = 3;
        else if (v < 146) darkLevel = 4;
        else if (v < 180) darkLevel = 5;
        else darkLevel = 6;
      }

      lightGrid.push({ x, y, level: lightLevel, ...lightPalette[lightLevel] });
      darkGrid.push({ x, y, level: darkLevel, ...darkPalette[darkLevel] });
    }
  }

  return {
    width: W,
    height: H,
    light: lightGrid,
    dark: darkGrid,
    palettes: {
      light: lightPalette,
      dark: darkPalette
    }
  };
}
