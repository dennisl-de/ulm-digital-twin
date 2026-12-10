import sharp from 'sharp';

const icon = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <path fill="#0b1120" d="M0 0h512v512H0z"/>
  <path fill="#ecfdf5" d="M116 324v-64l42-46 37 40h29v-55l10-17v-39l22-62 22 62v39l10 17v55h29l37-40 42 46v64H116z"/>
  <path fill="#0b1120" d="M248 205h16v33h-16zM245 279a11 11 0 0 1 22 0v45h-22z"/>
  <path fill="none" stroke="#38d9bd" stroke-width="14" stroke-linecap="round" d="M116 370q35-25 70 0t70 0 70 0 70 0"/>
  <path fill="none" stroke="#83e9d8" stroke-width="9" stroke-linecap="round" d="M156 402q25-14 50 0t50 0 50 0 50 0"/>
</svg>`);

for (const [file, size] of [
  ['icon-192.png', 192],
  ['icon-512.png', 512],
  ['apple-touch-icon.png', 180],
]) {
  const output = new URL(`../public/icons/${file}`, import.meta.url);
  await sharp(icon).resize(size, size).png().toFile(decodeURIComponent(output.pathname));
}
