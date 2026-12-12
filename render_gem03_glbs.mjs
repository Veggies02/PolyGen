import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire('/Users/ajaykowkuntla/Desktop/PolyGen/PolyGen/frontend/package.json');
const { chromium } = require('playwright');

const SCRATCH = '/Users/ajaykowkuntla/.gemini/antigravity/brain/c0afe7bc-d87e-4d94-a5f8-e672bbdf6967/scratch';
const THREE_DIR = '/Users/ajaykowkuntla/Desktop/PolyGen/PolyGen/frontend/node_modules/three';
const SHOT_DIR = path.join(SCRATCH, 'gem03_screenshots');
fs.mkdirSync(SHOT_DIR, { recursive: true });

const MIME = {
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.mjs': 'application/javascript',
  '.glb': 'model/gltf-binary',
};

const server = http.createServer((req, res) => {
  const urlPath = req.url.split('?')[0];
  const filePath = urlPath.startsWith('/three/')
    ? path.join(THREE_DIR, urlPath.slice('/three/'.length))
    : path.join(SCRATCH, urlPath === '/' ? 'render_glbs.html' : urlPath.slice(1));
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    res.writeHead(404);
    res.end('Not found');
    return;
  }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;

const targets = [
  'desk_lamp_high',
  'dining_chair_high',
  'dslr_camera_high',
  'bluetooth_speaker_high',
  'quadrotor_drone_high',
  'compact_car_high',
  'residential_house_high',
  'wall_clock_high',
];

const browser = await chromium.launch({
  executablePath: '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
  headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl'],
});
const page = await browser.newPage({ viewport: { width: 640, height: 480 } });

for (const name of targets) {
  await page.goto(`http://127.0.0.1:${port}/render_glbs.html?glb=${encodeURIComponent('/gem03_glbs/' + name + '.glb')}`);
  await page.waitForFunction(() => window.__RENDER_DONE || window.__RENDER_ERROR, { timeout: 10000 });
  const outPath = path.join(SHOT_DIR, `${name}.png`);
  await page.screenshot({ path: outPath });
  console.log('Rendered', outPath);
}

await browser.close();
server.close();
