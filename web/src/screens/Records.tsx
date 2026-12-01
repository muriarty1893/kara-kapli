import { signal } from '@preact/signals';
import { useMemo } from 'preact/hooks';
import { List } from 'lucide-preact';
import { EntryRow, entrySub, entryTitle } from '../components/rows';
import { Chips, Empty, ICON, Link, SearchBox, Seg } from '../components/ui';
import { formatDayHeading, monthRange, weekRange } from '../lib/dates';
import { kasaEffect, periodTotals, entryTone } from '../lib/ledger';
import { formatTL } from '../lib/money';
import { entries, today } from '../lib/store';
import type { Entry } from '../lib/types';

type Period = 'bugun' | 'hafta' | 'ay' | 'tumu';
type Kind = 'hepsi' | 'in' | 'out' | 'credit';

// Kept outside the component so the filter survives opening a record and coming back.
const period = signal<Period>('ay');
const kind = signal<Kind>('hepsi');
const query = signal('');

const PAGE = 150;

export function Records() {
  const t = today.value;
  const [from, to] = useMemo((): [string, string] => {
    if (period.value === 'bugun') return [t, t];
    if (period.value === 'hafta') return weekRange(t);
    if (period.value === 'ay') {
      const [y, m] = t.split('-').map(Number);
      return monthRange(y, m - 1);
    }
    return ['0000-01-01', '9999-12-31'];
  }, [period.value, t]);

  const needle = query.value.trim().toLocaleLowerCase('tr-TR');
  const filtered = useMemo(() => {
    return entries.value
      .filter((e) => e.date >= from && e.date <= to)
      .filter((e) => kind.value === 'hepsi' || entryTone(e) === kind.value)
      .filter((e) => {
        if (!needle) return true;
        const hay = `${entryTitle(e)} ${entrySub(e)} ${e.amount / 100}`.toLocaleLowerCase('tr-TR');
        return hay.includes(needle);
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  }, [entries.value, from, to, kind.value, needle]);

  const totals = periodTotals(filtered, from, to);
  const shown = filtered.slice(0, PAGE);
  const groups: [string, Entry[]][] = [];
  for (const e of shown) {
    const last = groups[groups.length - 1];
    if (last && last[0] === e.date) last[1].push(e);
    else groups.push([e.date, [e]]);
  }

  return (
    <>
      <header class="topbar on-cobalt">
        <h1 class="topbar__title">Hareketler</h1>
      </header>
      <div class="page">
        <div class="section">
          <Seg
            name="period"
            label="Dönem"
            value={period.value}
            onChange={(v) => (period.value = v)}
            options={[
              { value: 'bugun', label: 'Bugün' },
              { value: 'hafta', label: 'Hafta' },
              { value: 'ay', label: 'Bu ay' },
              { value: 'tumu', label: 'Tümü' },
            ]}
          />
          <Chips
            name="kind"
            label="Tür"
            value={kind.value}
            onChange={(v) => (kind.value = v)}
            options={[
              { value: 'hepsi', label: 'Hepsi' },
              { value: 'in', label: 'Giren' },
              { value: 'out', label: 'Çıkan' },
              { value: 'credit', label: 'Veresiye / vadeli' },
            ]}
          />
          <SearchBox value={query.value} onInput={(v) => (query.value = v)} placeholder="Kişi, not, kategori ara" label="Hareketlerde ara" />
        </div>

        {filtered.length > 0 && (
          <div class="strip" aria-label="Dönem toplamı">
            <div class="strip__cell">
              <div class="strip__label">Kasaya giren</div>
              <div class="strip__value amt--in">+{formatTL(totals.kasaIn)}</div>
            </div>
            <div class="strip__cell">
              <div class="strip__label">Kasadan çıkan</div>
              <div class="strip__value amt--out">−{formatTL(totals.kasaOut)}</div>
            </div>
          </div>
        )}

        {filtered.length === 0 ? (
          <Empty
            icon={<List {...ICON} size={36} aria-hidden="true" />}
            title={needle ? 'Aramaya uyan kayıt yok' : 'Bu dönemde kayıt yok'}
            action={
              !needle && (
                <Link to="/ekle" class="btn btn--primary">
                  Kayıt ekle
                </Link>
              )
            }
          >
            {needle ? 'Başka bir kelime deneyin ya da dönemi “Tümü” yapın.' : 'Yukarıdan dönemi değiştirin ya da yeni bir kayıt ekleyin.'}
          </Empty>
        ) : (
          <div>
            {groups.map(([date, list]) => {
              const dayNet = list.reduce((s, e) => s + (e.deletedAt ? 0 : kasaEffect(e)), 0);
              return (
                <section class="daygroup" key={date} aria-label={formatDayHeading(date, t)}>
                  <div class="dayhead">
                    <h2 class="dayhead__date">{formatDayHeading(date, t)}</h2>
                    {dayNet !== 0 && (
                      <span class="dayhead__sum">
                        Kasa {dayNet > 0 ? '+' : '−'}
                        {formatTL(Math.abs(dayNet))}
                      </span>
                    )}
                  </div>
                  <ul class="list">
                    {list.map((e) => (
                      <EntryRow key={e.id} entry={e} />
                    ))}
                  </ul>
                </section>
              );
            })}
            {filtered.length > PAGE && (
              <p class="note" style={{ textAlign: 'center', marginTop: 'var(--s4)' }}>
                En yeni {PAGE} kayıt gösteriliyor. Daha eskisi için dönemi daraltın ya da arayın.
              </p>
            )}
          </div>
        )}
      </div>
    </>
  );
}
