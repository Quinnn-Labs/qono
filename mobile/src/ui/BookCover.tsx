import { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Feather } from '@expo/vector-icons';

import { coverUrl, Source } from '../lib/sources';
import { font, lift, shade, tint, useTheme } from './theme';

/**
 * A textbook on the shelf: the cover it came with (a PDF's first page, or
 * the picture PowerPoint keeps of the first slide) with a spine shadow, or,
 * when it came with none, a cover drawn from its title in the subject's
 * colour.
 */
export function BookCover({ source, color, width = 112 }: { source: Source; color: string; width?: number }) {
  const t = useTheme();
  // Each is kept with the book it is for, so a reused cover never shows
  // another book's picture.
  const [cover, setCover] = useState<{ id: string; uri: string | null }>({
    id: '',
    uri: null,
  });
  const [failed, setFailed] = useState('');
  const height = Math.round(width * 1.36);

  useEffect(() => {
    let live = true;
    coverUrl(source).then((uri) => live && setCover({ id: source.id, uri }));
    return () => {
      live = false;
    };
  }, [source]);

  const uri = cover.id === source.id ? cover.uri : null;
  const showImage = !!uri && failed !== source.id;
  return (
    <View style={[styles.book, lift(t, 2), { width, height, backgroundColor: showImage ? '#FFFFFF' : color }]}>
      {showImage ? (
        <Image
          source={{ uri }}
          onError={() => setFailed(source.id)}
          resizeMode={source.kind === 'slides' ? 'contain' : 'cover'}
          style={StyleSheet.absoluteFill}
          accessibilityIgnoresInvertColors
        />
      ) : (
        <Drawn source={source} color={color} width={width} />
      )}
      {/* The spine: a soft shadow down the left edge, as on a real book. */}
      <LinearGradient
        colors={['rgba(0,0,0,0.28)', 'rgba(0,0,0,0.06)', 'rgba(0,0,0,0)']}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={styles.spine}
        pointerEvents="none"
      />
    </View>
  );
}

function Drawn({ source, color, width }: { source: Source; color: string; width: number }) {
  const t = useTheme();
  const ink = t.onHero;
  const small = width < 100;
  return (
    <>
      <LinearGradient colors={[color, shade(color, 0.3)]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <View style={[styles.drawnBody, { padding: small ? 10 : 14 }]}>
        <View style={[styles.rule, { backgroundColor: tint(ink, 0.55) }]} />
        <Text
          style={[
            styles.drawnTitle,
            {
              color: ink,
              fontSize: small ? 12 : 15,
              lineHeight: small ? 15 : 19,
            },
          ]}
          numberOfLines={small ? 4 : 5}
        >
          {source.title || 'Untitled'}
        </Text>
        <View style={{ flex: 1 }} />
        <View style={styles.drawnFoot}>
          <Feather name={source.kind === 'slides' ? 'monitor' : 'book'} size={small ? 10 : 12} color={tint(ink, 0.85)} />
          <Text style={[styles.drawnKind, { color: tint(ink, 0.85) }]}>{source.kind === 'slides' ? 'SLIDES' : 'PDF'}</Text>
        </View>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  book: {
    borderTopLeftRadius: 4,
    borderBottomLeftRadius: 4,
    borderTopRightRadius: 10,
    borderBottomRightRadius: 10,
    overflow: 'hidden',
  },
  spine: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 14 },
  drawnBody: { flex: 1, paddingLeft: 18, gap: 8 },
  rule: { height: 2, width: 26, borderRadius: 1, marginTop: 4 },
  drawnTitle: { fontFamily: font.display },
  drawnFoot: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  drawnKind: { fontFamily: font.uiBold, fontSize: 9, letterSpacing: 1.2 },
});
