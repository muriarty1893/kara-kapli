import { router, useLocalSearchParams } from 'expo-router';
import { memo, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { balanceSentence } from '../../lib/ledger';
import { formatTL } from '../../lib/money';
import { useLedger } from '../../lib/store';
import type { Party, PartyKind } from '../../lib/types';
import { Btn, Empty, List, PersonDisc, Plate, Row, SearchBox, Seg, TopBar } from '../../ui/components';
import { Fab, Screen, useGrowingLimit } from '../../ui/shell';
import { space, useTheme } from '../../ui/theme';

type KindFilter = PartyKind | 'hepsi';
type OpenFilter = 'herkes' | 'borclu';
let lastKind: KindFilter = 'musteri';
let lastOpen: OpenFilter = 'herkes';

/** Memoised: changing a filter re-draws only rows that come or go. */
const PartyRow = memo(function PartyRow({ party: p, balance: b }: { party: Party; balance: number }) {
  const { c, type } = useTheme();
  const s = balanceSentence(b);
  return (
    <Row
      onPress={() => router.push(`/kisiler/${p.id}`)}
      leading={<PersonDisc name={p.name} />}
      title={p.name}
      sub={p.phone || (p.kind === 'musteri' ? 'Müşteri' : 'Toptancı')}
      trailing={
        <>
          <Text style={[type.amount, { color: s.tone === 'alacak' ? c.green : s.tone === 'borc' ? c.red : c.ink3, fontVariant: ['tabular-nums'] }]}>
            {b === 0 ? '—' : formatTL(Math.abs(b))}
          </Text>
          <Text style={[type.bodySmall, { color: c.ink3 }]}>{s.short}</Text>
        </>
      }
    />
  );
});

export default function Parties() {
  const L = useLedger();
  const { c, type } = useTheme();
  const { sira } = useLocalSearchParams<{ sira?: string }>();
  const [kind, setKindState] = useState<KindFilter>(sira === 'borc' ? 'tedarikci' : sira === 'alacak' ? 'musteri' : lastKind);
  const setKind = (k: KindFilter) => setKindState((lastKind = k));
  const [openOnly, setOpenState] = useState<OpenFilter>(sira ? 'borclu' : lastOpen);
  const setOpen = (o: OpenFilter) => setOpenState((lastOpen = o));
  const show = (k: KindFilter) => {
    setKind(k);
    setOpen('borclu');
  };
  // The tab stays mounted, so a later "Bütün borçlular" link from Ana sayfa arrives as a new
  // parameter. Apply it, then clear it so the same link works again next time.
  const [seenSira, setSeenSira] = useState(sira);
  if (sira !== seenSira) {
    setSeenSira(sira);
    if (sira) {
      setKindState(sira === 'borc' ? 'tedarikci' : 'musteri');
      setOpenState('borclu');
    }
  }
  useEffect(() => {
    if (sira) router.setParams({ sira: undefined });
  }, [sira]);
  const [q, setQ] = useState('');
  // Typing stays instant; the list follows a moment later.
  const needle = useDeferredValue(q.trim().toLocaleLowerCase('tr-TR'));
  // The buttons light up at once; the list follows a moment later.
  const shownKind = useDeferredValue(kind);
  const shownOpen = useDeferredValue(openOnly);
  const list = useMemo(
    () =>
      L.activeParties
        .filter((p) => shownKind === 'hepsi' || p.kind === shownKind)
        .filter((p) => shownOpen === 'herkes' || (L.balances.get(p.id) ?? 0) !== 0)
        .filter((p) => !needle || p.name.toLocaleLowerCase('tr-TR').includes(needle) || (p.address ?? '').toLocaleLowerCase('tr-TR').includes(needle) || p.phone.replace(/\s/g, '').includes(needle.replace(/\s/g, '')))
        // whoever has an open balance comes first, largest first
        .sort((a, b) => Math.abs(L.balances.get(b.id) ?? 0) - Math.abs(L.balances.get(a.id) ?? 0) || a.name.localeCompare(b.name, 'tr')),
    [L.activeParties, shownKind, needle, L.balances, shownOpen],
  );
  const shown = useGrowingLimit(list.length);
  const newKind = kind === 'tedarikci' ? 'tedarikci' : 'musteri';

  return (
    <Screen
      header={<TopBar title="Müşteriler ve toptancılar" />}
      nav="/kisiler"
      fab={<Fab label="Kişi ekle" icon="account-plus-outline" onPress={() => router.push(`/kisiler/form?tur=${newKind}`)} />}
    >
      <View style={{ flexDirection: 'row', gap: space.s3 }}>
        <Pressable
          style={{ flex: 1 }}
          onPress={() => show('musteri')}
          accessibilityRole="button"
          accessibilityLabel={`Size borçlu olanlar: ${L.owed.alacakCount} kişi, ${formatTL(L.owed.alacak)}. Listele.`}
        >
          <Plate tone="quiet" keyline={kind === 'musteri' && openOnly === 'borclu' ? c.green : undefined} style={{ padding: space.s4 }}>
            <Text style={[type.bodySmall, { color: c.ink2, fontFamily: 'Barlow_600SemiBold' }]}>Size borçlu</Text>
            <Text style={[type.titleMedium, { color: c.green, fontVariant: ['tabular-nums'] }]}>{formatTL(L.owed.alacak)}</Text>
            <Text style={[type.bodySmall, { color: c.ink3 }]}>{L.owed.alacakCount} kişi</Text>
          </Plate>
        </Pressable>
        <Pressable
          style={{ flex: 1 }}
          onPress={() => show('tedarikci')}
          accessibilityRole="button"
          accessibilityLabel={`Sizin borçlarınız: ${L.owed.borcCount} kişiye, ${formatTL(L.owed.borc)}. Listele.`}
        >
          <Plate tone="quiet" keyline={kind === 'tedarikci' && openOnly === 'borclu' ? c.red : undefined} style={{ padding: space.s4 }}>
            <Text style={[type.bodySmall, { color: c.ink2, fontFamily: 'Barlow_600SemiBold' }]}>Sizin borcunuz</Text>
            <Text style={[type.titleMedium, { color: c.red, fontVariant: ['tabular-nums'] }]}>{formatTL(L.owed.borc)}</Text>
            <Text style={[type.bodySmall, { color: c.ink3 }]}>{L.owed.borcCount} kişiye</Text>
          </Plate>
        </Pressable>
      </View>

      <View style={{ gap: space.s3 }}>
        <Seg compact
          label="Kişi türü"
          value={kind}
          onChange={setKind}
          options={[
            { value: 'musteri', label: 'Müşteriler' },
            { value: 'tedarikci', label: 'Toptancılar' },
            { value: 'hepsi', label: 'Hepsi' },
          ]}
        />
        <Seg compact
          label="Bakiye"
          value={openOnly}
          onChange={setOpen}
          options={[
            { value: 'herkes', label: 'Herkes' },
            { value: 'borclu', label: 'Hesabı açık olanlar' },
          ]}
        />
        {L.activeParties.length > 5 && <SearchBox value={q} onChange={setQ} placeholder="İsim ya da telefon ara" />}
      </View>

      {list.length === 0 ? (
        <Empty
          icon="account-group-outline"
          title={needle ? 'Bu isimde kimse yok' : openOnly === 'borclu' ? 'Hesabı açık kimse yok' : kind === 'tedarikci' ? 'Henüz toptancı yok' : 'Henüz müşteri yok'}
          body="Veresiye verdiğiniz müşterileri ve vadeli aldığınız toptancıları buraya ekleyin. Kimin ne kadar borcu olduğunu uygulama tutar."
          action={<Btn label="Kişi ekle" onPress={() => router.push(`/kisiler/form?tur=${newKind}`)} />}
        />
      ) : (
        <List>
          {list.slice(0, shown).map((p) => (
            <PartyRow key={p.id} party={p} balance={L.balances.get(p.id) ?? 0} />
          ))}
        </List>
      )}
    </Screen>
  );
}
