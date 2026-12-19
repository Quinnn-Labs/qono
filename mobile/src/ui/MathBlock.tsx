import { useMemo, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import katex from 'katex';

import { useTheme } from './theme';

/**
 * A formula on its own line, typeset. KaTeX writes it as MathML, which the
 * phone's own web engine draws: no fonts or files to load, so it works
 * offline. It sizes itself to the formula and scrolls sideways when wide.
 * LaTeX KaTeX can't read is shown as written.
 */
// Required lazily: a build made before react-native-webview was added has no
// native module, and importing it there would crash every screen with maths.
// There, formulas show as written.
let WebView: typeof import('react-native-webview').WebView | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  WebView = require('react-native-webview').WebView;
} catch {
  WebView = null;
}

export function MathBlock({ tex }: { tex: string }) {
  const t = useTheme();
  const [height, setHeight] = useState(44);
  const mathml = useMemo(() => {
    try {
      return katex.renderToString(tex, { displayMode: true, output: 'mathml', throwOnError: true, strict: 'ignore' });
    } catch {
      return null;
    }
  }, [tex]);

  if (!mathml || !WebView || Platform.OS === 'web') {
    // LaTeX KaTeX doesn't know, or no web view (the web build, an older
    // build): the source, plainly.
    return <Text style={[styles.source, { color: t.muted, backgroundColor: t.surface }]}>{tex}</Text>;
  }

  const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<style>
html,body{margin:0;padding:0;background:transparent;color:${t.text};-webkit-text-size-adjust:100%}
#m{overflow-x:auto;overflow-y:hidden;padding:6px 2px;font-size:19px}
math{font-size:1em}
</style></head><body><div id="m">${mathml}</div>
<script>
function size(){window.ReactNativeWebView.postMessage(String(Math.ceil(document.getElementById('m').getBoundingClientRect().height)))}
new ResizeObserver(size).observe(document.getElementById('m'));size();
</script></body></html>`;

  return (
    <View style={[styles.box, { height }]} accessible accessibilityLabel={`Formula: ${tex}`}>
      <WebView
        originWhitelist={['about:blank']}
        source={{ html }}
        style={styles.web}
        scrollEnabled={false}
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
        javaScriptEnabled
        onMessage={(e) => {
          const h = Number(e.nativeEvent.data);
          if (h > 0 && Math.abs(h - height) > 1) setHeight(h);
        }}
        // Links in maths are not a thing; keep any tap inside.
        onShouldStartLoadWithRequest={(r) => r.url === 'about:blank'}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { width: '100%', marginVertical: 2 },
  web: { backgroundColor: 'transparent', flex: 1 },
  source: { fontFamily: Platform.select({ ios: 'Courier', default: 'monospace' }), fontSize: 13, borderRadius: 10, padding: 10, overflow: 'hidden' },
});
