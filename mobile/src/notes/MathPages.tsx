import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { File } from 'expo-file-system';
import type { ComponentType, ReactNode, RefAttributes } from 'react';
import type { WebView as WebViewClass, WebViewProps } from 'react-native-webview';

import { message } from '../lib/errors';
import { Muted } from '../ui/Text';
import { font, useTheme } from '../ui/theme';
import { KATEX, PDFJS, PDFJS_WORKER } from './readerVendor';

// Required lazily, as in MathBlock: a build without the native module shows
// a message instead of crashing.
// Typed by hand: the package's class type defaults its props to never.
type Viewer = WebViewClass<object>;
let WebView: ComponentType<WebViewProps & RefAttributes<Viewer>> | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  WebView = require('react-native-webview').WebView;
} catch {
  WebView = null;
}

// pdf.js draws the pages and says where each piece of text sits; KaTeX
// typesets. Both are bundled with the app (readerVendor.ts), so pages open
// offline; pdf.js starts its worker from a blob made in the page.

/** A script's source, safe inside a <script> element. */
const inline = (src: string) => src.replace(/<\/(script)/gi, '<\\/$1');

/** How much of the PDF goes into the web view per message. */
const CHUNK = 512 * 1024;

/**
 * A PDF's pages, with formulas the file printed as LaTeX source typeset in
 * place: each formula line is covered with the page's own background and the
 * typeset formula drawn over it, scaled to fit. Pages are drawn as they
 * scroll into view; pinch to zoom.
 */
export function MathPages({ url, page: start }: { url: string; /** Opens at this page. */ page?: number }) {
  const t = useTheme();
  const web = useRef<Viewer>(null);
  const [ready, setReady] = useState(false);
  const [data, setData] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  // Download the PDF here, where storage links need no CORS, and hand it over
  // as base64.
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        // Saved on the device (file://): read it straight from disk.
        if (url.startsWith('file://')) {
          const b64 = await new File(url).base64();
          if (live) setData(b64);
          return;
        }
        const blob = await (await fetch(url)).blob();
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const r = new FileReader();
          r.onload = () => resolve(String(r.result));
          r.onerror = () => reject(r.error ?? new Error('Couldn’t read the file.'));
          r.readAsDataURL(blob);
        });
        if (live) setData(dataUrl.slice(dataUrl.indexOf(',') + 1));
      } catch (err) {
        if (live) setFailed(message(err));
      }
    })();
    return () => {
      live = false;
    };
  }, [url]);

  // Once both the page and the file are ready, send the file in pieces.
  useEffect(() => {
    if (!ready || !data || !web.current) return;
    web.current.injectJavaScript('window.__pdf = []; true;');
    for (let i = 0; i < data.length; i += CHUNK) {
      web.current.injectJavaScript(`window.__pdf.push(${JSON.stringify(data.slice(i, i + CHUNK))}); true;`);
    }
    web.current.injectJavaScript(`window.openPdf(${Number(start) || 1}); true;`);
  }, [ready, data, start]);

  const html = useMemo(() => page(t.bg, t.text), [t.bg, t.text]);

  const Web = WebView;
  if (!Web) return <Centered><Muted>Pages need a newer build of Qono. Use Text for now.</Muted></Centered>;
  if (failed) return <Centered><Muted style={{ color: t.danger }}>{failed}</Muted></Centered>;

  return (
    <View style={{ flex: 1 }}>
      <Web
        ref={web}
        source={{ html }}
        style={{ flex: 1, backgroundColor: t.bg }}
        originWhitelist={['*']}
        javaScriptEnabled
        onMessage={(e: { nativeEvent: { data: string } }) => {
          const msg = e.nativeEvent.data;
          if (msg === 'ready') setReady(true);
          else if (msg.startsWith('error:')) setFailed(msg.slice(6) || 'Couldn’t open this PDF.');
        }}
        // Links in the PDF are not followed inside the reader.
        onShouldStartLoadWithRequest={(r: { url: string }) => r.url === 'about:blank' || r.url.startsWith('blob:')}
      />
      {!data && (
        <View style={[StyleSheet.absoluteFill, styles.loading]} pointerEvents="none">
          <ActivityIndicator color={t.text} />
          <Text style={[styles.loadingText, { color: t.muted }]}>Opening the pages…</Text>
        </View>
      )}
    </View>
  );
}

function Centered({ children }: { children: ReactNode }) {
  return <View style={styles.centered}>{children}</View>;
}

/** The reader page: pdf.js, KaTeX, and the code that puts formulas in place. */
function page(bg: string, ink: string): string {
  return `<!doctype html><html><head>
<meta name="viewport" content="width=device-width,initial-scale=1,minimum-scale=1,maximum-scale=5">
<style>
html,body{margin:0;background:${bg};-webkit-text-size-adjust:100%}
#pages{display:flex;flex-direction:column;align-items:center;gap:10px;padding:10px 0 120px}
.page{position:relative;background:#fff;box-shadow:0 1px 6px rgba(0,0,0,.12)}
.page canvas{position:absolute;left:0;top:0;width:100%;height:100%}
.math{position:absolute;display:flex;align-items:center;overflow:visible;color:#111;transform-origin:left center}
.math math{font-size:inherit}
#badge{position:fixed;top:10px;left:50%;transform:translateX(-50%);background:${ink}cc;color:${bg};font:700 13px -apple-system,system-ui,sans-serif;padding:4px 10px;border-radius:12px;display:none;z-index:5}
</style>
<script>${inline(PDFJS)}</script>
<script>${inline(KATEX)}</script>
<script id="worker" type="text/plain">${inline(PDFJS_WORKER)}</script>
</head><body><div id="badge"></div><div id="pages"></div>
<script>
${script}
</script></body></html>`;
}

// Runs in the web view. Plain JS: no build step reaches it.
const script = `
const post = (m) => window.ReactNativeWebView.postMessage(m);
pdfjsLib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([document.getElementById('worker').textContent], { type: 'text/javascript' }));

// ---- Finding formulas, as the app's math.ts does ----
const CMD = /\\\\(begin|end|frac|tfrac|dfrac|sqrt|left|right|sum|prod|int|oint|lim|cdot|times|pm|mp|leq|geq|neq|approx|infty|partial|nabla|alpha|beta|gamma|delta|epsilon|varepsilon|zeta|eta|theta|kappa|lambda|mu|nu|xi|pi|rho|sigma|tau|phi|varphi|chi|psi|omega|Gamma|Delta|Theta|Lambda|Sigma|Phi|Psi|Omega|vec|hat|bar|dot|mathbf|mathrm|mathbb|text|quad|cos|sin|tan|log|ln|exp)\\b/g;
function looksLikeTeX(s) {
  s = s.trim();
  if (s.length < 3 || s.length > 600) return false;
  const commands = (s.match(CMD) || []).length + (s.match(/[_^]\\{|\\\\[,;:!]/g) || []).length;
  if (!commands) return false;
  const bare = s.replace(/(?:[_^]|\\\\(?:text|mathrm|operatorname))\\{[^{}]*\\}/g, ' ').replace(/\\\\[a-zA-Z]+/g, ' ');
  const words = (bare.match(/[A-Za-z]{4,}/g) || []).length;
  if (/\\\\begin\\{|\\\\frac|\\\\tfrac|\\\\left/.test(s)) return words <= 4;
  if (commands === 1) return words === 0 && s.length <= 80 && s.includes('=');
  return words <= 2 && /=|\\\\[a-zA-Z]/.test(s);
}
function openness(s) {
  const c = (re) => (s.match(re) || []).length;
  return c(/(?<!\\\\)\\{/g) - c(/(?<!\\\\)\\}/g) + c(/\\\\begin\\{/g) - c(/\\\\end\\{/g) + c(/\\\\left\\b/g) - c(/\\\\right\\b/g);
}
function strip(s) {
  s = s.trim();
  let m;
  if ((m = s.match(/^\\$\\$([\\s\\S]+)\\$\\$$/))) return m[1];
  if ((m = s.match(/^\\\\\\[([\\s\\S]+)\\\\\\]$/))) return m[1];
  return s;
}

// ---- Text lines with their boxes, in page pixels ----
function lines(items, viewport) {
  const parts = [];
  for (const it of items) {
    if (!it.str || !it.str.trim()) continue;
    const tx = pdfjsLib.Util.transform(viewport.transform, it.transform);
    const h = Math.hypot(tx[2], tx[3]);
    const w = it.width * viewport.scale;
    parts.push({ s: it.str, x: tx[4], y: tx[5] - h, w, h });
  }
  parts.sort((a, b) => a.y - b.y || a.x - b.x);
  const out = [];
  for (const p of parts) {
    const line = out.find((l) => Math.abs(l.y - p.y) < Math.max(l.h, p.h) * 0.5);
    if (line) line.parts.push(p), (line.h = Math.max(line.h, p.h));
    else out.push({ y: p.y, h: p.h, parts: [p] });
  }
  for (const l of out) {
    l.parts.sort((a, b) => a.x - b.x);
    let s = '';
    let end = null;
    for (const p of l.parts) {
      if (end !== null && p.x - end > p.h * 0.15 && !s.endsWith(' ')) s += ' ';
      s += p.s;
      end = p.x + p.w;
    }
    l.s = s;
    l.x = Math.min(...l.parts.map((p) => p.x));
    l.r = Math.max(...l.parts.map((p) => p.x + p.w));
  }
  return out.sort((a, b) => a.y - b.y);
}

// Formula groups: a TeX line, joined with the lines after it until it closes.
function formulas(ls) {
  const out = [];
  for (let i = 0; i < ls.length; i++) {
    const first = ls[i].s;
    if (!looksLikeTeX(first) && !(/\\\\(begin|left|frac|tfrac)\\b/.test(first) && openness(first) > 0)) continue;
    let tex = first, j = i;
    while (openness(tex) > 0 && j + 1 < ls.length && j - i < 12) tex += ' ' + ls[++j].s;
    if (!looksLikeTeX(tex)) continue;
    const g = ls.slice(i, j + 1);
    out.push({ tex: strip(tex), x: Math.min(...g.map((l) => l.x)), r: Math.max(...g.map((l) => l.r)), y: g[0].y, b: g[g.length - 1].y + g[g.length - 1].h, lh: g[0].h });
    i = j;
  }
  return out;
}

// ---- Drawing ----
let doc = null, width = 0;
const drawn = new Map();

// Pages far off screen give their pixels back, so a long book fits in memory.
function forget(el, n) {
  if (!drawn.has(n)) return;
  drawn.delete(n);
  el.replaceChildren();
}

async function draw(el, n) {
  if (drawn.has(n)) return;
  const mine = {};
  drawn.set(n, mine);
  const pg = await doc.getPage(n);
  const base = pg.getViewport({ scale: 1 });
  const scale = el.clientWidth / base.width;
  const viewport = pg.getViewport({ scale });
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const canvas = document.createElement('canvas');
  canvas.width = Math.floor(viewport.width * dpr);
  canvas.height = Math.floor(viewport.height * dpr);
  el.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  await pg.render({ canvasContext: ctx, viewport, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null }).promise;
  const text = await pg.getTextContent();
  if (drawn.get(n) !== mine) return; // scrolled far away meanwhile
  for (const f of formulas(lines(text.items, viewport))) {
    let mathml;
    try { mathml = katex.renderToString(f.tex, { displayMode: true, output: 'mathml', throwOnError: true, strict: 'ignore' }); }
    catch (e) { continue; }
    const pad = 3;
    const x = f.x - pad, y = f.y - pad, w = f.r - f.x + pad * 2, h = f.b - f.y + pad * 2;
    // The background just left of the formula: white page, or a code box's grey.
    const px = ctx.getImageData(Math.max(0, Math.floor((x - 2) * dpr)), Math.floor((y + h / 2) * dpr), 1, 1).data;
    ctx.fillStyle = 'rgb(' + px[0] + ',' + px[1] + ',' + px[2] + ')';
    ctx.fillRect(x * dpr, y * dpr, w * dpr, h * dpr);
    const box = document.createElement('div');
    box.className = 'math';
    box.style.cssText = 'left:' + x + 'px;top:' + y + 'px;height:' + h + 'px;font-size:' + Math.max(9, Math.round(f.lh * 1.1)) + 'px';
    box.innerHTML = mathml;
    el.appendChild(box);
    // Shrink to fit the space the code took, keeping it readable.
    const room = el.clientWidth - x - 8;
    const k = Math.min(1, room / box.scrollWidth, (h * 2.2) / box.scrollHeight);
    if (k < 1) box.style.transform = 'scale(' + Math.max(0.5, k) + ')';
  }
}

window.openPdf = async (start) => {
  try {
    const raw = atob(window.__pdf.join(''));
    window.__pdf = null;
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    doc = await pdfjsLib.getDocument({ data: bytes }).promise;
    const holder = document.getElementById('pages');
    width = Math.min(window.innerWidth - 12, 900);
    const first = await doc.getPage(1);
    const ratio = first.getViewport({ scale: 1 }).height / first.getViewport({ scale: 1 }).width;
    const badge = document.getElementById('badge');
    const seen = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) draw(e.target, Number(e.target.dataset.n));
    }, { rootMargin: '800px 0px' });
    const far = new IntersectionObserver((entries) => {
      for (const e of entries) if (!e.isIntersecting) forget(e.target, Number(e.target.dataset.n));
    }, { rootMargin: '3000px 0px' });
    const where = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) { badge.textContent = e.target.dataset.n + ' / ' + doc.numPages; badge.style.display = 'block'; }
    }, { threshold: 0.5 });
    for (let n = 1; n <= doc.numPages; n++) {
      const el = document.createElement('div');
      el.className = 'page';
      el.dataset.n = n;
      el.style.width = width + 'px';
      el.style.height = Math.round(width * ratio) + 'px';
      holder.appendChild(el);
      seen.observe(el);
      far.observe(el);
      where.observe(el);
    }
    if (start > 1 && start <= doc.numPages) holder.children[start - 1].scrollIntoView();
  } catch (e) {
    post('error:Couldn’t open this PDF.');
  }
};

if (window.pdfjsLib && window.katex) post('ready');
else post('error:Couldn’t start the page reader.');
`;

const styles = StyleSheet.create({
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  loading: { alignItems: 'center', justifyContent: 'center', gap: 10 },
  loadingText: { fontFamily: font.uiMedium, fontSize: 14 },
});
