import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Linking, Modal, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  cancelRecover,
  cloudAvailable,
  createShop,
  deleteCloudData,
  devices,
  invite,
  isCancelled,
  joinShop,
  leaveCloud,
  recoverShop,
  removeDevice,
  useCloudStatus,
  type DeviceInfo,
  type RecoverShop,
} from '../../lib/cloud';
import { relativeTime } from '../../lib/dates';
import { getState } from '../../lib/store';
import { BarcodeScanner, type ScanOutcome } from '../../ui/BarcodeScanner';
import { cloudStatusLines } from '../../lib/cloudStatus';
import { CloudQr, cloudErrorText } from '../../ui/CloudQr';
import { Btn, Disc, List, Plate, Row, Section, TopBar } from '../../ui/components';
import { confirmDialog, toast } from '../../ui/feedback';
import { Screen } from '../../ui/shell';
import { space, useTheme } from '../../ui/theme';

const PRIVACY = 'https://hesap-defteri-zeta.vercel.app/gizlilik';
const JOIN_PREFIX = 'kk-join:';

/** Any non-demo, not-deleted record on this phone. */
function hasRealBooks(): boolean {
  const s = getState();
  return [s.entries, s.parties, s.products, s.cheques].some((list) => list.some((r) => !r.demo && r.deletedAt === null));
}

export default function CloudScreen() {
  const { c, type } = useTheme();
  const insets = useSafeAreaInsets();
  const status = useCloudStatus();
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [qr, setQr] = useState<string | null>(null);
  const [shopChoice, setShopChoice] = useState<RecoverShop[] | null>(null);
  const [phones, setPhones] = useState<DeviceInfo[] | null>(null);
  const [phonesFailed, setPhonesFailed] = useState(false);
  const on = status.state !== 'off';
  const removed = status.state === 'removed';

  const [reload, setReload] = useState(0);
  useFocusEffect(useCallback(() => setReload((n) => n + 1), []));
  useEffect(() => {
    if (!on || removed) return;
    let live = true;
    devices().then(
      (r) => {
        if (!live) return;
        setPhones(r.devices);
        setPhonesFailed(false);
      },
      () => live && setPhonesFailed(true),
    );
    return () => {
      live = false;
    };
  }, [on, removed, reload]);

  /** Runs a cloud action with the buttons locked; a cancelled sign-in stays silent. */
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      if (!isCancelled(e)) toast(cloudErrorText(e));
    } finally {
      setBusy(false);
    }
  };

  const create = () => run(createShop);

  const startJoin = async () => {
    if (hasRealBooks()) {
      const ok = await confirmDialog({
        title: 'Dükkâna katıl',
        body: 'Bu telefondaki defter dükkânın defteriyle birleştirilecek; kayıtlar silinmez. Önce bu telefona bir yedek alınır.',
        confirm: 'Devam',
        danger: true,
      });
      if (!ok) return;
    }
    setScanning(true);
  };

  const onScan = (text: string): ScanOutcome => {
    if (!text.startsWith(JOIN_PREFIX)) return { ok: false, text: 'Bu kod Hesap Defteri’ne ait değil.' };
    setScanning(false);
    void run(async () => {
      const { backupPath } = await joinShop(text.slice(JOIN_PREFIX.length));
      if (backupPath) toast('Eski defterin yedeği telefona kaydedildi');
    });
    return { ok: true, text: 'Okundu' };
  };

  const startRecover = async () => {
    if (hasRealBooks()) {
      const ok = await confirmDialog({
        title: 'Defterimi geri getir',
        body: 'Bu telefondaki defter buluttaki dükkân defteriyle birleştirilecek; kayıtlar silinmez. Önce bu telefona bir yedek alınır.',
        confirm: 'Devam',
        danger: true,
      });
      if (!ok) return;
    }
    await run(async () => {
      const res = await recoverShop();
      if (res.shops) setShopChoice(res.shops);
      else if (res.backupPath) toast('Eski defterin yedeği telefona kaydedildi');
    });
  };

  const pickShop = (id: string) =>
    run(async () => {
      const res = await recoverShop(id);
      setShopChoice(null);
      if (res.backupPath) toast('Eski defterin yedeği telefona kaydedildi');
    });

  const closeShopPicker = () => {
    cancelRecover();
    setShopChoice(null);
  };

  const addPhone = () =>
    run(async () => {
      setQr((await invite()).code);
    });

  const kick = async (d: DeviceInfo) => {
    if (!(await confirmDialog({ title: `${d.label} buluttan çıkarılsın mı?`, confirm: 'Çıkar', danger: true }))) return;
    await run(async () => {
      await removeDevice(d.id);
      setReload((n) => n + 1);
    });
  };

  const leave = async () => {
    const ok = await confirmDialog({
      title: 'Buluttan ayrıl',
      body: 'Bu telefon buluta bağlı olmaktan çıkar. Defter bu telefonda kalır.',
      confirm: 'Ayrıl',
      danger: true,
    });
    if (ok) await run(leaveCloud);
  };

  const wipeCloud = async () => {
    const first = await confirmDialog({
      title: 'Buluttaki verileri sil',
      body: 'Buluttaki defter tamamen silinir. Telefonlardaki kopyalar kalır. Emin misiniz?',
      confirm: 'Devam',
      danger: true,
    });
    if (!first) return;
    const second = await confirmDialog({
      title: 'Gerçekten silinsin mi?',
      body: 'Buluttaki defter tamamen silinir. Bu geri alınamaz.',
      confirm: 'Bulutu sil',
      danger: true,
      typeToConfirm: 'SİL',
    });
    if (second) await run(deleteCloudData);
  };

  const privacy = <Btn label="Gizlilik" variant="text" onPress={() => void Linking.openURL(PRIVACY)} />;

  if (!cloudAvailable) {
    return (
      <Screen header={<TopBar title="Bulut yedek" back />}>
        <Text style={[type.body, { color: c.ink3 }]}>Bulut yedek yakında</Text>
      </Screen>
    );
  }

  return (
    <Screen header={<TopBar title="Bulut yedek" back />}>
      {!on ? (
        <Section title="Bulut yedek">
          <Plate tone="quiet" style={{ padding: space.s4, paddingHorizontal: space.s5 }}>
            <Text style={[type.body, { color: c.ink2 }]}>
              Defteriniz internette de saklanır. Telefon kaybolsa da kaybolmaz, dükkândaki öbür telefonlar da aynı defteri görür. İsterseniz açın, istediğiniz zaman kapatın.
            </Text>
          </Plate>
          {status.message && <Text style={[type.body, { color: c.ink2 }]}>{status.message}</Text>}
          <Btn label="Yeni dükkân aç" icon="cloud-upload-outline" big disabled={busy} onPress={() => void create()} />
          <Btn label="Dükkâna katıl (QR okut)" icon="qrcode-scan" variant="outline" big disabled={busy} onPress={() => void startJoin()} />
          <Btn label="Defterimi geri getir" icon="cloud-download-outline" variant="outline" big disabled={busy} onPress={() => void startRecover()} />
          <Text style={[type.body, { color: c.ink3 }]}>Daha önce bu Google hesabıyla bulut açtıysanız defteriniz geri gelir.</Text>
          {privacy}
        </Section>
      ) : (
        <>
          <Section title="Bulut yedek">
            <Plate tone="quiet" style={{ padding: space.s4, paddingHorizontal: space.s5, gap: space.s2 }}>
              {cloudStatusLines(status).map((t) => (
                <Text key={t} style={[type.bodyStrong, { color: c.ink }]}>
                  {t}
                </Text>
              ))}
              {status.shopId && (
                <Text style={[type.body, { color: c.ink3 }]}>Dükkân kodu: {status.shopId.slice(0, 8)}</Text>
              )}
            </Plate>
            {!removed && <Btn label="Telefon ekle" icon="cellphone-link" big disabled={busy} onPress={() => void addPhone()} />}
          </Section>

          {!removed && (
            <Section title="Telefonlar">
              {phones && phones.length > 0 && (
                <List>
                  {phones.map((d) => (
                    <Row
                      key={d.id}
                      leading={<Disc icon="cellphone" tone="cobalt" />}
                      title={d.label}
                      sub={[d.email || d.name, d.self ? 'Bu telefon' : relativeTime(d.lastSeen)].filter(Boolean).join(' · ')}
                      trailing={d.self ? undefined : <Btn label="Çıkar" variant="outline" compact disabled={busy} onPress={() => void kick(d)} />}
                    />
                  ))}
                </List>
              )}
              {phonesFailed && <Text style={[type.body, { color: c.ink3 }]}>Telefon listesi alınamadı</Text>}
            </Section>
          )}

          <Section title="Kapat">
            <Btn label="Buluttan ayrıl" icon="cloud-off-outline" variant="outline" disabled={busy} onPress={() => void leave()} />
            {!removed && <Btn label="Buluttaki verileri sil" icon="trash-can-outline" variant="danger" disabled={busy} onPress={() => void wipeCloud()} />}
            <View>{privacy}</View>
          </Section>
        </>
      )}
      {qr && <CloudQr code={qr} onClose={() => {
            setQr(null);
            setReload((n) => n + 1);
          }} />}
      {scanning && <BarcodeScanner qr title="Dükkân kodunu okutun" once onClose={() => setScanning(false)} onScan={onScan} />}
      {shopChoice && (
        <Modal visible animationType="slide" onRequestClose={closeShopPicker}>
          <ScrollView
            style={{ flex: 1, backgroundColor: c.ground }}
            contentContainerStyle={{
              padding: space.s5,
              paddingTop: insets.top + space.s5,
              paddingBottom: insets.bottom + space.s5,
              gap: space.s4,
            }}
          >
            <Text style={[type.title, { color: c.ink }]} accessibilityRole="header">
              Dükkân seçin
            </Text>
            <Text style={[type.body, { color: c.ink2 }]}>
              Bu Google hesabı birden fazla dükkâna bağlı. Hangisine gireceğinizi seçin.
            </Text>
            {shopChoice.map((s) => (
              <Plate key={s.id} tone="quiet" style={{ padding: space.s4, paddingHorizontal: space.s5, gap: space.s3 }}>
                <View style={{ gap: space.s1 }}>
                  <Text style={[type.bodyStrong, { color: c.ink }]}>Dükkân {s.id.slice(0, 8)}</Text>
                  <Text style={[type.body, { color: c.ink3 }]}>
                    {s.devices} telefon · {relativeTime(s.createdAt)}
                  </Text>
                </View>
                <Btn label="Bu dükkâna gir" big disabled={busy} onPress={() => void pickShop(s.id)} />
              </Plate>
            ))}
            <Btn label="Vazgeç" variant="outline" big disabled={busy} onPress={closeShopPicker} />
          </ScrollView>
        </Modal>
      )}
    </Screen>
  );
}
