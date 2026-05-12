import { readFile, writeFile } from 'fs/promises';
import { existsSync } from 'fs';
import { Browser, Page } from 'puppeteer-core';
import puppeteer from 'puppeteer-core';

const WIDTH = 512;
const HEIGHT = 512;

function findSystemBrowserExecutable(): string {
  // Env override.
  const envPath = process.env.PUPPETEER_EXECUTABLE_PATH;
  if (envPath && existsSync(envPath)) return envPath;

  if (process.platform === 'win32') {
    const candidates = [
      `${process.env['ProgramFiles']}\\Google\\Chrome\\Application\\chrome.exe`,
      `${process.env['ProgramFiles(x86)']}\\Google\\Chrome\\Application\\chrome.exe`,
      `${process.env['LOCALAPPDATA']}\\Google\\Chrome\\Application\\chrome.exe`,
      `${process.env['ProgramFiles']}\\Microsoft\\Edge\\Application\\msedge.exe`,
      `${process.env['ProgramFiles(x86)']}\\Microsoft\\Edge\\Application\\msedge.exe`,
    ];
    for (const p of candidates) if (p && existsSync(p)) return p;
  } else if (process.platform === 'darwin') {
    const candidates = [
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
    ];
    for (const p of candidates) if (existsSync(p)) return p;
  } else {
    const candidates = [
      '/usr/bin/google-chrome',
      '/usr/bin/google-chrome-stable',
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser',
      '/usr/bin/microsoft-edge',
    ];
    for (const p of candidates) if (existsSync(p)) return p;
  }
  throw new Error(
    'No Chromium-based browser found. Install Chrome or Edge, or set PUPPETEER_EXECUTABLE_PATH.',
  );
}

let browserPromise: Promise<Browser> | null = null;

async function getBrowser(): Promise<Browser> {
  if (!browserPromise) {
    const executablePath = findSystemBrowserExecutable();
    browserPromise = puppeteer.launch({
      executablePath,
      headless: true,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--use-gl=swiftshader',
        '--enable-webgl',
        '--ignore-gpu-blocklist',
      ],
    });
  }
  return browserPromise;
}

export async function shutdownPuppeteerRenderer(): Promise<void> {
  if (!browserPromise) return;
  const b = await browserPromise;
  browserPromise = null;
  await b.close().catch(() => {});
}

const HTML = `<!doctype html>
<html><head><meta charset="utf-8"><style>
  html,body{margin:0;padding:0;background:transparent;}
  canvas{display:block;}
</style></head><body>
<canvas id="c" width="${WIDTH}" height="${HEIGHT}"></canvas>
<script type="importmap">
{
  "imports": {
    "three": "https://unpkg.com/three@0.164.1/build/three.module.js",
    "three/addons/": "https://unpkg.com/three@0.164.1/examples/jsm/"
  }
}
</script>
<script type="module">
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

window.__renderGlb = async function(base64) {
  const canvas = document.getElementById('c');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(${WIDTH}, ${HEIGHT}, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

  // Key + fill lights.
  const key = new THREE.DirectionalLight(0xffffff, 1.4);
  key.position.set(3, 4, 2);
  scene.add(key);
  scene.add(new THREE.AmbientLight(0xffffff, 0.25));

  const bin = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
  const buffer = bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength);

  const loader = new GLTFLoader();
  const gltf = await new Promise((res, rej) => loader.parse(buffer, '', res, rej));
  const root = gltf.scene || gltf.scenes[0];
  scene.add(root);

  // Frame model.
  const bbox = new THREE.Box3().setFromObject(root);
  const center = bbox.getCenter(new THREE.Vector3());
  const size = bbox.getSize(new THREE.Vector3());
  const radius = Math.max(size.x, size.y, size.z) * 0.5 || 1;

  const camera = new THREE.PerspectiveCamera(35, ${WIDTH} / ${HEIGHT}, 0.01, radius * 100);
  const dir = new THREE.Vector3(1, 0.8, 1.2).normalize();
  const dist = radius / Math.sin((35 * Math.PI / 180) / 2) * 1.15;
  camera.position.copy(center).addScaledVector(dir, dist);
  camera.lookAt(center);

  renderer.render(scene, camera);
  const dataUrl = canvas.toDataURL('image/png');
  renderer.dispose();
  pmrem.dispose();
  return dataUrl;
};
</script>
</body></html>`;

let pagePromise: Promise<Page> | null = null;

async function getPage(): Promise<Page> {
  if (!pagePromise) {
    pagePromise = (async () => {
      const browser = await getBrowser();
      const page = await browser.newPage();
      page.setDefaultTimeout(30_000);
      await page.setViewport({ width: WIDTH, height: HEIGHT, deviceScaleFactor: 1 });
      await page.setContent(HTML, { waitUntil: 'networkidle0' });
      // Wait for __renderGlb to load.
      await page.waitForFunction('typeof window.__renderGlb === "function"', { timeout: 30_000 });
      return page;
    })();
  }
  return pagePromise;
}

export async function renderThumbnailWithPuppeteer(
  glbPath: string,
  outPath: string,
): Promise<void> {
  const glb = await readFile(glbPath);
  const base64 = glb.toString('base64');
  const page = await getPage();
  const dataUrl = (await page.evaluate(
    (b64: string) => (window as unknown as {
      __renderGlb: (b: string) => Promise<string>;
    }).__renderGlb(b64),
    base64,
  )) as string;
  const pngBase64 = dataUrl.replace(/^data:image\/png;base64,/, '');
  await writeFile(outPath, Buffer.from(pngBase64, 'base64'));
}
