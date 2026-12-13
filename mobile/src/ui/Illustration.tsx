import { Image, ImageStyle, StyleProp } from 'react-native';

// Illustrations from the Qono design file. Each is drawn on a transparent
// background, so they sit on both light and dark pages.
const art = {
  // A head full of flowers: welcome, empty notes.
  thoughts: { source: require('../../assets/illustrations/thoughts.png'), ratio: 335 / 310 },
  // Two hands and a tangled thread: deleting.
  tangle: { source: require('../../assets/illustrations/tangle.png'), ratio: 335 / 200 },
};

export type ArtName = keyof typeof art;

export function Illustration({ name, width, style }: { name: ArtName; width: number; style?: StyleProp<ImageStyle> }) {
  const a = art[name];
  return (
    <Image
      source={a.source}
      style={[{ width, height: width / a.ratio, alignSelf: 'center' }, style]}
      resizeMode="contain"
      accessibilityElementsHidden
      importantForAccessibility="no"
    />
  );
}
