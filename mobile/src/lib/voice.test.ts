import { describe, expect, it } from 'vitest';
import type { Party } from './types';
import { matchParties, parseSpoken, spokenAmount, spokenType } from './voice';

const party = (id: string, name: string, kind: Party['kind'] = 'musteri'): Party => ({ id, name, kind, phone: '', note: '', createdAt: 1, updatedAt: 1, deletedAt: null });
const people = [party('a', 'Ahmet Usta'), party('m', 'Mehmet Yılmaz'), party('m2', 'Mehmet Kaya'), party('t', 'Akdeniz Toptan', 'tedarikci'), party('s', 'Şükrü')];

describe('spoken amounts', () => {
  it.each([
    ['500 lira', 50000],
    ['1.250 TL', 125000],
    ['1250,50', 125050],
    ['12,5 lira', 1250],
    ['2 bin lira', 200000],
    ['beş yüz', 50000],
    ['bin iki yüz elli', 125000],
    ['iki bin beş yüz lira', 250000],
    ['yüz elli buçuk', 15050],
    ['ikiyüz', 20000],
    ['500tl', 50000],
    ['on bin', 1000000],
  ])('%s', (text, k) => expect(spokenAmount(text)).toBe(k));
  it('ignores "bir" as an article and text without numbers', () => {
    expect(spokenAmount('bir müşteri geldi')).toBeNull();
    expect(spokenAmount('Ahmet ödedi')).toBeNull();
  });
});

describe('people', () => {
  it('finds names with Turkish suffixes', () => {
    expect(matchParties("Ahmet'ten 500 lira", people).best).toBe('a');
    expect(matchParties('ahmete yaz', people).best).toBe('a');
    expect(matchParties("Şükrü'ye", people).best).toBe('s');
    expect(matchParties('akdeniz toptana ödedim', people).best).toBe('t');
  });
  it('asks when two people match equally', () => {
    const r = matchParties('Mehmetten 100 lira', people);
    expect(r.best).toBeNull();
    expect(r.candidates.sort()).toEqual(['m', 'm2']);
  });
  it('prefers the person whose full name was said', () => expect(matchParties('Mehmet Kaya 100 lira ödedi', people).best).toBe('m2'));
});

describe('what happened', () => {
  it.each([
    ['500 lira tahsilat', 'musteri', 'tahsilat'],
    ['ahmet 500 lira ödedi', 'musteri', 'tahsilat'],
    ['ahmetten para aldım', 'musteri', 'tahsilat'],
    ['akdenize 2000 ödedim', 'tedarikci', 'odeme'],
    ['akdenizden vadeli mal aldım', 'tedarikci', 'alis'],
    ['akdenizden mal aldım', 'tedarikci', 'alis'],
    ['mehmete 750 veresiye', 'musteri', 'veresiye'],
    ['ahmetin hesabına yaz', 'musteri', 'veresiye'],
    ['ahmete 300 liralık sattım', 'musteri', 'veresiye'],
    ['peşin 300 lira sattım', null, 'gelir'],
    ['kira 5000 lira', null, 'gider'],
  ] as const)('%s', (text, kind, type) => expect(spokenType(text, kind)).toBe(type));
  it('guesses from the person when no verb was understood', () => {
    expect(spokenType('ahmet 500', 'musteri')).toBe('tahsilat');
    expect(spokenType('500', null)).toBeNull();
  });
});

describe('whole sentence', () => {
  it('fills type, person and amount', () => {
    expect(parseSpoken("Ahmet'ten beş yüz lira tahsilat", people)).toEqual({ type: 'tahsilat', amount: 50000, partyId: 'a', candidates: ['a'] });
    expect(parseSpoken("Akdeniz Toptan'a 2.000 TL ödedim", people)).toMatchObject({ type: 'odeme', amount: 200000, partyId: 't' });
  });
  it('uses the kind shared by all candidates', () => expect(parseSpoken('Mehmetten 100 lira aldım', people)).toMatchObject({ type: 'tahsilat', partyId: null }));
});
