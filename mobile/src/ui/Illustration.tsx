import { Image, ImageStyle, StyleProp, useColorScheme } from 'react-native';

// Qono's illustrations. "thoughts" and "tangle" come from the Qono design
// file and sit on both light and dark pages. The rest are composed from
// Microsoft's Fluent Emoji (MIT licence), recoloured to Qono's palette, with
// a dark version whose backdrop suits dark mode.
const art = {
  // A head full of flowers: welcome, empty notes.
  thoughts: { source: require('../../assets/illustrations/thoughts.png'), ratio: 335 / 310 },
  // Two hands and a tangled thread: deleting, and starting a quiz.
  tangle: { source: require('../../assets/illustrations/tangle.png'), ratio: 335 / 200 },
  // A thinking face and a light bulb: signing in.
  idea: {
    source: require('../../assets/illustrations/idea.png'),
    dark: require('../../assets/illustrations/idea-dark.png'),
    ratio: 335 / 250,
  },
  // Books and a graduation cap: flashcards and decks.
  books: {
    source: require('../../assets/illustrations/books.png'),
    dark: require('../../assets/illustrations/books-dark.png'),
    ratio: 335 / 230,
  },
  // A trophy and a party popper: a quiz score.
  trophy: {
    source: require('../../assets/illustrations/trophy.png'),
    dark: require('../../assets/illustrations/trophy-dark.png'),
    ratio: 335 / 240,
  },
  // A brain and an open book: asking questions.
  brain: {
    source: require('../../assets/illustrations/brain.png'),
    dark: require('../../assets/illustrations/brain-dark.png'),
    ratio: 335 / 230,
  },
  // Someone deep in a book: the Summarize banner. From Open Doodles by Pablo
  // Stanley (CC0, opendoodles.com), recoloured. Drawn for a coloured backdrop.
  reading: { source: require('../../assets/illustrations/reading.png'), ratio: 594 / 688 },
};

export type ArtName = keyof typeof art;

export function Illustration({ name, width, style }: { name: ArtName; width: number; style?: StyleProp<ImageStyle> }) {
  const scheme = useColorScheme();
  const a: { source: number; dark?: number; ratio: number } = art[name];
  return (
    <Image
      source={scheme === 'dark' && a.dark ? a.dark : a.source}
      style={[{ width, height: width / a.ratio, alignSelf: 'center' }, style]}
      resizeMode="contain"
      accessibilityElementsHidden
      importantForAccessibility="no"
    />
  );
}
