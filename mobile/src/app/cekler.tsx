import { router } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { dueLevel } from '../lib/ledger';
import { formatTL } from '../lib/money';
import { useLedger } from '../lib/store';
import type { ChequeDirection } from '../lib/types';
import { Btn, Empty, List, Plate, Seg, StatusMark, TopBar } from '../ui/components';
import { ChequeRow } from '../ui/rows';
import { Fab, Screen } from '../ui/shell';
import { space, useTheme } from '../ui/theme';

let lastDir: ChequeDirection = 'alinan';

export default function Cheques() {
  const L = useLedger();
  const { c, type } = useTheme();
  const [dir, setDirState] = useState<ChequeDirection>(lastDir);
  const setDir = (d: ChequeDirection) => setDirState((lastDir = d));
  const [show, setShow] = useState<'bekleyen' | 'tumu'>('bekleyen');
  const all = L.cheques.filter((q) => q.deletedAt === null && q.direction === dir);
  const waiting = all.filter((q) => q.status === 'bekliyor');
  const list = (show === 'bekleyen' ? waiting : all)
    .slice()
    .sort((a, b) => (show === 'bekleyen' ? a.dueDate.localeCompare(b.dueDate) : b.dueDate.localeCompare(a.dueDate)));
  const late = waiting.filter((q) => dueLevel(q.dueDate, L.today) === 'gecti');
  const lookups = { partyById: L.partyById, categoryById: L.categoryById, accountById: L.accountById, today: L.today };

  return (
    <Screen header={<TopBar title="Çek ve senet" back />} fab={<Fab label="Çek / senet ekle" icon="plus" aboveNav={false} onPress={() => router.push('/cek/yeni')} />}>
      <Seg compact
        label="Yön"
        value={dir}
        onChange={setDir}
        options={[
          { value: 'alinan', label: 'Aldıklarım' },
          { value: 'verilen', label: 'Verdiklerim' },
        ]}
      />
      <View style={{ flexDirection: 'row', gap: space.s3 }}>
        <Plate tone="quiet" style={{ flex: 1, padding: space.s4 }}>
          <Text style={[type.bodySmall, { color: c.ink2, fontFamily: 'Barlow_600SemiBold' }]}>{dir === 'alinan' ? 'Tahsil edilecek' : 'Ödenecek'}</Text>
          <Text style={[type.titleMedium, { color: dir === 'alinan' ? c.green : c.red, fontVariant: ['tabular-nums'] }]}>
            {formatTL(waiting.reduce((s, q) => s + q.amount, 0))}
          </Text>
          <Text style={[type.bodySmall, { color: c.ink3 }]}>{waiting.length} adet bekliyor</Text>
        </Plate>
        <Plate tone="quiet" style={{ flex: 1, padding: space.s4 }}>
          <Text style={[type.bodySmall, { color: c.ink2, fontFamily: 'Barlow_600SemiBold' }]}>Vadesi geçen</Text>
          <Text style={[type.titleMedium, { color: late.length ? c.red : c.ink }]}>{late.length} adet</Text>
          <Text style={[type.bodySmall, { color: c.ink3 }]}>{late.length ? formatTL(late.reduce((s, q) => s + q.amount, 0)) : 'Geciken yok'}</Text>
        </Plate>
      </View>
      <Seg compact
        label="Göster"
        value={show}
        onChange={setShow}
        options={[
          { value: 'bekleyen', label: 'Bekleyenler' },
          { value: 'tumu', label: 'Hepsi' },
        ]}
      />
      {list.length === 0 ? (
        <Empty
          icon="checkbook"
          title={show === 'bekleyen' ? 'Bekleyen çek veya senet yok' : 'Kayıtlı çek veya senet yok'}
          body="Aldığınız ve verdiğiniz çek ve senetleri yazın; vadesi yaklaşınca ana sayfada sarı, geçince kırmızı görünür."
          action={<Btn label="Çek veya senet ekle" onPress={() => router.push('/cek/yeni')} />}
        />
      ) : (
        <List>
          {list.map((q) => (
            <ChequeRow key={q.id} cheque={q} l={lookups} />
          ))}
        </List>
      )}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s4, paddingHorizontal: space.s1 }} accessibilityLabel="İşaretlerin anlamı">
        {(
          [
            ['bekliyor', 'uzak', 'Bekliyor'],
            ['bekliyor', 'yakin', 'Yaklaştı'],
            ['bekliyor', 'gecti', 'Geçti'],
            ['odendi', undefined, 'Ödendi'],
          ] as const
        ).map(([st, lv, label]) => (
          <View key={label} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <StatusMark status={st} level={lv} />
            <Text style={[type.bodySmall, { color: c.ink2 }]}>{label}</Text>
          </View>
        ))}
      </View>
    </Screen>
  );
}
