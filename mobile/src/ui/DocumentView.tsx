import type { ComponentRef, ReactNode, Ref } from 'react';
import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { formatDateNumeric } from '../lib/dates';
import {
  balanceCell,
  catalogNote,
  closingSentence,
  docTL,
  issuedText,
  NOT_A_TAX_DOCUMENT,
  periodText,
  receiptBalanceText,
  type CatalogDoc,
  type ReceiptDoc,
  type StatementDoc,
} from '../lib/documents';
import { IconBtn } from './components';
import { font } from './theme';

/*
 * The statement and receipt drawn as a sheet of paper. This view is what the "Resim" option
 * captures, so it keeps fixed paper colours and ignores dark mode and the app's text size.
 */

const ink = '#15171c';
const ink2 = '#4a4f59';
const blue = '#1d3c8f';
const rule = '#d9dbe0';

function P(props: { children: ReactNode; style?: object; numberOfLines?: number }) {
  return (
    <Text allowFontScaling={false} numberOfLines={props.numberOfLines} style={[s.body, props.style]}>
      {props.children}
    </Text>
  );
}

function ShopHeader({ lines }: { lines: string[] }) {
  if (!lines.length) return null;
  const [name, ...rest] = lines;
  return (
    <View style={s.shop}>
      <P style={s.shopName}>{name}</P>
      {rest.map((l) => (
        <P key={l} style={s.small}>
          {l}
        </P>
      ))}
    </View>
  );
}

function Footer({ text }: { text: string }) {
  return (
    <View style={s.footer}>
      <P style={s.tiny}>{text}</P>
      <P style={s.tiny}>{NOT_A_TAX_DOCUMENT}</P>
    </View>
  );
}

/** The element the image is captured from. */
export type SheetRef = ComponentRef<typeof View>;

export function StatementView({ doc: d, ref }: { doc: StatementDoc; ref?: Ref<SheetRef> }) {
  return (
    <View ref={ref} collapsable={false} style={s.paper}>
      <ShopHeader lines={d.shop} />
      <P style={s.title}>HESAP EKSTRESİ</P>
      <P style={s.strong}>{d.partyName}</P>
      {d.partyAddress ? <P style={s.small}>{d.partyAddress}</P> : null}
      {d.partyPhone ? <P style={s.small}>Tel {d.partyPhone}</P> : null}
      <P style={[s.small, { marginTop: 2 }]}>Dönem: {periodText(d)}</P>

      <View style={s.rows}>
        {d.from && (
          <View style={s.row}>
            <P style={s.small}>{formatDateNumeric(d.from)} · Önceki dönemden devir</P>
            <P style={s.balance}>Bakiye {balanceCell(d.opening)}</P>
          </View>
        )}
        {d.lines.map((l, i) => (
          <View key={i} style={s.row}>
            <P>
              <P style={s.date}>{formatDateNumeric(l.date)}  </P>
              {l.text}
            </P>
            <View style={s.amounts}>
              <P style={[s.amount, { color: l.debit ? ink : ink2 }]}>{l.debit ? `Borç ${docTL(l.debit)}` : `Alacak ${docTL(l.credit)}`}</P>
              <P style={s.balance}>Bakiye {balanceCell(l.balance)}</P>
            </View>
          </View>
        ))}
        {d.lines.length === 0 && <P style={[s.small, { paddingVertical: 8 }]}>Bu dönemde hareket yok.</P>}
      </View>

      <View style={s.totals}>
        <P style={s.small}>Toplam borç {docTL(d.totalDebit)} · Toplam alacak {docTL(d.totalCredit)}</P>
      </View>
      <View style={s.box}>
        <P style={s.big}>Bakiye: {balanceCell(d.closing)}</P>
        <P>{closingSentence(d.closing)}</P>
      </View>
      <Footer text={`${issuedText(d.issuedAt)} · (B) borçlu, (A) alacaklı`} />
    </View>
  );
}

export function ReceiptView({ doc: d, ref }: { doc: ReceiptDoc; ref?: Ref<SheetRef> }) {
  return (
    <View ref={ref} collapsable={false} style={s.paper}>
      <ShopHeader lines={d.shop} />
      <P style={s.title}>{d.title}</P>
      <P style={s.small}>
        No {d.number} · Tarih {formatDateNumeric(d.date)}
      </P>
      {d.partyName ? <P style={[s.strong, { marginTop: 4 }]}>Sayın {d.partyName}</P> : null}

      {d.lines.length > 0 && (
        <View style={s.rows}>
          {d.lines.map((l, i) => (
            <View key={i} style={[s.row, s.itemRow]}>
              <View style={{ flex: 1 }}>
                <P>{l.name}</P>
                {l.qty ? (
                  <P style={s.small}>
                    {l.qty} × {docTL(l.unitPrice)}
                  </P>
                ) : null}
              </View>
              <P style={s.amount}>{docTL(l.total)}</P>
            </View>
          ))}
        </View>
      )}

      <View style={s.box}>
        <P style={s.big}>{docTL(d.total)}</P>
        <P style={s.small}>{d.totalWords}</P>
        {d.payment ? <P style={{ marginTop: 4 }}>{d.payment}</P> : null}
      </View>
      {d.note ? <P style={[s.small, { marginTop: 8 }]}>Not: {d.note}</P> : null}
      {d.balanceAfter !== null && d.balanceBefore !== null && (
        <View style={{ marginTop: 10, gap: 2 }}>
          <View style={s.itemRow}>
            <P style={[s.small, { flex: 1 }]}>Önceki bakiye</P>
            <P style={s.small}>{receiptBalanceText(d.balanceBefore)}</P>
          </View>
          <View style={s.itemRow}>
            <P style={[s.strong, { flex: 1 }]}>Bu işlemden sonra</P>
            <P style={s.strong}>{receiptBalanceText(d.balanceAfter)}</P>
          </View>
        </View>
      )}
      <Footer text={issuedText(d.issuedAt)} />
    </View>
  );
}

export function CatalogView({ doc: d, ref }: { doc: CatalogDoc; ref?: Ref<SheetRef> }) {
  return (
    <View ref={ref} collapsable={false} style={s.paper}>
      <ShopHeader lines={d.shop} />
      <P style={s.title}>FİYAT LİSTESİ</P>
      <P style={s.small}>
        {d.count} ürün · {catalogNote(d.issuedAt)}
      </P>
      {d.sections.map((sec, i) => (
        <View key={sec.group ?? i} style={{ marginTop: 10 }}>
          {sec.group ? <P style={s.group}>{sec.group}</P> : null}
          <View style={s.rows}>
            {sec.items.map((item, k) => (
              <View key={k} style={[s.row, s.itemRow]}>
                <P style={{ flex: 1 }}>{item.name}</P>
                <P style={s.amount}>
                  {docTL(item.price)}
                  <P style={s.small}> / {item.unit}</P>
                </P>
              </View>
            ))}
          </View>
        </View>
      ))}
      {d.count === 0 && <P style={[s.small, { paddingVertical: 8 }]}>Listede ürün yok.</P>}
      <View style={s.footer}>
        <P style={s.tiny}>{issuedText(d.issuedAt)}</P>
      </View>
    </View>
  );
}

/** Top-bar button that opens the receipt for a saved record. */
export function ReceiptBtn(props: { id: string; color: string }) {
  return <IconBtn icon="receipt-text-outline" label="Fiş" showLabel color={props.color} onPress={() => router.push(`/belge?tur=fis&kayit=${props.id}`)} />;
}

const s = StyleSheet.create({
  paper: { backgroundColor: '#ffffff', padding: 18, borderRadius: 4 },
  body: { fontFamily: font.regular, fontSize: 14, lineHeight: 19, color: ink },
  small: { fontFamily: font.regular, fontSize: 12.5, lineHeight: 17, color: ink2 },
  tiny: { fontFamily: font.regular, fontSize: 10.5, lineHeight: 14, color: ink2 },
  strong: { fontFamily: font.bold, fontSize: 15, lineHeight: 20, color: ink },
  title: { fontFamily: font.plateBold, fontSize: 19, lineHeight: 24, letterSpacing: 0.6, color: ink, marginBottom: 2 },
  big: { fontFamily: font.bold, fontSize: 21, lineHeight: 26, color: ink, fontVariant: ['tabular-nums'] },
  shop: { borderBottomWidth: 2, borderBottomColor: blue, paddingBottom: 8, marginBottom: 12 },
  group: { fontFamily: font.bold, fontSize: 15.5, lineHeight: 20, color: blue },
  shopName: { fontFamily: font.bold, fontSize: 18, lineHeight: 23, color: blue },
  date: { fontFamily: font.medium, fontSize: 12.5, color: ink2, fontVariant: ['tabular-nums'] },
  rows: { marginTop: 12, borderTopWidth: 1, borderTopColor: ink2 },
  row: { paddingVertical: 7, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: rule },
  itemRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  amounts: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 2, gap: 8 },
  amount: { fontFamily: font.semibold, fontSize: 14, lineHeight: 19, color: ink, fontVariant: ['tabular-nums'] },
  balance: { fontFamily: font.regular, fontSize: 13, lineHeight: 18, color: ink2, textAlign: 'right', fontVariant: ['tabular-nums'] },
  totals: { marginTop: 8, alignItems: 'flex-end' },
  box: { marginTop: 12, padding: 10, borderWidth: 1.5, borderColor: ink, borderRadius: 6 },
  footer: { marginTop: 16, paddingTop: 6, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: rule, gap: 1 },
});
