import { CameraView, useCameraPermissions, type BarcodeType } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import { Linking, Modal, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Btn } from './components';
import { radius, space, useTheme } from './theme';

const QR_TYPES: BarcodeType[] = ['qr'];

/** Product barcodes plus the common 1D codes printed on shelf labels. QR is left out on purpose. */
const TYPES: BarcodeType[] = ['ean13', 'ean8', 'upc_a', 'upc_e', 'code128', 'code39', 'code93', 'itf14', 'codabar'];

export interface ScanOutcome {
  ok: boolean;
  text: string;
  action?: { label: string; run: () => void };
}

/**
 * Full-screen camera that reads barcodes. Each read goes to `onScan`, which says what happened;
 * the message stays on screen. With `once`, the first good read closes the scanner.
 * Render it only while it should be open: `{scanning && <BarcodeScanner … />}`.
 */
export function BarcodeScanner(props: { onClose: () => void; onScan: (code: string) => ScanOutcome; once?: boolean; title: string; qr?: boolean }) {
  const { c, type } = useTheme();
  const insets = useSafeAreaInsets();
  const [perm, requestPerm] = useCameraPermissions();
  const [msg, setMsg] = useState<ScanOutcome | null>(null);
  const last = useRef<{ code: string; at: number } | null>(null);

  // Mounted only while open, so every opening starts clean and asks for the camera once.
  useEffect(() => {
    if (perm && !perm.granted && perm.canAskAgain) void requestPerm();
  }, [perm, requestPerm]);

  const read = (code: string) => {
    const now = Date.now();
    // The camera reports the same code many times a second; one item per 2 seconds per code.
    if (last.current && last.current.code === code && now - last.current.at < 2000) return;
    last.current = { code, at: now };
    const out = props.onScan(code);
    void Haptics.notificationAsync(out.ok ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning);
    setMsg(out);
    if (out.ok && props.once) props.onClose();
  };

  let body;
  if (!perm) body = null;
  else if (!perm.granted)
    body = (
      <View style={[styles.center, { padding: space.s5, gap: space.s4 }]}>
        <Text style={[type.titleMedium, { color: '#fff', textAlign: 'center' }]}>Barkod okutmak için kameraya izin verin.</Text>
        {perm.canAskAgain ? (
          <Btn label="İzin ver" onPress={() => void requestPerm()} />
        ) : (
          <Btn label="Telefon ayarlarını aç" onPress={() => void Linking.openSettings()} />
        )}
      </View>
    );
  else
    body = (
      <>
        <CameraView style={StyleSheet.absoluteFill} facing="back" barcodeScannerSettings={{ barcodeTypes: props.qr ? QR_TYPES : TYPES }} onBarcodeScanned={(r) => read(r.data)} />
        <View pointerEvents="none" style={styles.center}>
          <View style={styles.frame} />
          <Text style={[type.body, styles.help]}>{props.qr ? 'Kodu çerçevenin içine tutun' : 'Barkodu çerçevenin içine tutun'}</Text>
        </View>
      </>
    );

  return (
    <Modal visible animationType="slide" onRequestClose={props.onClose} statusBarTranslucent navigationBarTranslucent>
      <View style={{ flex: 1, backgroundColor: '#000' }}>
        {body}
        <View style={[styles.top, { paddingTop: insets.top + space.s3 }]}>
          <Text style={[type.titleMedium, { color: '#fff' }]}>{props.title}</Text>
        </View>
        <View style={[styles.bottom, { paddingBottom: insets.bottom + space.s4 }]}>
          {msg && (
            <View style={[styles.msg, { backgroundColor: msg.ok ? c.green : c.plate }]}>
              <Text style={[type.bodyStrong, { color: msg.ok ? '#fff' : c.ink }]}>{msg.text}</Text>
              {msg.action && <Btn label={msg.action.label} variant="outline" compact onPress={msg.action.run} />}
            </View>
          )}
          <Btn label={props.once ? 'Vazgeç' : 'Bitti'} big onPress={props.onClose} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  center: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  frame: { width: '78%', height: 150, borderWidth: 3, borderColor: '#fff', borderRadius: radius.plate },
  help: { color: '#fff', marginTop: space.s3, textShadowColor: '#000', textShadowRadius: 4 },
  top: { position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: space.s5, paddingBottom: space.s3, backgroundColor: 'rgba(0,0,0,0.45)' },
  bottom: { position: 'absolute', bottom: 0, left: 0, right: 0, padding: space.s4, gap: space.s3 },
  msg: { borderRadius: radius.plate, padding: space.s4, gap: space.s3 },
});
