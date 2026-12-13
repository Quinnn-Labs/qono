// Drawing ink with Skia. Strokes are stored as points with pressure (see
// notes.ts); perfect-freehand turns each into an outline whose width follows
// the pressure, which Skia fills. The same code draws the page on screen and
// renders it to a PNG for the AI to read.

import { ImageFormat, Skia, SkPath } from '@shopify/react-native-skia';
import { getStroke } from 'perfect-freehand';

import type { Page, Point, Stroke } from './notes';

/** Pen colours offered in the toolbar. */
export const inkColors = ['#111111', '#1E5BD8', '#D93A30', '#1F8A4C', '#7A3FD1', '#F2A100'];

/** Pen widths offered, in page units. */
export const inkWidths = [2.5, 4.5, 8];

const highlighterAlpha = 0.32;

/** The outline of a stroke as a Skia path, in page units. */
export function strokePath(s: Stroke): SkPath {
  const outline = getStroke(s.points, {
    size: s.tool === 'highlighter' ? s.width * 4 : s.width * 2,
    thinning: s.tool === 'highlighter' ? 0 : 0.6,
    smoothing: 0.55,
    streamline: 0.4,
    // With real pressure (a pencil), use it; a finger reports none, so
    // perfect-freehand simulates it from speed.
    simulatePressure: !s.points.some((p) => p[2] > 0 && p[2] !== 0.5),
    last: true,
  });
  const path = Skia.PathBuilder.Make();
  if (outline.length === 0) return path.build();
  path.moveTo(outline[0][0], outline[0][1]);
  for (let i = 1; i < outline.length - 1; i++) {
    // Midpoints make a smooth quadratic outline.
    const [x0, y0] = outline[i];
    const [x1, y1] = outline[i + 1];
    path.quadTo(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2);
  }
  path.close();
  return path.build();
}

export function strokeOpacity(s: Stroke): number {
  return s.tool === 'highlighter' ? highlighterAlpha : 1;
}

/** Whether a point is close enough to a stroke for the eraser to take it. */
export function hits(s: Stroke, [x, y]: Point, radius: number): boolean {
  const r = radius + s.width;
  return s.points.some(([px, py]) => (px - x) ** 2 + (py - y) ** 2 <= r * r);
}

/**
 * Renders a page's ink to a PNG, without its ruled lines, for the AI to
 * read. Returns base64, or null where Skia cannot draw offscreen.
 */
export function pageToPNG(page: Page, scale = 0.9): string | null {
  const w = Math.round(page.width * scale);
  const h = Math.round(page.height * scale);
  const surface = Skia.Surface.MakeOffscreen(w, h);
  if (!surface) return null;
  const canvas = surface.getCanvas();
  canvas.drawColor(Skia.Color('#FFFFFF'));
  canvas.scale(scale, scale);
  for (const s of page.strokes) {
    const paint = Skia.Paint();
    paint.setAntiAlias(true);
    paint.setColor(Skia.Color(s.color));
    paint.setAlphaf(strokeOpacity(s));
    canvas.drawPath(strokePath(s), paint);
  }
  surface.flush();
  return surface.makeImageSnapshot().encodeToBase64(ImageFormat.PNG, 100);
}

/** Pages with any ink, which are the ones worth reading. */
export function inkedPages(pages: Page[]): Page[] {
  return pages.filter((p) => p.strokes.length > 0);
}
