import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { addProductGroup, removeCategory, removeProductGroup, renameProductGroup, saveCategory, useLedger } from '../../lib/store';
import { Btn, Field, IconBtn, Input, List, Row, Seg, TopBar } from '../../ui/components';
import { confirmDialog, toast } from '../../ui/feedback';
import { Screen } from '../../ui/shell';
import { space, useTheme } from '../../ui/theme';

type Kind = 'gider' | 'gelir' | 'grup';

/** One list for each kind: expense and income categories, and product groups (Boya, Vida…). */
export default function Categories() {
  const { tur } = useLocalSearchParams<{ tur?: string }>();
  const L = useLedger();
  const { c } = useTheme();
  const [kind, setKind] = useState<Kind>(tur === 'grup' || tur === 'gelir' ? tur : 'gider');
  const [newName, setNewName] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [editName, setEditName] = useState('');

  const items =
    kind === 'grup'
      ? L.productGroups.map((g) => {
          const n = L.activeProducts.filter((p) => p.group.trim() === g).length;
          return { key: g, name: g, sub: n ? `${n} ürün` : 'Henüz ürün yok' };
        })
      : L.activeCategories.filter((x) => x.kind === kind).map((x) => ({ key: x.id, name: x.name, sub: undefined as string | undefined }));

  const exists = (name: string) =>
    items.some((x) => x.name.toLocaleLowerCase('tr-TR') === name.trim().toLocaleLowerCase('tr-TR'));

  const rename = async (key: string, name: string) => {
    if (name.trim().length < 2) return;
    if (kind === 'grup') await renameProductGroup(key, name);
    else {
      const cat = L.activeCategories.find((x) => x.id === key)!;
      await saveCategory(name.trim(), cat.kind, cat.id);
    }
    setEditing(null);
    toast(kind === 'grup' ? 'Grup adı değişti; ürünleri de güncellendi.' : 'Kategori değişti.');
  };

  const remove = async (key: string, name: string, sub?: string) => {
    const ok = await confirmDialog({
      title: `“${name}” kaldırılsın mı?`,
      body:
        kind === 'grup'
          ? sub && sub !== 'Henüz ürün yok'
            ? `${sub} grupsuz kalır; ürünler silinmez.`
            : 'Grup listeden kalkar.'
          : 'Eski kayıtlar bu adla görünmeye devam eder; yeni kayıtlarda seçilemez.',
      confirm: 'Kaldır',
      danger: true,
    });
    if (!ok) return;
    if (kind === 'grup') await removeProductGroup(key);
    else await removeCategory(key);
    toast(`“${name}” kaldırıldı.`);
  };

  const add = async () => {
    const n = newName.trim();
    if (n.length < 2) return;
    if (exists(n)) {
      toast(`“${n}” zaten var.`);
      return;
    }
    if (kind === 'grup') await addProductGroup(n);
    else await saveCategory(n, kind);
    setNewName('');
    toast(kind === 'grup' ? 'Grup eklendi. Ürün eklerken seçebilirsiniz.' : 'Kategori eklendi.');
  };

  return (
    <Screen header={<TopBar title="Kategoriler" back />}>
      <Seg
        label="Kategori türü"
        value={kind}
        onChange={(k) => {
          setKind(k);
          setEditing(null);
          setNewName('');
        }}
        options={[
          { value: 'gider', label: 'Gider' },
          { value: 'gelir', label: 'Gelir' },
          { value: 'grup', label: 'Ürün grubu' },
        ]}
      />
      {/* Above the list, so the keyboard never covers it. */}
      <Field label={kind === 'grup' ? 'Yeni ürün grubu' : `Yeni ${kind} kategorisi`}>
        <View style={{ flexDirection: 'row', gap: space.s2 }}>
          <Input
            style={{ flex: 1 }}
            value={newName}
            onChangeText={setNewName}
            autoCapitalize="sentences"
            placeholder={kind === 'grup' ? 'Örn. Hırdavat' : kind === 'gider' ? 'Örn. Kırtasiye' : 'Örn. Kira geliri'}
            accessibilityLabel="Yeni ad"
          />
          <Btn label="Ekle" variant="outline" disabled={newName.trim().length < 2} onPress={() => void add()} />
        </View>
      </Field>
      <List>
        {items.map((it) =>
          editing === it.key ? (
            <View key={it.key} style={{ flexDirection: 'row', gap: space.s2, paddingVertical: space.s3 }}>
              <Input style={{ flex: 1 }} value={editName} onChangeText={setEditName} autoFocus accessibilityLabel="Yeni ad" />
              <Btn label="Tamam" variant="outline" onPress={() => void rename(it.key, editName)} />
            </View>
          ) : (
            <Row
              key={it.key}
              title={it.name}
              sub={it.sub}
              trailing={
                <View style={{ flexDirection: 'row' }}>
                  <IconBtn icon="pencil-outline" label={`${it.name} adını değiştir`} color={c.cobaltInk} rippleLight onPress={() => (setEditing(it.key), setEditName(it.name))} />
                  <IconBtn icon="trash-can-outline" label={`${it.name} kaldır`} color={c.red} rippleLight onPress={() => void remove(it.key, it.name, it.sub)} />
                </View>
              }
            />
          ),
        )}
      </List>
    </Screen>
  );
}
