import { signal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { Banknote, ChevronLeft, HandCoins, Minus, NotebookPen, PackagePlus, Plus, Search, Wallet } from 'lucide-preact';
import { entryTone, type EntryTone } from '../lib/ledger';
import { amountToWordsTR, formatNumber, formatTL, parseAmount, toInputValue } from '../lib/money';
import { back, go } from '../lib/router';
import type { ChequeStatus, EntryType, Kurus } from '../lib/types';

export const ICON = { size: 24, strokeWidth: 2.25 } as const;

/* ── Navigation ─────────────────────────────────────────── */

/** In-app link that keeps the back stack honest. */
export function Link(props: {
  to: string;
  class?: string;
  children: ComponentChildren;
  'aria-label'?: string;
  'aria-current'?: 'page' | undefined;
}) {
  return (
    <a
      href={'#' + props.to}
      class={props.class}
      aria-label={props['aria-label']}
      aria-current={props['aria-current']}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey) return;
        e.preventDefault();
        go(props.to);
      }}
    >
      {props.children}
    </a>
  );
}

export function TopBar(props: { title: string; backTo?: string; end?: ComponentChildren }) {
  return (
    <header class="topbar on-cobalt">
      {props.backTo !== undefined && (
        <button class="iconbtn" type="button" onClick={() => back(props.backTo)}>
          <ChevronLeft {...ICON} size={28} aria-hidden="true" />
          <span>Geri</span>
        </button>
      )}
      <h1 class="topbar__title">{props.title}</h1>
      {props.end}
    </header>
  );
}

export function Section(props: { title: string; aside?: ComponentChildren; children: ComponentChildren; id?: string }) {
  const hid = props.id ? props.id + '-h' : undefined;
  return (
    <section class="section" aria-labelledby={hid}>
      <div class="section__head">
        <h2 class="section__title" id={hid}>
          {props.title}
        </h2>
        {props.aside && <div class="section__aside">{props.aside}</div>}
      </div>
      {props.children}
    </section>
  );
}

export function Empty(props: { icon?: ComponentChildren; title: string; children?: ComponentChildren; action?: ComponentChildren }) {
  return (
    <div class="empty">
      {props.icon && <div class="empty__icon">{props.icon}</div>}
      <p class="empty__title">{props.title}</p>
      {props.children && <p>{props.children}</p>}
      {props.action}
    </div>
  );
}

/* ── Money ──────────────────────────────────────────────── */

const TONE_WORD: Record<EntryTone, string> = { in: 'giren', out: 'çıkan', credit: '' };

/** An entry's amount: signed when it moved through the till, tagged when it is credit. */
export function EntryAmount(props: { type: EntryType; amount: Kurus; void?: boolean }) {
  const tone = entryTone(props);
  const cls = props.void ? 'amt amt--void' : `amt amt--${tone}`;
  const sign = tone === 'in' ? '+' : tone === 'out' ? '−' : '';
  return (
    <span>
      <span class={cls}>
        {sign}
        {formatTL(props.amount)}
      </span>
      <span class="sr-only"> {TONE_WORD[tone]}</span>
      {tone === 'credit' && !props.void && <span class="amt-tag">{props.type === 'veresiye' ? 'Veresiye' : 'Vadeli'}</span>}
    </span>
  );
}

const TYPE_ICON: Record<EntryType, typeof Plus> = {
  gelir: Plus,
  gider: Minus,
  veresiye: NotebookPen,
  tahsilat: HandCoins,
  alis: PackagePlus,
  odeme: Banknote,
  devir: Wallet,
};

export function TypeDisc(props: { type: EntryType; void?: boolean; size?: number }) {
  const Icon = TYPE_ICON[props.type];
  const tone = props.void ? 'void' : entryTone(props);
  return (
    <span class={`disc disc--${tone}`} aria-hidden="true">
      <Icon {...ICON} size={props.size ?? 22} />
    </span>
  );
}

export function Stamp(props: { large?: boolean }) {
  return <span class={props.large ? 'stamp stamp--lg' : 'stamp'}>İPTAL</span>;
}

export function StatusMark(props: { status: ChequeStatus; level?: 'gecti' | 'yakin' | 'uzak' }) {
  let cls = 'mark--wait';
  let label = 'Bekliyor';
  if (props.status === 'odendi') [cls, label] = ['mark--done', 'Ödendi'];
  else if (props.status === 'karsiliksiz') [cls, label] = ['mark--bounced', 'Karşılıksız'];
  else if (props.status === 'ciro') [cls, label] = ['mark--ciro', 'Ciro edildi'];
  else if (props.level === 'gecti') [cls, label] = ['mark--late', 'Vadesi geçti'];
  else if (props.level === 'yakin') [cls, label] = ['mark--soon', 'Vadesi yakın'];
  return <span class={`mark ${cls}`} role="img" aria-label={label} />;
}

/**
 * The till's figure. When the balance changes, the digits roll to the new value
 * (the plate "re-strikes"); instant when the phone asks for reduced motion.
 */
const lastShown = new Map<string, Kurus>();

export function StrikingAmount(props: { value: Kurus; onStrike?: () => void; memoryKey: string }) {
  // Saving happens on another screen, so remember the figure this plate last showed:
  // coming back after a save rolls from the old number to the new one.
  const remembered = lastShown.get(props.memoryKey) ?? props.value;
  const [shown, setShown] = useState(remembered);
  const from = useRef(remembered);
  useEffect(() => {
    const start = from.current;
    const end = props.value;
    from.current = end;
    lastShown.set(props.memoryKey, end);
    if (start === end) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    props.onStrike?.();
    if (reduced) {
      setShown(end);
      return;
    }
    const t0 = performance.now();
    const dur = 450;
    let raf = 0;
    const step = (t: number) => {
      const p = Math.min(1, (t - t0) / dur);
      const eased = 1 - Math.pow(1 - p, 4);
      setShown(Math.round(start + (end - start) * eased));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [props.value]);
  // Round to whole lira while rolling so the kuruş do not flicker.
  const display = shown === props.value ? shown : Math.round(shown / 100) * 100;
  return <>{formatNumber(display)}&nbsp;₺</>;
}

/* ── Inputs ─────────────────────────────────────────────── */

export function Field(props: { label: string; hint?: string; error?: string | null; children: ComponentChildren; for?: string }) {
  return (
    <div class="field">
      <label class="field__label" for={props.for}>
        {props.label}
      </label>
      {props.children}
      {props.hint && <p class="field__hint">{props.hint}</p>}
      {props.error && (
        <p class="field__error" role="alert">
          {props.error}
        </p>
      )}
    </div>
  );
}

/** The amount field: huge, Turkish-formatted, and read back in words like a cheque. */
export function AmountField(props: {
  value: Kurus | null;
  onChange: (k: Kurus | null) => void;
  label?: string;
  error?: string | null;
  autoFocus?: boolean;
}) {
  const [text, setText] = useState(toInputValue(props.value));
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    // Sync when the parent swaps the value (e.g. opening another record).
    if (parseAmount(text) !== props.value) setText(toInputValue(props.value));
  }, [props.value]);
  useEffect(() => {
    if (props.autoFocus) ref.current?.focus();
  }, []);
  const parsed = parseAmount(text);
  const bad = text.trim() !== '' && parsed === null;
  return (
    <div class="plate amount-plate">
      <label for="amount" class="legend">
        {props.label ?? 'Tutar'}
      </label>
      <div class="amount-plate__row">
        <input
          ref={ref}
          id="amount"
          class="amount-input"
          inputMode="decimal"
          autoComplete="off"
          enterKeyHint="done"
          placeholder="0"
          value={text}
          aria-invalid={bad || !!props.error}
          aria-describedby="amount-words"
          onInput={(e) => {
            const v = (e.currentTarget as HTMLInputElement).value.replace(/[^0-9.,]/g, '');
            setText(v);
            props.onChange(parseAmount(v));
          }}
        />
        <span class="amount-plate__cur" aria-hidden="true">
          ₺
        </span>
      </div>
      <p class="amount-words" id="amount-words" aria-live="polite">
        {bad ? (
          <span class="field__error">Tutar anlaşılmadı. Örnek: 1250 veya 1.250,50</span>
        ) : props.error ? (
          <span class="field__error">{props.error}</span>
        ) : parsed !== null && parsed > 0 ? (
          <>
            Yalnız <b>{amountToWordsTR(parsed)}</b>
          </>
        ) : (
          'Kuruş için virgül kullanın: 12,50'
        )}
      </p>
    </div>
  );
}

export function Seg<T extends string>(props: {
  name: string;
  value: T;
  options: { value: T; label: ComponentChildren }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div class="seg" role="radiogroup" aria-label={props.label}>
      {props.options.map((o) => (
        <label key={o.value}>
          <input
            type="radio"
            name={props.name}
            value={o.value}
            checked={props.value === o.value}
            onChange={() => props.onChange(o.value)}
          />
          {o.label}
        </label>
      ))}
    </div>
  );
}

export function Chips<T extends string>(props: {
  name: string;
  value: T | null;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div class="chips" role="radiogroup" aria-label={props.label}>
      {props.options.map((o) => (
        <label class="chip" key={o.value}>
          <input
            type="radio"
            name={props.name}
            value={o.value}
            checked={props.value === o.value}
            onChange={() => props.onChange(o.value)}
          />
          {o.label}
        </label>
      ))}
    </div>
  );
}

export function SearchBox(props: { value: string; onInput: (v: string) => void; placeholder: string; label: string }) {
  return (
    <div class="search">
      <Search {...ICON} size={22} aria-hidden="true" />
      <input
        class="input"
        type="search"
        aria-label={props.label}
        placeholder={props.placeholder}
        value={props.value}
        onInput={(e) => props.onInput((e.currentTarget as HTMLInputElement).value)}
      />
    </div>
  );
}

/* ── Toast ──────────────────────────────────────────────── */

interface ToastState {
  id: number;
  text: string;
  action?: { label: string; run: () => void };
}
export const toastState = signal<ToastState | null>(null);
let toastTimer: number | undefined;

export function toast(text: string, action?: ToastState['action'], ms = 5000) {
  clearTimeout(toastTimer);
  toastState.value = { id: Date.now(), text, action };
  toastTimer = window.setTimeout(() => (toastState.value = null), ms);
}

export function ToastHost(props: { high?: boolean }) {
  const t = toastState.value;
  return (
    <div aria-live="polite" role="status">
      {t && (
        <div class={props.high ? 'toast toast--high' : 'toast'} key={t.id}>
          <span class="toast__text">{t.text}</span>
          {t.action && (
            <button
              class="toast__action"
              type="button"
              onClick={() => {
                t.action!.run();
                toastState.value = null;
              }}
            >
              {t.action.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/* ── Confirm dialog (native <dialog>, focus is protected) ─ */

interface ConfirmOpts {
  title: string;
  body?: ComponentChildren;
  confirm: string;
  cancel?: string;
  danger?: boolean;
  /** When set, the confirm button stays disabled until this word is typed. */
  typeToConfirm?: string;
}
const confirmState = signal<(ConfirmOpts & { resolve: (ok: boolean) => void }) | null>(null);

export function confirmDialog(opts: ConfirmOpts): Promise<boolean> {
  return new Promise((resolve) => {
    confirmState.value = { ...opts, resolve };
  });
}

export function ConfirmHost() {
  const st = confirmState.value;
  const ref = useRef<HTMLDialogElement>(null);
  const [typed, setTyped] = useState('');
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (st && !d.open) {
      setTyped('');
      d.showModal();
    }
    if (!st && d.open) d.close();
  }, [st]);
  const finish = (ok: boolean) => {
    st?.resolve(ok);
    confirmState.value = null;
  };
  const locked = !!st?.typeToConfirm && typed.trim().toLocaleUpperCase('tr-TR') !== st.typeToConfirm;
  return (
    <dialog
      ref={ref}
      class="confirm"
      aria-labelledby="confirm-title"
      onCancel={(e: Event) => {
        e.preventDefault();
        finish(false);
      }}
    >
      {st && (
        <>
          <h2 class="confirm__title" id="confirm-title">
            {st.title}
          </h2>
          {st.body && <div class="confirm__body">{st.body}</div>}
          {st.typeToConfirm && (
            <div class="field" style={{ marginTop: 'var(--s4)' }}>
              <label class="field__label" for="confirm-type">
                Onaylamak için <b>{st.typeToConfirm}</b> yazın
              </label>
              <input
                id="confirm-type"
                class="input"
                autoComplete="off"
                value={typed}
                onInput={(e) => setTyped((e.currentTarget as HTMLInputElement).value)}
              />
            </div>
          )}
          <div class="confirm__actions">
            <button
              type="button"
              class={st.danger ? 'btn btn--red btn--block' : 'btn btn--primary btn--block'}
              disabled={locked}
              onClick={() => finish(true)}
            >
              {st.confirm}
            </button>
            <button type="button" class="btn btn--ghost btn--block" onClick={() => finish(false)}>
              {st.cancel ?? 'Vazgeç'}
            </button>
          </div>
        </>
      )}
    </dialog>
  );
}

/** Initials for a person's disc: "Ahmet Yılmaz" → "AY". */
export function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const s = (parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '');
  return s.toLocaleUpperCase('tr-TR') || '?';
}
