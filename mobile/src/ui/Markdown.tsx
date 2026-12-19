import { Fragment, ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { blocks, withSymbols } from './math';
import { MathBlock } from './MathBlock';
import { font, useTheme } from './theme';

// Just enough Markdown for study guides and answers: headings, bullet and
// numbered lists, quotes, **bold**, *italic*, `code` and [n] citations, and
// maths: formulas on their own line typeset, small ones in a sentence written
// with symbols.

export function Markdown({ text, onCite }: { text: string; onCite?: (n: number) => void }) {
  const t = useTheme();
  const out: ReactNode[] = [];
  blocks(text.replace(/\r/g, '').split('\n')).forEach((block, i) => {
    if (block.kind === 'math') {
      out.push(<MathBlock key={i} tex={block.tex} />);
      return;
    }
    const line = block.text.trimEnd();
    if (!line.trim()) return;
    let m: RegExpMatchArray | null;
    if ((m = line.match(/^(#{1,3})\s+(.*)/))) {
      const size = [26, 21, 18][m[1].length - 1];
      out.push(
        <Text key={i} accessibilityRole="header" style={[styles.h, { fontSize: size, lineHeight: size * 1.3, color: t.text }]}>
          {inline(m[2], t, onCite)}
        </Text>,
      );
    } else if ((m = line.match(/^\s*[-*]\s+(?:\[([ xX])\]\s+)?(.*)/))) {
      out.push(
        <View key={i} style={styles.item}>
          <Text style={[styles.body, { color: t.text }]}>{m[1] ? (m[1] === ' ' ? '○' : '●') : '•'}</Text>
          <Text style={[styles.body, styles.itemText, { color: t.text }]}>{inline(m[2], t, onCite)}</Text>
        </View>,
      );
    } else if ((m = line.match(/^\s*(\d+)[.)]\s+(.*)/))) {
      out.push(
        <View key={i} style={styles.item}>
          <Text style={[styles.body, styles.num, { color: t.text }]}>{m[1]}.</Text>
          <Text style={[styles.body, styles.itemText, { color: t.text }]}>{inline(m[2], t, onCite)}</Text>
        </View>,
      );
    } else if ((m = line.match(/^>\s?(.*)/))) {
      out.push(
        <View key={i} style={[styles.quote, { borderColor: t.sun }]}>
          <Text style={[styles.body, { color: t.muted, fontStyle: 'italic' }]}>{inline(m[1], t, onCite)}</Text>
        </View>,
      );
    } else {
      out.push(
        <Text key={i} style={[styles.body, { color: t.text }]}>
          {inline(line, t, onCite)}
        </Text>,
      );
    }
  });
  return <View style={styles.doc}>{out}</View>;
}

const token = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[\d{1,2}\])/g;

function inline(s: string, t: ReturnType<typeof useTheme>, onCite?: (n: number) => void): ReactNode {
  return withSymbols(s).split(token).map((part, i) => {
    if (!part) return null;
    if (part.startsWith('**')) return <Text key={i} style={{ fontFamily: font.uiBold }}>{part.slice(2, -2)}</Text>;
    if (/^\[\d{1,2}\]$/.test(part)) {
      const n = Number(part.slice(1, -1));
      return (
        <Text
          key={i}
          onPress={onCite ? () => onCite(n) : undefined}
          style={{ fontFamily: font.uiBold, color: t.link, fontSize: 13 }}
          accessibilityRole={onCite ? 'link' : undefined}
        >
          {` ${n} `}
        </Text>
      );
    }
    if (part.startsWith('`')) return <Text key={i} style={{ fontFamily: 'Courier', backgroundColor: t.surface }}>{part.slice(1, -1)}</Text>;
    if (part.startsWith('*')) return <Text key={i} style={{ fontStyle: 'italic' }}>{part.slice(1, -1)}</Text>;
    return <Fragment key={i}>{part}</Fragment>;
  });
}

const styles = StyleSheet.create({
  doc: { gap: 10 },
  h: { fontFamily: font.display, marginTop: 10 },
  body: { fontFamily: font.ui, fontSize: 16, lineHeight: 25 },
  item: { flexDirection: 'row', gap: 10, paddingLeft: 4 },
  itemText: { flex: 1 },
  num: { minWidth: 20 },
  quote: { borderLeftWidth: 4, paddingLeft: 12 },
});
