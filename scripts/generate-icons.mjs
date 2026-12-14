import fs from 'node:fs';
import path from 'node:path';
import { Resvg } from '@resvg/resvg-js';

const ROOT_DIR = process.cwd();
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const APP_ICON_SVG_PATH = path.join(PUBLIC_DIR, 'app-icon.svg');

const masterSvg = fs.readFileSync(APP_ICON_SVG_PATH, 'utf8');

const defsMatch = masterSvg.match(/<defs>[\s\S]*?<\/defs>/);
if (!defsMatch) {
  throw new Error('Could not find <defs> in public/app-icon.svg');
}
const defsBlock = defsMatch[0];

const ringMarker = '<!-- Deeply Embossed Outer Metallic Ring -->';
const ringIdx = masterSvg.indexOf(ringMarker);
if (ringIdx === -1) {
  throw new Error('Could not locate emblem artwork marker in public/app-icon.svg');
}
const emblemBody = masterSvg
  .slice(ringIdx)
  .replace(/<\/svg>\s*$/, '')
  .trim();

function buildFullBleedSvg(scaleFactor, circularClip = false) {
  const clipOpen = circularClip
    ? '<defs><clipPath id="roundBadgeClip"><circle cx="256" cy="256" r="246" /></clipPath></defs><g clip-path="url(#roundBadgeClip)">'
    : '<g>';
  return `<svg width="512" height="512" viewBox="0 0 512 512" fill="none" xmlns="http://www.w3.org/2000/svg">
  ${defsBlock}
  ${clipOpen}
    <rect x="0" y="0" width="512" height="512" fill="url(#iconBg)" />
    <ellipse cx="256" cy="118" rx="220" ry="96" fill="#FFFFFF" fill-opacity="0.08" />
    <g transform="translate(256 256) scale(${scaleFactor}) translate(-256 -256)">
      ${emblemBody}
    </g>
    ${circularClip ? '<circle cx="256" cy="256" r="241" stroke="url(#iconBezel)" stroke-width="12" />' : ''}
  </g>
</svg>`;
}

function buildAdaptiveForegroundSvg(scaleFactor = 0.62) {
  return `<svg width="512" height="512" viewBox="0 0 512 512" fill="none" xmlns="http://www.w3.org/2000/svg">
  ${defsBlock}
  <g transform="translate(256 256) scale(${scaleFactor}) translate(-256 -256)">
    ${emblemBody}
  </g>
</svg>`;
}

function buildSplashSvg(width, height) {
  const minDim = Math.min(width, height);
  const emblemScale = (minDim * 0.42) / 512;
  const cx = width / 2;
  const cy = height / 2;

  return `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" fill="none" xmlns="http://www.w3.org/2000/svg">
  ${defsBlock}
  <defs>
    <radialGradient id="splashAmbient" cx="50%" cy="44%" r="68%">
      <stop offset="0%" stop-color="#4C1D95" />
      <stop offset="48%" stop-color="#1E0B42" />
      <stop offset="100%" stop-color="#090416" />
    </radialGradient>
  </defs>
  <rect width="${width}" height="${height}" fill="url(#splashAmbient)" />
  <circle cx="${cx}" cy="${cy}" r="${minDim * 0.34}" fill="#7C3AED" fill-opacity="0.16" />
  <g transform="translate(${cx} ${cy}) scale(${emblemScale}) translate(-256 -256)">
    ${emblemBody}
  </g>
</svg>`;
}

function renderPng(svgContent, width, outputPath) {
  const resvg = new Resvg(svgContent, {
    fitTo: {
      mode: 'width',
      value: width,
    },
  });
  const pngBuffer = resvg.render().asPng();
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, pngBuffer);
  console.log(`Generated ${path.relative(ROOT_DIR, outputPath)}`);
}

// 1. Web / PWA / iOS PNG icons in public/
renderPng(masterSvg, 512, path.join(PUBLIC_DIR, 'pwa-512x512.png'));
renderPng(masterSvg, 192, path.join(PUBLIC_DIR, 'pwa-192x192.png'));
renderPng(masterSvg, 64, path.join(PUBLIC_DIR, 'favicon-64x64.png'));
renderPng(buildFullBleedSvg(0.74, false), 512, path.join(PUBLIC_DIR, 'pwa-maskable-512x512.png'));
renderPng(buildFullBleedSvg(0.84, false), 180, path.join(PUBLIC_DIR, 'apple-touch-icon.png'));

// 2. Android mipmap launcher icons & branded splash screens
const androidResDir = path.join(ROOT_DIR, 'android', 'app', 'src', 'main', 'res');
if (fs.existsSync(androidResDir)) {
  // Remove default Capacitor green-grid & Android robot vector drawables
  const defaultVectorFiles = [
    path.join(androidResDir, 'drawable', 'ic_launcher_background.xml'),
    path.join(androidResDir, 'drawable-v24', 'ic_launcher_foreground.xml'),
  ];
  for (const obsoleteFile of defaultVectorFiles) {
    if (fs.existsSync(obsoleteFile)) {
      fs.unlinkSync(obsoleteFile);
      console.log(`Removed default template asset ${path.relative(ROOT_DIR, obsoleteFile)}`);
    }
  }

  const roundSvg = buildFullBleedSvg(0.82, true);
  const foregroundSvg = buildAdaptiveForegroundSvg(0.62);

  const densities = [
    { dir: 'mipmap-mdpi', legacySize: 48, adaptiveSize: 108 },
    { dir: 'mipmap-hdpi', legacySize: 72, adaptiveSize: 162 },
    { dir: 'mipmap-xhdpi', legacySize: 96, adaptiveSize: 216 },
    { dir: 'mipmap-xxhdpi', legacySize: 144, adaptiveSize: 324 },
    { dir: 'mipmap-xxxhdpi', legacySize: 192, adaptiveSize: 432 },
  ];

  for (const { dir, legacySize, adaptiveSize } of densities) {
    const outDir = path.join(androidResDir, dir);
    renderPng(masterSvg, legacySize, path.join(outDir, 'ic_launcher.png'));
    renderPng(roundSvg, legacySize, path.join(outDir, 'ic_launcher_round.png'));
    renderPng(foregroundSvg, adaptiveSize, path.join(outDir, 'ic_launcher_foreground.png'));
  }

  // Adaptive icon color background & XML descriptors
  const valuesDir = path.join(androidResDir, 'values');
  fs.mkdirSync(valuesDir, { recursive: true });
  fs.writeFileSync(
    path.join(valuesDir, 'ic_launcher_background.xml'),
    `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">#1B0B3B</color>
</resources>
`,
    'utf8'
  );

  const anydpiDir = path.join(androidResDir, 'mipmap-anydpi-v26');
  fs.mkdirSync(anydpiDir, { recursive: true });
  const adaptiveXml = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background"/>
    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>
</adaptive-icon>
`;
  fs.writeFileSync(path.join(anydpiDir, 'ic_launcher.xml'), adaptiveXml, 'utf8');
  fs.writeFileSync(path.join(anydpiDir, 'ic_launcher_round.xml'), adaptiveXml, 'utf8');

  // Replace default Capacitor splash screens with Party Box 1-4 royal star splash
  const splashTargets = [
    { dir: 'drawable', width: 480, height: 800 },
    { dir: 'drawable-port-mdpi', width: 320, height: 480 },
    { dir: 'drawable-port-hdpi', width: 480, height: 800 },
    { dir: 'drawable-port-xhdpi', width: 720, height: 1280 },
    { dir: 'drawable-port-xxhdpi', width: 960, height: 1600 },
    { dir: 'drawable-port-xxxhdpi', width: 1280, height: 1920 },
    { dir: 'drawable-land-mdpi', width: 480, height: 320 },
    { dir: 'drawable-land-hdpi', width: 800, height: 480 },
    { dir: 'drawable-land-xhdpi', width: 1280, height: 720 },
    { dir: 'drawable-land-xxhdpi', width: 1600, height: 960 },
    { dir: 'drawable-land-xxxhdpi', width: 1920, height: 1280 },
  ];

  for (const target of splashTargets) {
    renderPng(
      buildSplashSvg(target.width, target.height),
      target.width,
      path.join(androidResDir, target.dir, 'splash.png')
    );
  }
}
