import { ComponentRef, useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';

import { message } from '../lib/errors';
import { Block, BlockType, newBlock, Note, noteDate, saveTyped } from '../lib/notes';
import { useTheme, font } from '../ui/theme';
import { NoteBar } from './NoteBar';
import { ToolKey, ToolRow, ToolSheet } from './ToolSheet';

// A typed note is a list of blocks: paragraphs, headings, checklists, lists,
// quotes and code. Return starts a new block of the same kind (an empty list
// item turns back into a paragraph); backspace in an empty block removes it.

const SAVE_DELAY = 700;

type Input = ComponentRef<typeof TextInput>;

const tools: { type: BlockType; icon?: 'list' | 'check-square' | 'code' | 'type'; text?: string; label: string }[] = [
  { type: 'p', text: 'Aa', label: 'Paragraph' },
  { type: 'h', text: 'H', label: 'Heading' },
  { type: 'check', icon: 'check-square', label: 'Checklist' },
  { type: 'bullet', icon: 'list', label: 'Bulleted list' },
  { type: 'number', text: '1.', label: 'Numbered list' },
  { type: 'quote', text: '“', label: 'Quote' },
  { type: 'code', icon: 'code', label: 'Code' },
];

const continues: BlockType[] = ['check', 'bullet', 'number'];

/**
 * Edits a typed note. Embedded, it fills a floating window beside a
 * textbook: no top bar or screen edges, and no study tools, which would
 * leave the book.
 */
export function TypedEditor({ note, embedded = false }: { note: Note; embedded?: boolean }) {
  const t = useTheme();
  const [title, setTitle] = useState(note.title);
  const [blocks, setBlocks] = useState<Block[]>(note.blocks.length ? note.blocks : [newBlock()]);
  const [focus, setFocus] = useState<string | null>(null);
  const [status, setStatus] = useState<'saved' | 'saving' | string>('saved');
  const inputs = useRef(new Map<string, Input | null>());
  const dirty = useRef(false);
  const latest = useRef({ title, blocks });
  latest.current = { title, blocks };

  const save = useCallback(async () => {
    if (!dirty.current) return;
    dirty.current = false;
    setStatus('saving');
    try {
      await saveTyped(note.id, latest.current.title.trim(), latest.current.blocks);
      setStatus(dirty.current ? 'saving' : 'saved');
    } catch (err) {
      dirty.current = true;
      setStatus(message(err));
    }
  }, [note.id]);

  // Save a moment after the last change, and when leaving.
  useEffect(() => {
    if (!dirty.current) return;
    const h = setTimeout(save, SAVE_DELAY);
    return () => clearTimeout(h);
  }, [title, blocks, save]);
  useEffect(() => () => void save(), [save]);

  const change = (next: Block[]) => {
    dirty.current = true;
    setBlocks(next);
  };

  const focusBlock = (id: string) => requestAnimationFrame(() => inputs.current.get(id)?.focus());

  const update = (id: string, patch: Partial<Block>) => change(blocks.map((b) => (b.id === id ? { ...b, ...patch } : b)));

  const split = (b: Block) => {
    const i = blocks.findIndex((x) => x.id === b.id);
    // Return on an empty list item ends the list.
    if (continues.includes(b.type) && b.text === '') return update(b.id, { type: 'p', done: undefined });
    const next = newBlock(continues.includes(b.type) ? b.type : 'p');
    change([...blocks.slice(0, i + 1), next, ...blocks.slice(i + 1)]);
    focusBlock(next.id);
  };

  const remove = (b: Block) => {
    const i = blocks.findIndex((x) => x.id === b.id);
    if (b.type !== 'p') return update(b.id, { type: 'p', done: undefined });
    if (i === 0) return;
    change(blocks.filter((x) => x.id !== b.id));
    focusBlock(blocks[i - 1].id);
  };

  const setType = (type: BlockType) => {
    const id = focus ?? blocks[blocks.length - 1].id;
    const b = blocks.find((x) => x.id === id)!;
    update(id, { type: b.type === type ? 'p' : type, done: type === 'check' ? (b.done ?? false) : undefined });
    focusBlock(id);
  };

  const focused = blocks.find((b) => b.id === focus);
  let number = 0;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }} edges={embedded ? [] : ['top', 'left', 'right']}>
      {embedded ? (
        <Text style={[styles.embeddedStatus, { color: t.faint }]}>{status === 'saved' ? 'Saved' : status === 'saving' ? 'Saving…' : status}</Text>
      ) : (
        <View style={styles.column}>
          <NoteBar note={note} status={status} />
        </View>
      )}
      <ScrollView contentContainerStyle={[styles.column, styles.page]} keyboardShouldPersistTaps="handled">
        <TextInput
          value={title}
          onChangeText={(v) => {
            dirty.current = true;
            setTitle(v);
          }}
          placeholder="Title"
          placeholderTextColor={t.faint}
          multiline
          submitBehavior="blurAndSubmit"
          onSubmitEditing={() => focusBlock(blocks[0].id)}
          style={[styles.title, { color: t.text }]}
          accessibilityLabel="Title"
        />
        <Text style={[styles.date, { color: t.muted }]}>{noteDate(note.createdAt)}</Text>

        <View style={styles.blocks}>
          {blocks.map((b) => {
            number = b.type === 'number' ? number + 1 : 0;
            return (
              <BlockRow
                key={b.id}
                block={b}
                number={number}
                inputRef={(r) => inputs.current.set(b.id, r)}
                onChange={(text) => update(b.id, { text })}
                onToggle={() => update(b.id, { done: !b.done })}
                onSplit={() => split(b)}
                onRemove={() => remove(b)}
                onFocus={() => setFocus(b.id)}
              />
            );
          })}
        </View>
        <Pressable
          onPress={() => focusBlock(blocks[blocks.length - 1].id)}
          style={{ minHeight: 200 }}
          accessibilityLabel="Continue writing"
        />
      </ScrollView>

      <ToolSheet>
        <ToolRow>
          {tools.map((tool) => (
            <ToolKey
              key={tool.type}
              icon={tool.icon}
              text={tool.text}
              label={tool.label}
              on={focused?.type === tool.type}
              onPress={() => setType(tool.type)}
            />
          ))}
          {!embedded && (
            <ToolKey
              icon="zap"
              label="Study tools"
              onPress={async () => {
                await save();
                router.push({ pathname: '/note/[id]/study', params: { id: note.id } });
              }}
            />
          )}
        </ToolRow>
      </ToolSheet>
    </SafeAreaView>
  );
}

function BlockRow({
  block: b,
  number,
  inputRef,
  onChange,
  onToggle,
  onSplit,
  onRemove,
  onFocus,
}: {
  block: Block;
  number: number;
  inputRef: (r: Input | null) => void;
  onChange: (text: string) => void;
  onToggle: () => void;
  onSplit: () => void;
  onRemove: () => void;
  onFocus: () => void;
}) {
  const t = useTheme();
  const textStyle = [
    styles.text,
    { color: t.text },
    b.type === 'h' && styles.heading,
    b.type === 'quote' && styles.quote,
    b.type === 'code' && [styles.code, { backgroundColor: t.surface }],
    b.type === 'check' && b.done && [styles.done, { backgroundColor: t.highlight }],
  ];
  return (
    <View style={styles.row}>
      {b.type === 'check' && (
        <Pressable
          onPress={onToggle}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: !!b.done }}
          accessibilityLabel={b.text || 'Checklist item'}
          hitSlop={8}
          style={[styles.box, b.done ? { backgroundColor: t.check, borderColor: t.check } : { borderColor: t.faint }]}
        >
          {b.done && <Feather name="check" size={16} color="#fff" />}
        </Pressable>
      )}
      {b.type === 'bullet' && <Text style={[styles.marker, { color: t.text }]}>•</Text>}
      {b.type === 'number' && <Text style={[styles.marker, styles.num, { color: t.text }]}>{number}.</Text>}
      {b.type === 'quote' && <View style={[styles.bar, { backgroundColor: t.sun }]} />}
      <TextInput
        ref={inputRef}
        value={b.text}
        onChangeText={onChange}
        onFocus={onFocus}
        multiline
        submitBehavior="submit"
        onSubmitEditing={onSplit}
        onKeyPress={(e) => e.nativeEvent.key === 'Backspace' && b.text === '' && onRemove()}
        placeholder={b.type === 'h' ? 'Heading' : undefined}
        placeholderTextColor={t.faint}
        style={textStyle}
        accessibilityLabel={b.type === 'p' ? 'Text' : b.type}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  column: { width: '100%', paddingHorizontal: 24 },
  embeddedStatus: { fontFamily: font.ui, fontSize: 11, textAlign: 'right', paddingHorizontal: 16, paddingTop: 6 },
  page: { paddingTop: 8, paddingBottom: 40 },
  title: { fontFamily: font.display, fontSize: 38, lineHeight: 44, padding: 0 },
  date: { fontFamily: font.ui, fontSize: 15, marginTop: 6, marginBottom: 22 },
  blocks: { gap: 6 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  text: { flex: 1, fontFamily: font.ui, fontSize: 17, lineHeight: 27, padding: 0, minHeight: 27 },
  heading: { fontFamily: font.uiBold, fontSize: 22, lineHeight: 30, marginTop: 10 },
  quote: { fontStyle: 'italic' },
  code: { fontFamily: 'Courier', fontSize: 15, borderRadius: 10, padding: 12 },
  done: { textDecorationLine: 'line-through', fontFamily: font.uiMedium, alignSelf: 'flex-start', flex: 0, paddingHorizontal: 4 },
  box: { width: 26, height: 26, borderRadius: 13, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  marker: { fontFamily: font.uiBold, fontSize: 18, lineHeight: 27, width: 14 },
  num: { width: 22, fontSize: 16 },
  bar: { width: 4, alignSelf: 'stretch', borderRadius: 2 },
});
