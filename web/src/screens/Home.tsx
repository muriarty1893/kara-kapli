import { useState } from 'preact/hooks';
import { ChevronRight, Minus, Plus, ScrollText, Settings, Smartphone } from 'lucide-preact';
import { ChequeRow, EntryRow } from '../components/rows';
import { confirmDialog, Empty, ICON, Link, Section, StrikingAmount, toast } from '../components/ui';
import { formatDate, WEEKDAYS, fromISO } from '../lib/dates';
import { installEvent, isStandalone, promptInstall } from '../lib/install';
import { periodTotals, upcomingCheques } from '../lib/ledger';
import { formatTL } from '../lib/money';
import { go } from '../lib/router';
import { activeEntries, cheques, entries, hasDemo, kasa, owed, removeDemo, settings, today } from '../lib/store';

const DAY = 86_400_000;

export function Home() {
  const [striking, setStriking] = useState(false);
  const t = today.value;
  const k = kasa.value;
  const todays = entries.value
    .filter((e) => e.date === t)
    .sort((a, b) => b.createdAt - a.createdAt);
  const todayTotals = periodTotals(entries.value, t, t);
  const upcoming = upcomingCheques(cheques.value, t, 14);
  const waitingCount = cheques.value.filter((c) => c.deletedAt === null && c.status === 'bekliyor').length;
  const o = owed.value;
  const s = settings.value;
  const d = fromISO(t);
  const daysSinceBackup = s.lastBackupAt ? Math.floor((Date.now() - s.lastBackupAt) / DAY) : null;
  const needsBackup = activeEntries.value.length >= 10 && !hasDemo.value && (daysSinceBackup === null || daysSinceBackup >= 7);

  return (
    <>
      <header class="band on-cobalt">
        <div class="band__row">
          <div style={{ flex: 1, minWidth: 0 }}>
            <h1 class="band__name">{s.businessName || 'Dükkânım'}</h1>
            <p class="band__date">
              {WEEKDAYS[d.getDay()]}, {formatDate(t)}
            </p>
          </div>
          <Link to="/ayarlar" class="iconbtn">
            <Settings {...ICON} size={24} aria-hidden="true" />
            <span>Ayarlar</span>
          </Link>
        </div>

        <div
          class={`plate plate--cobalt plate--mounted till${striking ? ' is-striking' : ''}`}
          onAnimationEnd={() => setStriking(false)}
        >
          <span class="legend">Kasada</span>
          <span class={k.total < 0 ? 'till__amount till__amount--neg' : 'till__amount'} aria-live="polite">
            <StrikingAmount value={k.total} memoryKey="till" onStrike={() => setStriking(true)} />
          </span>
          <span class="till__split">
            <span>Nakit {formatTL(k.nakit)}</span>
            <span aria-hidden="true">·</span>
            <span>Banka {formatTL(k.banka)}</span>
          </span>
        </div>
      </header>

      <div class="page">
        {hasDemo.value && (
          <div class="banner" role="note">
            <p class="banner__text">Örnek verilerle bakıyorsunuz. Kendi kayıtlarınıza başlamadan önce silin.</p>
            <button
              class="btn btn--secondary"
              type="button"
              onClick={async () => {
                const ok = await confirmDialog({
                  title: 'Örnek veriler silinsin mi?',
                  body: 'Sadece örnek kayıtlar silinir. Sizin yazdığınız kayıtlar kalır.',
                  confirm: 'Örnekleri sil',
                  danger: true,
                });
                if (ok) {
                  await removeDemo();
                  toast('Örnek veriler silindi. Defteriniz hazır.');
                }
              }}
            >
              Örnekleri sil
            </button>
          </div>
        )}

        <div class="actions">
          <button type="button" class="btn btn--green action" onClick={() => go('/ekle/gelir')}>
            <span class="action__sign" aria-hidden="true">
              <Plus {...ICON} size={28} strokeWidth={2.75} />
            </span>
            Para girdi
          </button>
          <button type="button" class="btn btn--red action" onClick={() => go('/ekle/gider')}>
            <span class="action__sign" aria-hidden="true">
              <Minus {...ICON} size={28} strokeWidth={2.75} />
            </span>
            Para çıktı
          </button>
        </div>
        <Link to="/ekle" class="btn btn--secondary btn--block">
          Veresiye, tahsilat, çek, senet…
        </Link>

        {needsBackup && (
          <div class="banner" role="note">
            <p class="banner__text">
              {daysSinceBackup === null ? 'Henüz hiç yedek almadınız.' : `Son yedek ${daysSinceBackup} gün önce.`} Telefon bozulursa kayıtlar
              gider.
            </p>
            <Link to="/ayarlar" class="btn btn--secondary">
              Yedek al
            </Link>
          </div>
        )}

        <Section
          id="bugun"
          title="Bugün"
          aside={
            todays.length > 0 && (
              <>
                <span class="amt--in">+{formatTL(todayTotals.kasaIn)}</span>
                {' · '}
                <span class="amt--out">−{formatTL(todayTotals.kasaOut)}</span>
              </>
            )
          }
        >
          {todays.length === 0 ? (
            <Empty
              title="Bugün henüz kayıt yok"
              action={
                activeEntries.value.length === 0 && (
                  <Link to="/ekle/devir" class="btn btn--secondary">
                    Kasadaki parayı yaz
                  </Link>
                )
              }
            >
              {activeEntries.value.length === 0
                ? 'Önce şu an kasada ve bankada ne kadar para olduğunu yazın. Sonra satış yaptıkça yeşil, masraf yaptıkça kırmızı düğmeye dokunun.'
                : 'Satış yaptıkça yeşil “Para girdi” düğmesine, masraf yaptıkça kırmızıya dokunun.'}
            </Empty>
          ) : (
            <>
              <ul class="list">
                {todays.slice(0, 6).map((e) => (
                  <EntryRow key={e.id} entry={e} />
                ))}
              </ul>
              <Link to="/hareketler" class="more">
                Bütün hareketler <ChevronRight {...ICON} size={20} aria-hidden="true" />
              </Link>
            </>
          )}
        </Section>

        <Section id="vade" title="Vadesi gelenler" aside={waitingCount > 0 ? `${waitingCount} bekleyen` : undefined}>
          {upcoming.length === 0 ? (
            <ul class="list">
              <li>
                <Link to="/cekler" class="row">
                  <span class="disc disc--cobalt" aria-hidden="true">
                    <ScrollText {...ICON} size={22} />
                  </span>
                  <div class="row__main">
                    <div class="row__title">Çek ve senetler</div>
                    <div class="row__sub">
                      {waitingCount > 0 ? 'Önümüzdeki 14 günde vadesi gelen yok.' : 'Kayıtlı çek veya senet yok.'}
                    </div>
                  </div>
                  <ChevronRight {...ICON} size={20} class="row__chev" aria-hidden="true" />
                </Link>
              </li>
            </ul>
          ) : (
            <>
              <ul class="list">
                {upcoming.slice(0, 4).map((c) => (
                  <ChequeRow key={c.id} cheque={c} />
                ))}
              </ul>
              <Link to="/cekler" class="more">
                Bütün çek ve senetler <ChevronRight {...ICON} size={20} aria-hidden="true" />
              </Link>
            </>
          )}
        </Section>

        <Section id="cari" title="Alacak ve borç">
          <ul class="list">
            <li>
              <Link to="/kisiler?sira=alacak" class="row">
                <div class="row__main">
                  <div class="row__title">Size borçlu olanlar</div>
                  <div class="row__sub">{o.alacakCount > 0 ? `${o.alacakCount} kişi` : 'Kimsenin borcu yok'}</div>
                </div>
                <span class="amt amt--in">{formatTL(o.alacak)}</span>
                <ChevronRight {...ICON} size={20} class="row__chev" aria-hidden="true" />
              </Link>
            </li>
            <li>
              <Link to="/kisiler?sira=borc" class="row">
                <div class="row__main">
                  <div class="row__title">Sizin borçlarınız</div>
                  <div class="row__sub">{o.borcCount > 0 ? `${o.borcCount} kişiye` : 'Borcunuz yok'}</div>
                </div>
                <span class="amt amt--out">{formatTL(o.borc)}</span>
                <ChevronRight {...ICON} size={20} class="row__chev" aria-hidden="true" />
              </Link>
            </li>
          </ul>
        </Section>

        {installEvent.value && !isStandalone() && (
          <div class="banner" role="note">
            <Smartphone {...ICON} aria-hidden="true" />
            <p class="banner__text">Ana ekrana ekleyin, uygulama gibi açılsın.</p>
            <button
              class="btn btn--secondary"
              type="button"
              onClick={async () => {
                if (await promptInstall()) toast('Ana ekrana eklendi.');
              }}
            >
              Ekle
            </button>
          </div>
        )}
      </div>
    </>
  );
}
