import { useState } from 'react';
import { View } from 'react-native';
import { removeCategory, saveCategory, useLedger } from '../../lib/store';
import type { CategoryKind } from '../../lib/types';
import { Btn, Field, IconBtn, Input, List, Row, Seg, TopBar } from '../../ui/components';
import { confirmDialog, toast } from '../../ui/feedback';
import { Screen } from '../../ui/shell';
import { space, useTheme } from '../../ui/theme';

export default function Categories() {
  const L = useLedger();
  const { c } = useTheme();
  const [kind, setKind] = useState<CategoryKind>('gider');
  const [newName, setNewName] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const list = L.activeCategories.filter((x) => x.kind === kind);

  return (
    <Screen header={<TopBar title="Kategoriler" back />}>
      <Seg
        label="Kategori türü"
        value={kind}
        onChange={setKind}
        options={[
          { value: 'gider', label: 'Gider' },
          { value: 'gelir', label: 'Gelir' },
        ]}
      />
      <List>
        {list.map((cat) =>
          editing === cat.id ? (
            <View key={cat.id} style={{ flexDirection: 'row', gap: space.s2, paddingVertical: space.s3 }}>
              <Input style={{ flex: 1 }} value={editName} onChangeText={setEditName} autoFocus accessibilityLabel="Kategori adı" />
              <Btn
                label="Tamam"
                variant="outline"
                onPress={async () => {
                  if (editName.trim().length < 2) return;
                  await saveCategory(editName.trim(), cat.kind, cat.id);
                  setEditing(null);
                  toast('Kategori değişti.');
                }}
              />
            </View>
          ) : (
            <Row
              key={cat.id}
              title={cat.name}
              trailing={
                <View style={{ flexDirection: 'row' }}>
                  <IconBtn icon="pencil-outline" label={`${cat.name} adını değiştir`} color={c.cobaltInk} rippleLight onPress={() => (setEditing(cat.id), setEditName(cat.name))} />
                  <IconBtn
                    icon="trash-can-outline"
                    label={`${cat.name} kategorisini kaldır`}
                    color={c.red}
                    rippleLight
                    onPress={async () => {
                      const ok = await confirmDialog({
                        title: `“${cat.name}” kaldırılsın mı?`,
                        body: 'Eski kayıtlar bu adla görünmeye devam eder; yeni kayıtlarda seçilemez.',
                        confirm: 'Kaldır',
                        danger: true,
                      });
                      if (ok) await removeCategory(cat.id);
                    }}
                  />
                </View>
              }
            />
          ),
        )}
      </List>
      <Field label={`Yeni ${kind === 'gider' ? 'gider' : 'gelir'} kategorisi`}>
        <View style={{ flexDirection: 'row', gap: space.s2 }}>
          <Input style={{ flex: 1 }} value={newName} onChangeText={setNewName} placeholder={kind === 'gider' ? 'Örn. Kırtasiye' : 'Örn. Kira geliri'} accessibilityLabel="Yeni kategori adı" />
          <Btn
            label="Ekle"
            variant="outline"
            disabled={newName.trim().length < 2}
            onPress={async () => {
              await saveCategory(newName.trim(), kind);
              setNewName('');
              toast('Kategori eklendi.');
            }}
          />
        </View>
      </Field>
    </Screen>
  );
}
