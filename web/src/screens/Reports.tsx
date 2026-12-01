import { signal } from '@preact/signals';
import { ChevronLeft, ChevronRight, FileSpreadsheet } from 'lucide-preact';
import { Empty, ICON, Section, Seg, toast } from '../components/ui';
import { entriesToCsv, shareOrDownload } from '../lib/backup';
import { MONTHS, MONTHS_SHORT, monthRange } from '../lib/dates';
import { byCategory, kdvSummary, periodTotals, yearSeries, type CategorySlice } from '../lib/ledger';
import { formatTL } from '../lib/money';
import { categoryById, entries, partyById, today } from '../lib/store';

type Mode = 'ay' | 'yil';
const mode = signal<Mode>('ay');
const cursor = signal<{ y: number; m: number } | null>(null);

function Bars(props: { slices: CategorySlice[]; total: number; tone: 'red' | 'green' }) {
  // One scale for the whole list: the largest slice fills the track.
  const max = Math.max(1, ...props.slices.map((s) => s.total));
  return (
    <div class="plate plate--quiet bars">
      {props.slices.map((s) => {
        const pct = props.total ? Math.round((s.total / props.total) * 100) : 0;
        return (
          <div key={s.categoryId ?? 'none'}>
            <div class="bar__head">
              <span class="bar__name">{s.name}</span>
              <span class="bar__value">
                {formatTL(s.total)} <span class="note">%{pct}</span>
              </span>
            </div>
            <div class="bar__track" aria-hidden="true">
              <div class={`bar__fill bar__fill--${props.tone}`} style={{ width: `${(s.total / max) * 100}%` }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function Reports() {
  const [ty, tm] = today.value.split('-').map(Number);
  const cur = cursor.value ?? { y: ty, m: tm - 1 };
  const isMonth = mode.value === 'ay';
  const [from, to] = isMonth ? monthRange(cur.y, cur.m) : [`${cur.y}-01-01`, `${cur.y}-12-31`];
  const all = entries.value;
  const totals = periodTotals(all, from, to);
  const cats = [...categoryById.value.values()];
  const expenseSlices = byCategory(all, cats, from, to, 'gider');
  const incomeSlices = byCategory(all, cats, from, to, 'gelir');
  const kdv = kdvSummary(all, from, to);
  const series = yearSeries(all, cur.y);
  const yearMax = Math.max(1, ...series.flatMap((p) => [p.income, p.expense]));
  const label = isMonth ? `${MONTHS[cur.m]} ${cur.y}` : String(cur.y);
  const atPresent = isMonth ? cur.y === ty && cur.m === tm - 1 : cur.y === ty;

  const step = (d: number) => {
    if (isMonth) {
      const n = cur.m + d;
      cursor.value = { y: cur.y + Math.floor(n / 12), m: ((n % 12) + 12) % 12 };
    } else {
      cursor.value = { y: cur.y + d, m: cur.m };
    }
  };

  const exportCsv = async () => {
    const list = all.filter((e) => e.date >= from && e.date <= to);
    const csv = entriesToCsv(list, partyById.value, categoryById.value);
    const name = `kara-kapli-${isMonth ? `${cur.y}-${String(cur.m + 1).padStart(2, '0')}` : cur.y}.csv`;
    const r = await shareOrDownload(new File([csv], name, { type: 'text/csv' }));
    if (r !== 'cancelled') toast(r === 'shared' ? 'Dosya paylaşıldı.' : 'Dosya indirildi.');
  };

  return (
    <>
      <header class="topbar on-cobalt">
        <h1 class="topbar__title">Raporlar</h1>
      </header>
      <div class="page">
        <div class="section">
          <Seg
            name="rmode"
            label="Rapor türü"
            value={mode.value}
            onChange={(v) => (mode.value = v)}
            options={[
              { value: 'ay', label: 'Aylık' },
              { value: 'yil', label: 'Yıllık' },
            ]}
          />
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 'var(--s2)' }}>
            <button type="button" class="iconbtn iconbtn--light" aria-label="Önceki" onClick={() => step(-1)}>
              <ChevronLeft {...ICON} size={28} aria-hidden="true" />
            </button>
            <h2 class="section__title" style={{ color: 'var(--ink)', fontSize: '1.444rem' }} aria-live="polite">
              {label}
            </h2>
            <button type="button" class="iconbtn iconbtn--light" aria-label="Sonraki" onClick={() => step(1)} disabled={atPresent} style={{ opacity: atPresent ? 0.35 : 1 }}>
              <ChevronRight {...ICON} size={28} aria-hidden="true" />
            </button>
          </div>
        </div>

        {totals.count === 0 ? (
          <Empty title={`${label} için kayıt yok`}>Ok tuşlarıyla başka bir {isMonth ? 'aya' : 'yıla'} bakın.</Empty>
        ) : (
          <>
            <div class="plate board" role="group" aria-label={`${label} özeti`}>
              <div class="board__rows">
                <div class="board__row">
                  <span class="board__label">Satış ve gelirler</span>
                  <span class="board__value amt--in">{formatTL(totals.income)}</span>
                </div>
                <div class="board__row">
                  <span class="board__label">Giderler ve alışlar</span>
                  <span class="board__value amt--out">−{formatTL(totals.expense)}</span>
                </div>
                <div class="board__row board__total">
                  <span class="board__label">{totals.net >= 0 ? 'Kâr' : 'Zarar'}</span>
                  <span class={`board__value ${totals.net >= 0 ? 'amt--in' : 'amt--out'}`}>
                    {totals.net < 0 ? '−' : ''}
                    {formatTL(Math.abs(totals.net))}
                  </span>
                </div>
              </div>
            </div>
            <p class="note" style={{ padding: '0 var(--s1)' }}>
              Veresiye satışlar satışa, vadeli alışlar gidere sayılır. Kasaya giren: {formatTL(totals.kasaIn)}, kasadan çıkan:{' '}
              {formatTL(totals.kasaOut)}.
            </p>

            {!isMonth && (
              <Section id="aylar" title="Aylar">
                <div class="legend-keys">
                  <span>
                    <i style={{ background: 'var(--green)' }} /> Satış
                  </span>
                  <span>
                    <i style={{ background: 'var(--red)' }} /> Gider
                  </span>
                  <span>Sağda: kâr / zarar</span>
                </div>
                <div class="plate plate--quiet months">
                  {series.map((p) => {
                    const net = p.income - p.expense;
                    const empty = p.income === 0 && p.expense === 0;
                    return (
                      <button
                        type="button"
                        class="month"
                        key={p.month0}
                        onClick={() => {
                          cursor.value = { y: cur.y, m: p.month0 };
                          mode.value = 'ay';
                        }}
                        aria-label={`${MONTHS[p.month0]}: satış ${formatTL(p.income)}, gider ${formatTL(p.expense)}`}
                      >
                        <span class="month__name">{MONTHS_SHORT[p.month0]}</span>
                        <span class="month__bars" aria-hidden="true">
                          <span class="bar__track" style={{ display: 'block' }}>
                            <span class="bar__fill bar__fill--green" style={{ display: 'block', width: `${(p.income / yearMax) * 100}%` }} />
                          </span>
                          <span class="bar__track" style={{ display: 'block' }}>
                            <span class="bar__fill bar__fill--red" style={{ display: 'block', width: `${(p.expense / yearMax) * 100}%` }} />
                          </span>
                        </span>
                        <span class={`month__net ${empty ? 'note' : net >= 0 ? 'amt--in' : 'amt--out'}`}>
                          {empty ? '—' : `${net < 0 ? '−' : '+'}${formatTL(Math.abs(net))}`}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </Section>
            )}

            {expenseSlices.length > 0 && (
              <Section id="gider" title="Para nereye gitti?">
                <Bars slices={expenseSlices} total={totals.expense} tone="red" />
              </Section>
            )}
            {incomeSlices.length > 0 && (
              <Section id="gelir" title="Para nereden geldi?">
                <Bars slices={incomeSlices} total={totals.income} tone="green" />
              </Section>
            )}

            {kdv.tracked > 0 && (
              <Section id="kdv" title="KDV">
                <div class="plate board">
                  <div class="board__rows">
                    <div class="board__row">
                      <span class="board__label">Satışlardaki KDV</span>
                      <span class="board__value">{formatTL(kdv.sales)}</span>
                    </div>
                    <div class="board__row">
                      <span class="board__label">Alışlardaki KDV</span>
                      <span class="board__value">−{formatTL(kdv.purchases)}</span>
                    </div>
                    <div class="board__row board__total">
                      <span class="board__label">{kdv.payable >= 0 ? 'Ödenecek KDV' : 'Devreden KDV'}</span>
                      <span class="board__value">{formatTL(Math.abs(kdv.payable))}</span>
                    </div>
                  </div>
                </div>
                <p class="note" style={{ padding: '0 var(--s1)' }}>
                  Yalnızca KDV oranı seçilmiş {kdv.tracked} kayıttan hesaplandı. Beyanname için muhasebecinize danışın.
                </p>
              </Section>
            )}

            <button type="button" class="btn btn--secondary btn--block" onClick={exportCsv}>
              <FileSpreadsheet {...ICON} aria-hidden="true" /> {label} hareketlerini Excel’e aktar
            </button>
          </>
        )}
      </div>
    </>
  );
}
