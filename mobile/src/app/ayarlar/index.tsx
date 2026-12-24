import { router } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { makeBackup } from '../../lib/backup';
import { todayISO } from '../../lib/dates';
import { shareText } from '../../lib/files';
import { removeDemo, snapshot, updateSettings, useLedger, wipeEverything } from '../../lib/store';
import type { TextSize, ThemePref } from '../../lib/types';
import { cloudAvailable, useCloudStatus } from '../../lib/cloud';
import { Btn, Disc, Field, Icon, Input, List, Plate, Row, Section, Seg, TopBar } from '../../ui/components';
import { confirmDialog, toast } from '../../ui/feedback';
import { exportAllToExcel, exportProductsToExcel, importFromExcel, shareTemplate } from '../../ui/excelActions';
import { restoreFromPicker } from '../../ui/restore';
import { installUpdate, refreshUpdate, useAvailableUpdate } from '../../ui/UpdateBanner';
import { currentBuild, currentVersion } from '../../lib/update';
import { cloudStatusLines } from '../../lib/cloudStatus';
import { Screen } from '../../ui/shell';
import { OPENUI_READY_COUNT } from '../../ui/openui';
import { space, useTheme } from '../../ui/theme';

const DAY = 86_400_000;

export default function SettingsScreen() {
  const L = useLedger();
  const { c, type } = useTheme();
  const s = L.settings;
  const [name, setName] = useState(s.businessName);
  const up = useAvailableUpdate();
  const cloud = useCloudStatus();
  const days = s.lastBackupAt ? Math.floor((Date.now() - s.lastBackupAt) / DAY) : null;

  const backup = async () => {
    const data = makeBackup(snapshot(), s.businessName, s.shop);
    const ok = await shareText(`kara-kapli-yedek-${todayISO()}.json`, JSON.stringify(data), 'application/json', 'Yedeği gönder');
    if (!ok) {
      toast('Bu telefonda paylaşma açılamadı.');
      return;
    }
    await updateSettings({ lastBackupAt: Date.now() });
    toast('Yedek hazırlandı. Güvenli bir yere gönderdiğinizden emin olun.');
  };

  return (
    <Screen header={<TopBar title="Ayarlar" back />}>
      <Section title="Kullanıcı">
        <Field label="Adınız" hint="Ana sayfada “Merhaba” diye görünür.">
          <View style={{ flexDirection: 'row', gap: space.s2 }}>
            <Input style={{ flex: 1 }} value={name} onChangeText={setName} autoCapitalize="words" accessibilityLabel="Adınız" />
            <Btn
              label="Kaydet"
              variant="outline"
              disabled={name.trim() === s.businessName}
              onPress={async () => {
                await updateSettings({ businessName: name.trim() });
                toast('Adınız kaydedildi.');
              }}
            />
          </View>
        </Field>
      </Section>

      <Section title="Dükkân">
        <List>
          <Row
            onPress={() => router.push('/ayarlar/dukkan')}
            leading={<Disc icon="store-outline" tone="cobalt" />}
            title="Dükkân bilgileri"
            sub={s.shop.name || 'Ekstre ve fişlerin üstünde görünür'}
            chevron
          />
        </List>
      </Section>

      <Section title="Görünüm">
        <Field label="Yazı boyutu" hint="Telefonun kendi yazı boyutu ayarı da geçerlidir.">
          <Seg<TextSize>
            label="Yazı boyutu"
            value={s.textSize}
            onChange={(v) => updateSettings({ textSize: v })}
            options={[
              { value: 'buyuk', label: 'Büyük' },
              { value: 'cokbuyuk', label: 'Çok büyük' },
            ]}
          />
        </Field>
        <Field label="Renk">
          <Seg<ThemePref>
            label="Renk teması"
            value={s.theme}
            onChange={(v) => updateSettings({ theme: v })}
            options={[
              { value: 'sistem', label: 'Telefona göre' },
              { value: 'acik', label: 'Açık' },
              { value: 'koyu', label: 'Koyu' },
            ]}
          />
        </Field>
      </Section>

      <Section title="Tasarım laboratuvarı">
        <List>
          <Row
            onPress={() => router.push('/openui')}
            leading={<Disc icon="flask-outline" tone="cobalt" />}
            title="Canlı katalog"
            sub={`OpenUI fikirleri · ${OPENUI_READY_COUNT} canlı deneme`}
            chevron
          />
        </List>
      </Section>

      <Section title="Bulut yedek">
        <List>
          <Row
            onPress={() => router.push('/ayarlar/bulut')}
            leading={<Disc icon="cloud-outline" tone="cobalt" />}
            title="Bulut yedek"
            sub={cloudAvailable ? cloudStatusLines(cloud).join(' · ') || 'Kapalı' : 'Yakında'}
            chevron
          />
        </List>
      </Section>

      <Section title="Yedek">
        <Plate tone="quiet" style={{ padding: space.s4, paddingHorizontal: space.s5 }}>
          <Text style={[type.body, { color: c.ink2 }]}>
            Bulut yedek kapalıyken kayıtlar yalnızca bu telefonda durur. Telefon bozulur ya da değişirse yedek dosyasıyla geri gelir.{' '}
            <Text style={{ fontFamily: 'Barlow_600SemiBold', color: c.ink }}>
              {days === null ? 'Henüz yedek alınmadı.' : days === 0 ? 'Son yedek bugün alındı.' : `Son yedek ${days} gün önce alındı.`}
            </Text>
          </Text>
        </Plate>
        <View style={{ flexDirection: 'row', gap: space.s3, paddingHorizontal: space.s1 }}>
          <Icon name="google-drive" size={24} color={c.green} />
          <Text style={[type.body, { color: c.ink2, flex: 1 }]}>
            Telefonun Google yedeklemesi açıksa defter her gün kendiliğinden Google hesabınıza da yedeklenir. Yeni telefonda aynı Google hesabıyla Hesap
            Defteri’ni kurunca kayıtlar geri gelir. Açık olduğundan emin olmak için telefonun Ayarlar’ında “Yedekleme” bölümüne bakın.
          </Text>
        </View>
        <Btn label="Yedek al ve gönder" icon="content-save-outline" onPress={backup} />
        <Text style={[type.bodySmall, { color: c.ink3, paddingHorizontal: space.s1 }]}>
          Dosyayı WhatsApp’ta kendinize ya da bir yakınınıza gönderebilir, Google Drive’a kaydedebilirsiniz.
        </Text>
        <Btn label="Yedekten geri yükle" icon="backup-restore" variant="outline" onPress={() => void restoreFromPicker(true)} />
      </Section>

      <Section title="Yeni telefona geçiş">
        <Plate tone="quiet" style={{ padding: space.s4, paddingHorizontal: space.s5, gap: space.s2 }}>
          {[
            'Bu telefonda aşağıdaki düğmeye dokunun ve dosyayı kendinize gönderin (WhatsApp, Google Drive, e-posta ya da Bluetooth).',
            'Yeni telefona Hesap Defteri’ni kurun.',
            'İlk açılışta “Eski telefonumdan taşı” düğmesine dokunup bu dosyayı seçin.',
          ].map((t, i) => (
            <View key={i} style={{ flexDirection: 'row', gap: space.s3 }}>
              <Text style={[type.bodyStrong, { color: c.cobaltInk, width: 22 }]}>{i + 1}.</Text>
              <Text style={[type.body, { color: c.ink2, flex: 1 }]}>{t}</Text>
            </View>
          ))}
          <Text style={[type.bodySmall, { color: c.ink3 }]}>
            Hepsi tek dosyada gider: işlemler, müşteriler, bakiyeler, ürünler ve fiyatlar, çek ve senetler. Şifre kilidi yeni telefonda yeniden kurulur.
          </Text>
        </Plate>
        <Btn label="Taşıma dosyasını hazırla ve gönder" icon="cellphone-arrow-down" variant="outline" onPress={backup} />
      </Section>

      <Section title="Excel">
        <Btn label="Her şeyi Excel’e aktar" icon="file-excel-outline" variant="outline" onPress={() => void exportAllToExcel({ partyById: L.partyById, categoryById: L.categoryById, balances: L.balances, accountById: L.accountById })} />
        <Text style={[type.bodySmall, { color: c.ink3, paddingHorizontal: space.s1 }]}>Ürünler, müşteriler (bakiyeleriyle) ve bütün işlemler ayrı sayfalarda.</Text>
        <Btn label="Excel’den ürün ve müşteri yükle" icon="file-upload-outline" variant="outline" onPress={() => void importFromExcel()} />
        <Text style={[type.bodySmall, { color: c.ink3, paddingHorizontal: space.s1 }]}>
          Ürün sayfasında “Ürün adı” ve “Fiyat”, müşteri sayfasında “Adı” ve “Bakiye” sütunları olmalı. Var olan ürünlerin fiyatı güncellenir; defterdeki kişilere dokunulmaz.
        </Text>
        <View style={{ flexDirection: 'row', gap: space.s3 }}>
          <Btn label="Boş şablon" icon="file-document-outline" variant="text" style={{ flex: 1 }} onPress={() => void shareTemplate()} />
          <Btn label="Fiyat listesi" icon="tag-multiple-outline" variant="text" style={{ flex: 1 }} onPress={() => void exportProductsToExcel()} />
        </View>
      </Section>

      <Section title="Diğer">
        <List>
          <Row
            onPress={() => router.push('/ayarlar/sifre')}
            leading={<Disc icon="lock-outline" tone="cobalt" />}
            title="Şifre kilidi"
            sub={s.pinHash ? 'Açık: uygulama açılırken 4 haneli şifre sorar' : 'Kapalı'}
            chevron
          />
          <Row
            onPress={() => router.push('/ayarlar/hesaplar')}
            leading={<Disc icon="bank-outline" tone="cobalt" />}
            title="Banka hesapları"
            sub={L.activeAccounts.length > 0 ? `Kendi hesabınız + ${L.activeAccounts.length} hesap` : 'İkinci banka ya da bir yakınınızın hesabı'}
            chevron
          />
          <Row
            onPress={() => router.push('/ayarlar/kategoriler')}
            leading={<Disc icon="tag-multiple-outline" tone="cobalt" />}
            title="Kategoriler"
            sub="Gider, gelir ve ürün gruplarını ekleyin, düzenleyin"
            chevron
          />
          <Row onPress={() => router.push('/kdv')} leading={<Disc icon="calculator-variant-outline" tone="cobalt" />} title="KDV hesapla" sub="KDV dahil ya da hariç tutarı bulun" chevron />
        </List>
      </Section>

      <Section title="Silme">
        {L.hasDemo && (
          <Btn
            label="Örnek verileri sil"
            variant="outline"
            onPress={async () => {
              await removeDemo();
              toast('Örnek veriler silindi.');
            }}
          />
        )}
        <Btn
          label="Bütün verileri sil"
          icon="trash-can-outline"
          variant="danger"
          onPress={async () => {
            const ok = await confirmDialog({
              title: 'Bütün kayıtlar silinsin mi?',
              body: 'İşlemler, kişiler, ürünler, çek ve senetler, kategoriler ve şifre silinir. Bu geri alınamaz. Önce yedek almanızı öneririz.',
              confirm: 'Hepsini sil',
              danger: true,
              typeToConfirm: 'SİL',
            });
            if (!ok) return;
            try {
              await wipeEverything();
            } catch (err) {
              toast(err instanceof Error ? err.message : 'Silinemedi.', undefined, 8000);
            }
          }}
        />
      </Section>

      <Section title="Uygulama sürümü">
        <List>
          <Row
            onPress={() => void (up.update ? installUpdate(up.update) : refreshUpdate(true))}
            leading={<Disc icon="cellphone-arrow-down" tone="cobalt" />}
            title={up.update ? `Yeni sürüm hazır: ${up.update.version.replace(/^Sürüm\s*/, '')}` : 'Güncellemeleri denetle'}
            sub={`Şu anki: ${currentVersion()} (${currentBuild()})${up.progress !== null ? ` · indiriliyor %${Math.round(up.progress * 100)}` : ''}`}
            chevron
          />
        </List>
      </Section>

      <Text style={[type.bodySmall, { color: c.ink3, textAlign: 'center' }]}>
        Hesap Defteri · Kayıtlar bu telefonda saklanır. Bulut yedek açıksa internette de saklanır; kapalıyken internete yalnızca yeni sürüm olup olmadığına bakılır.
      </Text>
    </Screen>
  );
}
