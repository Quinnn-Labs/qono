import { View } from 'react-native';

import { Chat } from '../../notes/Chat';
import { Screen, TopBar } from '../../ui/Screen';
import { Display, Muted } from '../../ui/Text';

/** Ask anything about what you've studied. */
export default function AskScreen() {
  return (
    <Screen scroll={false}>
      <TopBar />
      <View style={{ gap: 4, marginTop: 12 }}>
        <Display>Ask</Display>
        <Muted>Answers from what you've studied, with where each one came from.</Muted>
      </View>
      <View style={{ flex: 1 }}>
        <Chat
          noteId={null}
          art="brain"
          empty="Ask about anything you've written, typed or recorded."
          suggestions={['What did I learn this week?', 'Explain the hardest idea in my notes', 'Make me a revision plan for my next test']}
        />
      </View>
    </Screen>
  );
}
