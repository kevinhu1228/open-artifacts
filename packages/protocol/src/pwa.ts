/**
 * Progressive Web App (PWA) contract shared by the local daemon, the self-hosted Node and Cloudflare hosts, and the
 * Shell / home pages:
 *
 * - {@link webAppManifest}: the site-wide / Library Web App Manifest at `/manifest.webmanifest`;
 * - {@link serviceWorkerScript}: the versioned Service Worker at `/sw.js`, which caches only public content-hashed
 *   Shell/home bundles and built-in PWA icons, strictly bypasses `/api/*`, `/auth/*`, `/s/*`, `/mcp`, `/plugins/*`,
 *   event streams and cross-origin requests, and serves a localized offline screen only when a top-level page
 *   navigation fails on the network;
 * - {@link PWA_ICON_PATHS} and {@link PWA_THEME_COLORS}: the built-in icon addresses and light/dark theme colors
 *   matching the Shell's pre-boot palette.
 *
 * Platform neutral: no Node or DOM APIs.
 */

/** Where the Web App Manifest is served on the app origin and the local daemon. */
export const PWA_MANIFEST_PATH = '/manifest.webmanifest';

/** Where the Service Worker script is served on the app origin and the local daemon. */
export const PWA_SW_PATH = '/sw.js';

/** Built-in PNG icons emitted by the Shell build (`dist/daemon/shell/pwa/`). */
export const PWA_ICON_PATHS = {
  icon192: '/_open-artifacts/shell/pwa/icon-192.png',
  icon512: '/_open-artifacts/shell/pwa/icon-512.png',
  maskable512: '/_open-artifacts/shell/pwa/icon-maskable-512.png',
  appleTouch: '/_open-artifacts/shell/pwa/apple-touch-icon.png',
} as const;

/** Light and dark `<meta name="theme-color">` values matching the Shell pre-boot palette. */
export const PWA_THEME_COLORS = {
  light: '#f2f2f0',
  dark: '#1a1a19',
} as const;

/** CSP for `/sw.js`: the worker only fetches same-origin resources and loads nothing from elsewhere. */
export const PWA_SW_CSP = "default-src 'none'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'";

/** Cache Storage name prefix managed by the Service Worker. */
export const PWA_STATIC_CACHE_PREFIX = 'open-artifacts-static-';

export interface WebAppManifestIcon {
  src: string;
  sizes?: string;
  type?: string;
  purpose?: string;
}

export interface WebAppManifest {
  id: string;
  name: string;
  short_name: string;
  start_url: string;
  scope: string;
  display: 'standalone';
  background_color: string;
  theme_color: string;
  icons: WebAppManifestIcon[];
}

const SVG_URL = /\.svg(?:$|[?#])/i;

/** True when `url` points at an SVG asset by path extension. */
export function isSvgIconUrl(url: string): boolean {
  return SVG_URL.test(url.trim());
}

/** Builds the Web App Manifest for a site or the local Library/Shell. */
export function webAppManifest(options: { name?: string; shortName?: string; siteIcon?: string } = {}): WebAppManifest {
  const name = options.name?.trim() || 'Open Artifacts';
  const shortName = options.shortName?.trim() || (name.length > 30 ? `${name.slice(0, 29).trimEnd()}…` : name);
  const icons: WebAppManifestIcon[] = [];
  const siteIcon = options.siteIcon?.trim();
  if (siteIcon && isSvgIconUrl(siteIcon)) {
    icons.push({ src: siteIcon, sizes: 'any', type: 'image/svg+xml', purpose: 'any' });
  }
  icons.push(
    { src: PWA_ICON_PATHS.icon192, sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: PWA_ICON_PATHS.icon512, sizes: '512x512', type: 'image/png', purpose: 'any' },
    { src: PWA_ICON_PATHS.maskable512, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  );
  return {
    id: '/',
    name,
    short_name: shortName,
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: PWA_THEME_COLORS.light,
    theme_color: PWA_THEME_COLORS.light,
    icons,
  };
}

/**
 * Self-contained offline fallback page served by the Service Worker only when a top-level document navigation fails
 * due to a network error. Matches the Shell pre-boot palette and reloads automatically once connectivity returns.
 */
const OFFLINE_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" media="(prefers-color-scheme: light)" content="${PWA_THEME_COLORS.light}">
<meta name="theme-color" media="(prefers-color-scheme: dark)" content="${PWA_THEME_COLORS.dark}">
<title>Offline · Open Artifacts</title>
<style>
:root{--bg:${PWA_THEME_COLORS.light};--surface:#fff;--line:rgb(0 0 0/.1);--fg:#1c1c1a;--muted:#5c5c57}
@media (prefers-color-scheme:dark){:root{--bg:${PWA_THEME_COLORS.dark};--surface:#242423;--line:rgb(255 255 255/.1);--fg:#ededeb;--muted:#a8a8a3}}
*{box-sizing:border-box}
html,body{height:100%;margin:0;background:var(--bg);color:var(--fg);font:14px/1.5 "Inter",ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif}
main{min-height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:32px;text-align:center}
h1{margin:0;font-size:17px;font-weight:600}
p{margin:0;max-width:360px;color:var(--muted)}
button{margin-top:4px;font:inherit;font-weight:500;padding:7px 16px;border:1px solid var(--line);border-radius:8px;background:var(--surface);color:var(--fg);cursor:pointer}
</style>
</head>
<body>
<main id="oa-offline" role="alert">
<h1 id="t">You’re offline</h1>
<p id="d">Reconnect to load live artifacts and access checks.</p>
<button id="r" type="button">Try again</button>
</main>
<script>
(function(){
var l=(navigator.language||'en').toLowerCase();
var w=/^zh\\b/.test(l)?{t:'当前处于离线状态',d:'重新联网后即可加载最新作品内容并验证访问权限。',r:'重试',title:'离线 · Open Artifacts'}:/^pt\\b/.test(l)?{t:'Você está offline',d:'Reconecte-se para carregar os artefatos atualizados.',r:'Tentar de novo',title:'Offline · Open Artifacts'}:/^ko\\b/.test(l)?{t:'오프라인 상태입니다',d:'다시 연결하면 최신 아티팩트와 접근 권한을 불러옵니다.',r:'다시 시도',title:'오프라인 · Open Artifacts'}:null;
if(w){document.title=w.title;document.getElementById('t').textContent=w.t;document.getElementById('d').textContent=w.d;document.getElementById('r').textContent=w.r;}
document.getElementById('r').onclick=function(){location.reload();};
window.addEventListener('online',function(){location.reload();});
})();
</script>
</body>
</html>`;

/**
 * Generates `/sw.js` stamped with `version`. Changing `version` updates the script bytes so browsers install the new
 * Service Worker and evict older `open-artifacts-static-*` caches on activation.
 */
export function serviceWorkerScript(version: string): string {
  const safeVersion = (version || '0').replace(/[^A-Za-z0-9._+-]/g, '_');
  return `// Open Artifacts Service Worker (${safeVersion})
'use strict';

const CACHE_PREFIX = ${JSON.stringify(PWA_STATIC_CACHE_PREFIX)};
const STATIC_CACHE = CACHE_PREFIX + ${JSON.stringify(safeVersion)};
const STATIC_ASSET = /^\\/_open-artifacts\\/(?:shell|home)\\/(?:assets\\/.+|pwa\\/[^/]+\\.png)$/;
const BYPASS_PREFIXES = ['/api/', '/auth/', '/s/', '/.well-known/', '/plugins/', '/__open-artifacts/'];
const OFFLINE_HTML = ${JSON.stringify(OFFLINE_HTML)};

function isBypassed(pathname) {
  if (pathname === ${JSON.stringify(PWA_SW_PATH)} || pathname === ${JSON.stringify(PWA_MANIFEST_PATH)}) return true;
  if (pathname === '/mcp' || pathname.startsWith('/mcp/')) return true;
  for (let i = 0; i < BYPASS_PREFIXES.length; i++) {
    if (pathname.startsWith(BYPASS_PREFIXES[i])) return true;
  }
  return false;
}

function isAppNavigation(pathname) {
  return pathname === '/' || pathname === '/index.html' || pathname.startsWith('/a/') || pathname.startsWith('/f/') || pathname.startsWith('/t/');
}

function offlineResponse() {
  return new Response(OFFLINE_HTML, {
    status: 503,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
    },
  });
}

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(CACHE_PREFIX) && k !== STATIC_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  const type = event.data && typeof event.data === 'object' ? event.data.type : null;
  if (type === 'oa:skip-waiting') {
    self.skipWaiting();
  } else if (type === 'oa:clear-caches') {
    event.waitUntil(
      caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith(CACHE_PREFIX)).map((k) => caches.delete(k)))),
    );
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (isBypassed(url.pathname)) return;
  const accept = req.headers.get('accept') || '';
  if (accept.includes('text/event-stream') || req.headers.has('range')) return;

  if (STATIC_ASSET.test(url.pathname)) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res && res.ok && res.type === 'basic') {
          const cc = (res.headers.get('cache-control') || '').toLowerCase();
          if (!cc.includes('no-store')) {
            cache.put(req, res.clone()).catch(() => {});
          }
        }
        return res;
      }),
    );
    return;
  }

  if (req.mode === 'navigate' && req.destination === 'document' && isAppNavigation(url.pathname)) {
    event.respondWith(fetch(req).catch(() => offlineResponse()));
  }
});
`;
}
