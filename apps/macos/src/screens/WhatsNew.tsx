import React, { useState } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  Settings,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { HotkeyConfig } from '@vaaluation/shared-types';
import { formatCombo } from '../state/formatCombo';
import notes from '../assets/changes.json';
import screenshot from '../assets/runeshapes.png';

const dismissed = 'ew.release.dismissed';
const seen = 'ew.release.seen';

export function useReleaseNews() {
  const [unread, setUnread] = useState(() => Settings.get(seen) !== notes.id);
  const [preview, setPreview] = useState(() => Settings.get(dismissed) !== notes.id);
  return {
    unread,
    preview,
    read: () => {
      Settings.set({ [seen]: notes.id });
      setUnread(false);
    },
    dismiss: () => {
      Settings.set({ [dismissed]: notes.id });
      setPreview(false);
    },
  };
}

export function ReleaseCard({
  open,
  dismiss,
}: {
  open: () => void;
  dismiss: () => void;
}) {
  return (
    <View style={s.card}>
      <View style={s.flex}>
        <Text style={s.kicker}>✧ WHAT’S NEW</Text>
        <Text style={s.heading}>{notes.title}</Text>
        <Text style={s.body}>{notes.summary}</Text>
      </View>
      <Pressable style={s.button} onPress={open}>
        <Text style={s.action}>What’s new →</Text>
      </Pressable>
      <Pressable
        accessibilityLabel="Dismiss announcement"
        style={s.close}
        onPress={dismiss}
      >
        <Text style={s.body}>✕</Text>
      </Pressable>
    </View>
  );
}

export function WhatsNew({ hotkeys }: { hotkeys: HotkeyConfig }) {
  const [zoom, setZoom] = useState(false);
  const [width, setWidth] = useState(0);
  const sideBySide = !zoom && width >= 640;
  // Native image dimensions can otherwise reserve the full source height
  // inside a vertical ScrollView even when the preview is capped.
  const imageWidth = Math.floor(
    zoom ? width : Math.min(426, sideBySide ? width * 0.54 : width),
  );
  return (
    <ScrollView contentContainerStyle={s.page}>
      <Text style={s.title}>What’s New</Text>
      <Text style={s.kicker}>POE 1 &amp; POE 2 / MAC</Text>
      <Text style={s.heading}>{notes.title}</Text>
      <Text style={s.body}>{notes.summary}</Text>
      <View style={s.history}>
        <Text style={s.heading}>Highlights</Text>
        {notes.changes.map((change) => (
          <Text key={change} style={s.body}>
            • {change}
          </Text>
        ))}
        <Text style={s.body}>• {notes.mac}</Text>
      </View>
      {notes.previous.map((update) => (
        <View key={update.version} style={s.history}>
          <Text style={s.kicker}>PREVIOUS UPDATE · {update.version}</Text>
          <Text style={s.heading}>{update.title}</Text>
          <Text style={s.body}>{update.summary}</Text>
          {update.changes.map((change) => (
            <Text key={change} style={s.body}>
              • {change}
            </Text>
          ))}
          {update.mac ? <Text style={s.body}>• {update.mac}</Text> : null}
        </View>
      ))}
      <View style={s.history}>
        <Text style={s.kicker}>RUNESHAPE GUIDE · POE 2</Text>
        <View
          onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
          style={[s.guide, sideBySide && s.columns]}
        >
          <View style={{ width: imageWidth }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={zoom ? 'Show smaller image' : 'Enlarge screenshot'}
              accessibilityState={{ expanded: zoom }}
              onPress={() => setZoom(!zoom)}
            >
              <Image
                source={screenshot}
                resizeMode="contain"
                style={[
                  s.image,
                  { width: imageWidth, height: Math.round((imageWidth * 1234) / 1756) },
                ]}
              />
              <Text style={s.link}>
                {zoom ? 'Show smaller image' : 'Enlarge screenshot ↗'}
              </Text>
            </Pressable>
            <Text style={s.caption}>{notes.caption}</Text>
          </View>
          <View style={[s.steps, sideBySide && s.stepText]}>
            <Text style={s.heading}>Compare a long list</Text>
            {notes.steps.map((step, i) => (
              <View key={step} style={s.step}>
                <Text style={s.kicker}>{i + 1}</Text>
                <Text style={[s.body, s.stepText]}>{step}</Text>
              </View>
            ))}
          </View>
        </View>
      </View>
      <View style={s.history}>
        <Text style={s.heading}>Reading the results</Text>
        <Text style={s.body}>{notes.pricing}</Text>
        <Text style={s.body}>{notes.partial}</Text>
      </View>
      <View style={s.history}>
        <Text style={s.kicker}>WATCHLIST GUIDE · POE 1 &amp; POE 2</Text>
        <Text style={s.heading}>{notes.watchlist.title}</Text>
        <Text style={s.body}>{notes.watchlist.intro}</Text>
        {notes.watchlist.steps.map((step, i) => (
          <Text key={step} style={s.body}>
            {i + 1}. {step}
          </Text>
        ))}
        <Text style={s.body}>{notes.watchlist.live}</Text>
      </View>
      <View style={s.history}>
        <Text style={s.kicker}>MAC SETTINGS</Text>
        <Text style={s.heading}>
          Price check · {formatCombo(hotkeys.priceCheck)}
          {'\u3000'} Pin on open · {formatCombo(hotkeys.priceCheckPersistent)}
        </Text>
        <Text style={s.body}>
          Change either shortcut in Settings → Keyboard Shortcuts.
        </Text>
        <Text style={s.body}>
          Open System Settings → Privacy &amp; Security. Enable ExileWorth in both places,
          then quit and reopen the app.
        </Text>
        <Text style={s.body}>
          1. Accessibility (Device Control and Data Access on some Macs) lets ExileWorth
          copy the hovered item.
        </Text>
        <Text style={s.body}>
          2. Screen &amp; System Audio Recording (formerly Screen Recording) lets it read
          visible rewards. No audio is needed.
        </Text>
        <Text style={s.body}>{notes.display}</Text>
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 12,
    borderRadius: 12,
    borderColor: '#80343d',
    borderWidth: 1,
    backgroundColor: '#28171c',
    marginVertical: 7,
  },
  flex: { flex: 1, gap: 4 },
  kicker: { color: '#ffadb4', fontSize: 11, fontWeight: '600', letterSpacing: 1 },
  heading: { fontSize: 17, fontWeight: '700', color: '#fff7f2' },
  body: { fontSize: 13, lineHeight: 19, color: '#d8ccc9' },
  button: {
    backgroundColor: '#ab1d31',
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 7,
  },
  action: { fontWeight: '600', color: '#fff' },
  close: { alignSelf: 'flex-start', padding: 3 },
  page: { padding: 24, gap: 13 },
  title: { fontSize: 25, fontWeight: '700', color: '#fff' },
  guide: { gap: 16, marginTop: 6 },
  columns: { flexDirection: 'row', alignItems: 'flex-start' },
  steps: { gap: 10 },
  step: { flexDirection: 'row', gap: 10, alignItems: 'baseline' },
  stepText: { flex: 1 },
  caption: { color: '#c6b7b6', fontSize: 12, lineHeight: 17, marginTop: 6 },
  image: {
    backgroundColor: '#191516',
    borderRadius: 10,
  },

  link: { color: '#ffadb4', marginTop: 6 },
  history: { padding: 14, borderRadius: 9, backgroundColor: '#1e191b', gap: 6 },
});
