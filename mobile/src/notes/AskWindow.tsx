import { StyleSheet, View } from "react-native";

import type { SourceKind } from "../lib/sources";
import { QonoMark } from "../ui/Logo";
import { Chat } from "./Chat";
import { FloatingWindow } from "./FloatingWindow";

/**
 * A floating window over a resource for asking Qono about it, the same size
 * as the notes window. Answers come only from the resource's own text.
 */
export function AskWindow({
  sourceId,
  kind,
  context,
  onClose,
}: {
  sourceId?: string;
  kind?: SourceKind;
  context?: string;
  onClose: () => void;
}) {
  const slides = kind === "slides";
  return (
    <FloatingWindow
      title={context ? "Ask about the summary" : "Ask about this"}
      leading={
        <View style={styles.mark}>
          <QonoMark size={10} gap={2} />
        </View>
      }
      closeLabel="Close Ask"
      onClose={onClose}
    >
      <View style={styles.body}>
        <Chat
          noteId={null}
          sourceId={sourceId}
          context={context}
          empty={context ? "Ask anything about the summary. Qono will answer from the points gathered here." : `Answers come only from this ${slides ? "deck of slides" : "resource"}, with where they came from.`}
          suggestions={[
            context ? "Explain one of these points simply" : "Give me a quick rundown",
            context ? "How do these ideas connect?" : "What are the key ideas?",
            context ? "What should I remember most?" : slides
              ? "Explain the hardest slide simply"
              : "Explain the hardest part simply",
          ]}
        />
      </View>
    </FloatingWindow>
  );
}

const styles = StyleSheet.create({
  mark: { marginLeft: 6, marginRight: 2 },
  // Room between the window's edge and the chat's cards and input.
  body: { flex: 1, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 12 },
});
