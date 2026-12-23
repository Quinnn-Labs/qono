import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { router } from 'expo-router';
import { Canvas, Circle, Group, Path, Rect, Skia, SkPath } from '@shopify/react-native-skia';
import { GestureDetector, GestureStateManager, PointerType, usePanGesture } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';

import { device } from '../lib/device';
import { message } from '../lib/errors';
import { hits, inkColors, inkWidths, strokeOpacity, strokePath } from '../lib/ink';
import {
  addPage,
  listPages,
  Note,
  noteDate,
  Page,
  PAGE_HEIGHT,
  PAGE_WIDTH,
  Paper,
  Point,
  savePage,
  Stroke,
  Tool,
  updateNote,
} from '../lib/notes';
import { font, useTheme, dark } from '../ui/theme';
import { readHandwriting } from './actions';
import { NoteBar } from './NoteBar';
import { ToolKey, ToolRow, ToolSheet } from './ToolSheet';
import { getAllowance } from '../lib/allowance';

// A handwritten note: pages of ink, drawn with a pencil or a finger.
//
// The first time a pencil touches a page, Qono switches to pencil-only: the
// pencil draws and fingers scroll, as in other note apps. Without a pencil,
// one finger draws and two fingers scroll. Pages save themselves a moment
// after each stroke; when the note is closed, Qono reads the handwriting into
// text in the background, so it can be searched, asked about and studied.

const SAVE_DELAY = 1200;
const PENCIL_ONLY = 'qono.pencil-only';
const papers: Paper[] = ['lined', 'grid', 'dots', 'blank'];

type Pen = { tool: Tool | 'eraser'; color: string; width: number };
type Edit = { pageId: string; before: Stroke[] };
type History = { undo: Edit[]; redo: Edit[] };

/**
 * Edits a handwritten note. Embedded, it fills a floating window beside a
 * textbook: pages fit the window rather than the screen, and there is no top
 * bar, screen edges or study tools.
 */
export function InkEditor({ note, embedded = false }: { note: Note; embedded?: boolean }) {
  const t = useTheme();
  const { width: screenWidth } = useWindowDimensions();
  // Embedded, the window's width; measured on layout.
  const [boxWidth, setBoxWidth] = useState(0);
  const [pages, setPages] = useState<Page[] | null>(null);
  const [title, setTitle] = useState(note.title);
  const [pen, setPen] = useState<Pen>({ tool: 'pen', color: inkColors[0], width: inkWidths[0] });
  const [pencilOnly, setPencilOnly] = useState(false);
  const [status, setStatus] = useState('saved');
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<History>({ undo: [], redo: [] });
  const changed = useRef(new Set<string>()); // page IDs not yet saved
  const inked = useRef(false); // any ink changed since the note was opened
  // The pages as last rendered, for saving and for callbacks that outlive a render.
  const pagesRef = useRef<Page[]>([]);
  useLayoutEffect(() => {
    pagesRef.current = pages ?? [];
  });

  // Load the pages, adding the first if there are none.
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        let ps = await listPages(note.id);
        if (ps.length === 0) ps = [await addPage(note.id, 0, 'lined')];
        if (live) setPages(ps);
      } catch (err) {
        if (live) setError(message(err));
      }
    })();
    device.get(PENCIL_ONLY).then((v) => live && setPencilOnly(v === '1'));
    return () => {
      live = false;
    };
  }, [note.id]);

  const flush = useCallback(async () => {
    const ids = [...changed.current];
    if (ids.length === 0) return;
    changed.current.clear();
    setStatus('saving');
    try {
      await Promise.all(pagesRef.current.filter((p) => ids.includes(p.id)).map(savePage));
      setStatus(changed.current.size ? 'saving' : 'saved');
    } catch (err) {
      ids.forEach((id) => changed.current.add(id));
      setStatus(message(err));
    }
  }, []);

  useEffect(() => {
    if (changed.current.size === 0) return;
    const h = setTimeout(flush, SAVE_DELAY);
    return () => clearTimeout(h);
  }, [pages, flush]);

  // On close: save, then read the handwriting into text if the ink changed.
  useEffect(
    () => () => {
      void (async () => {
        await flush();
        if (inked.current) await readInBackground(note.id);
      })();
    },
    [flush, note.id],
  );

  const setStrokes = (pageId: string, strokes: Stroke[], record = true) => {
    const page = pagesRef.current.find((p) => p.id === pageId);
    if (!page) return;
    if (record) setHistory((h) => ({ undo: [...h.undo, { pageId, before: page.strokes }], redo: [] }));
    setPages((ps) => (ps ?? []).map((p) => (p.id === pageId ? { ...p, strokes } : p)));
    changed.current.add(pageId);
    inked.current = true;
  };

  // Undo or redo: the last edit's page goes back to how it was, and how it
  // is now becomes an edit on the other stack.
  const step = (from: keyof History) => {
    const to: keyof History = from === 'undo' ? 'redo' : 'undo';
    const edit = history[from].at(-1);
    const page = edit && pagesRef.current.find((p) => p.id === edit.pageId);
    if (!edit || !page) return;
    setHistory((h) => ({ [from]: h[from].slice(0, -1), [to]: [...h[to], { pageId: page.id, before: page.strokes }] }) as History);
    setStrokes(page.id, edit.before, false);
  };

  const newPage = async () => {
    const last = pagesRef.current[pagesRef.current.length - 1];
    try {
      const p = await addPage(note.id, (last?.position ?? -1) + 1, last?.paper ?? 'lined');
      setPages((ps) => [...(ps ?? []), p]);
    } catch (err) {
      setStatus(message(err));
    }
  };

  const cyclePaper = () => {
    const last = pagesRef.current[pagesRef.current.length - 1];
    if (!last) return;
    const next = papers[(papers.indexOf(last.paper) + 1) % papers.length];
    setPages((ps) => (ps ?? []).map((p) => ({ ...p, paper: next })));
    pagesRef.current.forEach((p) => changed.current.add(p.id));
  };

  const togglePencilOnly = (on: boolean) => {
    setPencilOnly(on);
    device.set(PENCIL_ONLY, on ? '1' : '0').catch(() => {});
  };

  // The page spans the screen (or the window) inside the same 24-point
  // edges as the header.
  const pageWidth = Math.max(120, (embedded ? boxWidth || screenWidth : screenWidth) - 48);
  const scale = pageWidth / PAGE_WIDTH;

  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: t.surface }}
      edges={embedded ? [] : ['top', 'left', 'right']}
      onLayout={embedded ? (e) => setBoxWidth(e.nativeEvent.layout.width) : undefined}
    >
      <View style={[styles.head, { backgroundColor: t.bg }]}>
        <View style={styles.column}>
          {!embedded && <NoteBar note={note} status={status} />}
          <TextInput
            value={title}
            onChangeText={setTitle}
            onBlur={() => updateNote(note.id, { title: title.trim() }).catch((err) => setStatus(message(err)))}
            placeholder="Title"
            placeholderTextColor={t.faint}
            style={[styles.title, { color: t.text }]}
            accessibilityLabel="Title"
          />
          <Text style={[styles.date, { color: t.muted }]}>
            {noteDate(note.createdAt)}
            {pencilOnly ? ' · Pencil draws, fingers scroll' : ' · One finger draws, two scroll'}
          </Text>
        </View>
      </View>

      {error && <Text style={[styles.error, { color: t.danger }]}>{error}</Text>}
      {!pages && !error && <ActivityIndicator style={{ marginTop: 40 }} color={t.text} />}

      <ScrollView contentContainerStyle={styles.pages} scrollEnabled>
        {pages?.map((p) => (
          <InkPage
            key={p.id}
            page={p}
            scale={scale}
            pen={pen}
            pencilOnly={pencilOnly}
            onPencil={() => !pencilOnly && togglePencilOnly(true)}
            onStrokes={(strokes) => setStrokes(p.id, strokes)}
          />
        ))}
        {pages && (
          <Pressable onPress={newPage} accessibilityRole="button" style={[styles.addPage, { borderColor: t.faint }]}>
            <Text style={{ fontFamily: font.uiMedium, color: t.muted }}>+ Add a page</Text>
          </Pressable>
        )}
      </ScrollView>

      <ToolSheet>
        <ToolRow>
          <ToolKey icon="edit-2" label="Pen" on={pen.tool === 'pen'} onPress={() => setPen({ ...pen, tool: 'pen' })} />
          <ToolKey
            text="H"
            label="Highlighter"
            on={pen.tool === 'highlighter'}
            onPress={() => setPen({ ...pen, tool: 'highlighter', color: pen.tool === 'highlighter' ? pen.color : '#F2A100' })}
          />
          <ToolKey text="⌫" label="Eraser" on={pen.tool === 'eraser'} onPress={() => setPen({ ...pen, tool: 'eraser' })} />
          <ToolKey icon="corner-up-left" label="Undo" disabled={!history.undo.length} onPress={() => step('undo')} />
          <ToolKey icon="corner-up-right" label="Redo" disabled={!history.redo.length} onPress={() => step('redo')} />
          <ToolKey icon="grid" label="Change paper" onPress={cyclePaper} />
          <ToolKey
            icon="pen-tool"
            label={pencilOnly ? 'Pencil only: on' : 'Pencil only: off'}
            on={pencilOnly}
            onPress={() => togglePencilOnly(!pencilOnly)}
          />
          {!embedded && (
            <ToolKey
              icon="zap"
              label="Study tools"
              onPress={async () => {
                await flush();
                router.push({ pathname: '/note/[id]/study', params: { id: note.id } });
              }}
            />
          )}
        </ToolRow>
        <View style={styles.swatches}>
          {inkColors.map((c) => (
            <Pressable
              key={c}
              onPress={() => setPen({ ...pen, color: c, tool: pen.tool === 'eraser' ? 'pen' : pen.tool })}
              accessibilityRole="button"
              accessibilityLabel={`Colour ${c}`}
              accessibilityState={{ selected: pen.color === c }}
              style={[styles.swatch, { backgroundColor: c, borderColor: pen.color === c ? t.onSheet : 'transparent' }]}
            />
          ))}
          <View style={{ width: 12 }} />
          {inkWidths.map((w) => (
            <Pressable
              key={w}
              onPress={() => setPen({ ...pen, width: w })}
              accessibilityRole="button"
              accessibilityLabel={`Width ${w}`}
              accessibilityState={{ selected: pen.width === w }}
              style={[styles.widthKey, { borderColor: pen.width === w ? t.onSheet : 'transparent' }]}
            >
              <View style={{ width: w * 2.2, height: w * 2.2, borderRadius: w * 1.1, backgroundColor: t.onSheet }} />
            </Pressable>
          ))}
        </View>
      </ToolSheet>
    </SafeAreaView>
  );
}

/** One page: its paper, its ink, and the stroke being drawn. */
const InkPage = memo(function InkPage({
  page,
  scale,
  pen,
  pencilOnly,
  onPencil,
  onStrokes,
}: {
  page: Page;
  scale: number;
  pen: Pen;
  pencilOnly: boolean;
  onPencil: () => void;
  onStrokes: (strokes: Stroke[]) => void;
}) {
  const t = useTheme();
  const [live, setLive] = useState<Point[] | null>(null);
  const livePoints = useRef<Point[]>([]);
  const erased = useRef<Stroke[] | null>(null);
  const strokesRef = useRef(page.strokes);
  // The gesture reads the current pen and callbacks through refs, so a
  // re-render while drawing never changes what a stroke in progress does.
  const live$ = useRef({ pen, pencilOnly, onPencil, onStrokes });
  useLayoutEffect(() => {
    strokesRef.current = page.strokes;
    live$.current = { pen, pencilOnly, onPencil, onStrokes };
  });

  const paths = useMemo(() => page.strokes.map((s) => ({ s, path: strokePath(s) })), [page.strokes]);
  const paper = useMemo(() => paperPath(page.paper), [page.paper]);

  const at = (x: number, y: number, pressure?: number): Point => [x / scale, y / scale, pressure ?? 0.5];

  const eraseAt = (p: Point) => {
    const current = erased.current ?? strokesRef.current;
    const kept = current.filter((s) => !hits(s, p, 14));
    if (kept.length !== current.length) erased.current = kept;
  };

  const pan = usePanGesture({
    runOnJS: true,
    manualActivation: true,
    maxPointers: 1,
    onTouchesDown: (e) => {
      const pencil = e.pointerType === PointerType.STYLUS;
      if (pencil) live$.current.onPencil();
      if (live$.current.pencilOnly && !pencil) GestureStateManager.fail(e.handlerTag);
      else GestureStateManager.activate(e.handlerTag);
    },
    onActivate: (e) => {
      const p = at(e.x, e.y, e.stylusData?.pressure);
      if (live$.current.pen.tool === 'eraser') {
        erased.current = null;
        eraseAt(p);
        return;
      }
      livePoints.current = [p];
      setLive([p]);
    },
    onUpdate: (e) => {
      const p = at(e.x, e.y, e.stylusData?.pressure);
      if (live$.current.pen.tool === 'eraser') return eraseAt(p);
      livePoints.current.push(p);
      setLive([...livePoints.current]);
    },
    onDeactivate: () => {
      const { pen: current, onStrokes: commit } = live$.current;
      if (current.tool === 'eraser') {
        if (erased.current) commit(erased.current);
        erased.current = null;
        return;
      }
      const points = livePoints.current;
      livePoints.current = [];
      setLive(null);
      if (points.length > 0) {
        commit([...strokesRef.current, { tool: current.tool, color: current.color, width: current.width, points: round(points) }]);
      }
    },
  });

  const liveStroke: Stroke | null =
    live && pen.tool !== 'eraser' ? { tool: pen.tool, color: pen.color, width: pen.width, points: live } : null;
  const w = page.width * scale;
  const h = page.height * scale;

  return (
    <GestureDetector gesture={pan}>
      <View
        style={[styles.page, { width: w, height: h, backgroundColor: t.paper }]}
        accessibilityLabel={`Page ${page.position + 1}, ${page.strokes.length} strokes`}
      >
        <Canvas style={{ width: w, height: h }}>
          <Group transform={[{ scale }]}>
            <Rect x={0} y={0} width={page.width} height={page.height} color={t.paper} />
            {page.paper === 'dots' ? (
              dots(page).map(([x, y], i) => <Circle key={i} cx={x} cy={y} r={2} color={t.rule} />)
            ) : paper ? (
              <Path path={paper} color={t.rule} style="stroke" strokeWidth={1.5} />
            ) : null}
            {paths.map(({ s, path }, i) => (
              <Path key={i} path={path} color={inkFor(s.color, t)} opacity={strokeOpacity(s)} />
            ))}
            {liveStroke && <Path path={strokePath(liveStroke)} color={inkFor(liveStroke.color, t)} opacity={strokeOpacity(liveStroke)} />}
          </Group>
        </Canvas>
      </View>
    </GestureDetector>
  );
});

/** Black ink shows as pale on dark paper; other colours stay. */
function inkFor(color: string, t: ReturnType<typeof useTheme>) {
  return color === inkColors[0] && t === dark ? '#EDE6DA' : color;
}

/** Rounds points to keep stored pages small. */
function round(points: Point[]): Point[] {
  return points.map(([x, y, p]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10, Math.round(p * 100) / 100]);
}

const LINE = 48;
const GRID = 40;

function paperPath(paper: Paper): SkPath | null {
  if (paper === 'blank' || paper === 'dots') return null;
  const path = Skia.PathBuilder.Make();
  if (paper === 'lined') {
    for (let y = 140; y < PAGE_HEIGHT - 40; y += LINE) {
      path.moveTo(60, y);
      path.lineTo(PAGE_WIDTH - 60, y);
    }
  } else {
    for (let x = GRID; x < PAGE_WIDTH; x += GRID) {
      path.moveTo(x, 0);
      path.lineTo(x, PAGE_HEIGHT);
    }
    for (let y = GRID; y < PAGE_HEIGHT; y += GRID) {
      path.moveTo(0, y);
      path.lineTo(PAGE_WIDTH, y);
    }
  }
  return path.build();
}

function dots(page: Page): [number, number][] {
  const out: [number, number][] = [];
  for (let x = GRID; x < page.width; x += GRID) for (let y = GRID; y < page.height; y += GRID) out.push([x, y]);
  return out;
}

/** Reads a note's handwriting into its text, quietly: a failure here only
 * means the note isn't searchable yet, and the study tools offer a retry. */
async function readInBackground(noteId: string) {
  try {
    const allowance = await getAllowance();
    if (allowance.vision) await readHandwriting(noteId);
  } catch {
    // Retried from the study tools.
  }
}

const styles = StyleSheet.create({
  head: { paddingBottom: 12 },
  column: { width: '100%', paddingHorizontal: 24 },
  title: { fontFamily: font.display, fontSize: 32, lineHeight: 38, padding: 0 },
  date: { fontFamily: font.ui, fontSize: 14, marginTop: 4 },
  error: { textAlign: 'center', margin: 20, fontFamily: font.uiMedium },
  pages: { alignItems: 'center', paddingVertical: 20, gap: 20 },
  page: { borderRadius: 6, overflow: 'hidden', shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } },
  addPage: { borderWidth: 1.5, borderStyle: 'dashed', borderRadius: 16, paddingHorizontal: 28, paddingVertical: 16, marginBottom: 20 },
  swatches: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 10 },
  swatch: { width: 28, height: 28, borderRadius: 14, borderWidth: 2.5 },
  widthKey: { width: 34, height: 34, borderRadius: 17, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
});
