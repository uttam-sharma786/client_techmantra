#!/usr/bin/env node
/**
 * Regenerate PWA / favicon assets from public/images/logo3.webp
 * Usage: node scripts/generate-branding-icons.mjs
 */
import { execSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'public/images/logo3.webp');
const outDir = path.join(root, 'public/images/icons');
const tmpPng = path.join(outDir, '.logo3-source.png');

if (!existsSync(src)) {
  console.error('Missing source:', src);
  process.exit(1);
}

mkdirSync(outDir, { recursive: true });
execSync(`sips -s format png "${src}" --out "${tmpPng}"`, { stdio: 'inherit' });

for (const size of [16, 32, 180, 192, 512]) {
  const dest = path.join(outDir, `icon-${size}x${size}.png`);
  execSync(`sips -z ${size} ${size} "${tmpPng}" --out "${dest}"`, { stdio: 'inherit' });
}

execSync(`cp "${path.join(outDir, 'icon-180x180.png')}" "${path.join(outDir, 'apple-touch-icon.png')}"`);
execSync(`cp "${path.join(outDir, 'icon-32x32.png')}" "${path.join(outDir, 'favicon-32x32.png')}"`);
execSync(`cp "${path.join(outDir, 'icon-16x16.png')}" "${path.join(outDir, 'favicon-16x16.png')}"`);

execSync(
  `python3 -c "from PIL import Image; from pathlib import Path; b=Path('${outDir}'); Image.open(b/'icon-16x16.png').save(b/'favicon.ico', format='ICO', sizes=[(16,16),(32,32)])"`,
  { stdio: 'inherit' },
);

const adminOut = path.resolve(root, '../admin/admin/public/images/icons');
const adminLogo = path.resolve(root, '../admin/admin/public/images/logo3.webp');
mkdirSync(adminOut, { recursive: true });
execSync(`cp "${src}" "${adminLogo}"`);
for (const file of ['favicon.ico', 'favicon-16x16.png', 'favicon-32x32.png', 'apple-touch-icon.png', 'icon-16x16.png', 'icon-32x32.png', 'icon-180x180.png', 'icon-192x192.png', 'icon-512x512.png']) {
  execSync(`cp "${path.join(outDir, file)}" "${path.join(adminOut, file)}"`);
}

console.log('Branding icons generated in', outDir, 'and synced to admin');
