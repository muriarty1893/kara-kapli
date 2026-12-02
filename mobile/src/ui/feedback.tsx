import * as Haptics from 'expo-haptics';
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Btn, Input } from './components';
import { radius, space, trUpper, useTheme } from './theme';

/* ── Snackbar (Material transient feedback, with one or two actions) ── */

interface SnackAction {
  label: string;
  run: () => void;
}
interface Snack {
  id: number;
  text: string;
  actions: SnackAction[];
}
let snack: Snack | null = null;
let snackTimer: ReturnType<typeof setTimeout> | undefined;
const snackListeners = new Set<() => void>();
const emitSnack = () => snackListeners.forEach((l) => l());

export function toast(text: string, action?: SnackAction | SnackAction[], ms = 5000) {
  clearTimeout(snackTimer);
  snack = { id: Date.now(), text, actions: action ? (Array.isArray(action) ? action : [action]) : [] };
  emitSnack();
  snackTimer = setTimeout(() => {
    snack = null;
    emitSnack();
  }, ms);
}

/** Bottom offset so the snackbar clears the navigation bar or the form's save bar. */
let snackLift = 0;
export function setSnackLift(px: number) {
  snackLift = px;
  emitSnack();
}

export function SnackHost() {
  const s = useSyncExternalStore(
    (l) => {
      snackListeners.add(l);
      return () => snackListeners.delete(l);
    },
    () => snack,
  );
  useSyncExternalStore(
    (l) => {
      snackListeners.add(l);
      return () => snackListeners.delete(l);
    },
    () => snackLift,
  );
  const { c, type } = useTheme();
  const insets = useSafeAreaInsets();
  if (!s) return null;
  return (
    <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { justifyContent: 'flex-end' }]}>
      <View
        key={s.id}
        accessibilityLiveRegion="polite"
        style={[styles.snack, { backgroundColor: c.snack, marginBottom: Math.max(snackLift, insets.bottom) + space.s3, shadowColor: c.shadow }]}
      >
        <Text style={[type.bodyStrong, { color: c.onSnack, flex: 1 }]}>{s.text}</Text>
        {s.actions.map((a) => (
          <Pressable
            key={a.label}
            accessibilityRole="button"
            onPress={() => {
              a.run();
              snack = null;
              emitSnack();
            }}
            android_ripple={{ color: 'rgba(255,255,255,0.15)' }}
            style={styles.snackAction}
          >
            <Text style={[type.label, { color: c.snackAction }]}>{trUpper(a.label)}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/* ── Dialog (Material, only for decisions that must interrupt) ── */

interface ConfirmOpts {
  title: string;
  body?: ReactNode;
  confirm: string;
  cancel?: string;
  danger?: boolean;
  /** When set, the confirm button stays disabled until this word is typed. */
  typeToConfirm?: string;
}
let dialog: (ConfirmOpts & { resolve: (ok: boolean) => void }) | null = null;
const dialogListeners = new Set<() => void>();

export function confirmDialog(opts: ConfirmOpts): Promise<boolean> {
  if (opts.danger) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
  return new Promise((resolve) => {
    dialog = { ...opts, resolve };
    dialogListeners.forEach((l) => l());
  });
}

export function DialogHost() {
  const d = useSyncExternalStore(
    (l) => {
      dialogListeners.add(l);
      return () => dialogListeners.delete(l);
    },
    () => dialog,
  );
  const { c, type } = useTheme();
  const [typed, setTyped] = useState('');
  useEffect(() => setTyped(''), [d]);
  const finish = (ok: boolean) => {
    d?.resolve(ok);
    dialog = null;
    dialogListeners.forEach((l) => l());
  };
  const locked = !!d?.typeToConfirm && trUpper(typed.trim()) !== d.typeToConfirm;
  return (
    <Modal visible={!!d} transparent animationType="fade" onRequestClose={() => finish(false)} statusBarTranslucent navigationBarTranslucent>
      <View style={[styles.scrim, { backgroundColor: c.scrim }]}>
        {d && (
          <View style={[styles.dialog, { backgroundColor: c.plate }]} accessibilityViewIsModal>
            <Text style={[type.headlineSmall, { color: c.ink, fontSize: Math.round(type.headlineSmall.fontSize * 0.92) }]} accessibilityRole="header">
              {d.title}
            </Text>
            {d.body ? typeof d.body === 'string' ? <Text style={[type.body, { color: c.ink2 }]}>{d.body}</Text> : d.body : null}
            {d.typeToConfirm && (
              <View style={{ gap: space.s2 }}>
                <Text style={[type.bodyStrong, { color: c.ink }]}>Onaylamak için {d.typeToConfirm} yazın</Text>
                <Input value={typed} onChangeText={setTyped} autoCapitalize="characters" autoCorrect={false} accessibilityLabel={`Onaylamak için ${d.typeToConfirm} yazın`} />
              </View>
            )}
            <View style={styles.dialogActions}>
              <Btn label={d.cancel ?? 'Vazgeç'} variant="text" compact onPress={() => finish(false)} />
              <Btn label={d.confirm} variant={d.danger ? 'red' : 'primary'} compact disabled={locked} onPress={() => finish(true)} />
            </View>
          </View>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  snack: {
    marginHorizontal: space.s4,
    minHeight: 60,
    borderRadius: radius.sm,
    paddingLeft: space.s5,
    paddingRight: space.s2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s2,
    elevation: 6,
    shadowOpacity: 0.3,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
  },
  snackAction: { minHeight: 48, paddingHorizontal: space.s3, justifyContent: 'center', borderRadius: 8 },
  scrim: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.s5 },
  dialog: { width: '100%', maxWidth: 440, borderRadius: radius.dialog, padding: space.s5, gap: space.s4, elevation: 12 },
  dialogActions: { flexDirection: 'row', justifyContent: 'flex-end', flexWrap: 'wrap', gap: space.s2, marginTop: space.s2 },
});
