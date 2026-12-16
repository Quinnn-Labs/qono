import { View } from 'react-native';

import { Chat } from '../../notes/Chat';
import { Screen, TopBar } from '../../ui/Screen';

/** Ask anything about what you've studied. */
export default function AskScreen() {
  return (
    <Screen scroll={false}>
      <TopBar />
      <View style={{ flex: 1 }}>
        <Chat
          noteId={null}
          art="brain"
          title="What would you like to know?"
          empty="Answers come from what you've written, typed or recorded, with links to each note they came from."
          suggestions={['What did I learn this week?', 'Explain the hardest idea in my notes', 'Make me a revision plan for my next test']}
        />
      </View>
    </Screen>
  );
}
