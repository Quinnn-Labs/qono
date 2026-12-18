import { View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';

import { getSource } from '../../lib/sources';
import { useLoad } from '../../lib/useLoad';
import { Chat } from '../../notes/Chat';
import { Screen, TopBar } from '../../ui/Screen';

/** Ask about one resource: answers come from its own text, with its pages cited. */
export default function ResourceAskScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: source } = useLoad(() => getSource(id), [id], { once: true });
  const name = source?.title || 'this resource';
  const slides = source?.kind === 'slides';

  return (
    <Screen scroll={false}>
      <TopBar />
      <View style={{ flex: 1 }}>
        <Chat
          noteId={null}
          sourceId={id}
          title={`Ask about ${name}`}
          empty={`Answers come only from ${name}, with the ${slides ? 'slides' : 'pages'} they came from.`}
          suggestions={[
            'Give me a quick rundown',
            'What are the key ideas I should remember?',
            slides ? 'Explain the hardest slide simply' : 'Explain the hardest part simply',
          ]}
        />
      </View>
    </Screen>
  );
}
