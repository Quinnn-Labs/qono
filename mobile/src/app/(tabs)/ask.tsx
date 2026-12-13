import { View } from 'react-native';

import { Chat } from '../../notes/Chat';
import { Screen } from '../../ui/Screen';
import { Display, Muted } from '../../ui/Text';

/** Ask anything across all your notes. */
export default function AskScreen() {
  return (
    <Screen scroll={false}>
      <View style={{ gap: 4, marginTop: 12 }}>
        <Display>Ask</Display>
        <Muted>Questions answered from your own notes, with where each answer came from.</Muted>
      </View>
      <View style={{ flex: 1 }}>
        <Chat
          noteId={null}
          empty="Ask about anything you've written, typed or recorded."
          suggestions={['What did I learn this week?', 'Explain the hardest idea in my notes', 'Make me a revision plan for my next test']}
        />
      </View>
    </Screen>
  );
}
