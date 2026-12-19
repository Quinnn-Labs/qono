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
  onClose,
}: {
  sourceId: string;
  kind: SourceKind;
  onClose: () => void;
}) {
  const slides = kind === "slides";
  return (
    <FloatingWindow
      title="Ask about this"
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
          empty={`Answers come only from this ${slides ? "deck of slides" : "resource"}, with where they came from.`}
          suggestions={[
            "Give me a quick rundown",
            "What are the key ideas?",
            slides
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
