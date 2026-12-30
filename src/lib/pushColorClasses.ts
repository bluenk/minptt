import type { PushColorStyle, ReaderDockSide, ReaderWidth } from '../store/useAppStore';

export const ARTICLE_TITLE_FONT_CLASS =
  'text-[length:clamp(1.125rem,calc(1.25rem*var(--article-font-scale,1)),2rem)] font-bold leading-snug tracking-tight text-[var(--text-primary)] sm:text-[length:clamp(1.25rem,calc(1.5rem*var(--article-font-scale,1)),2.25rem)]';

/** Article body size & line height, shared by `ArticleBody` and the `SettingsPanel` live preview. */
export const ARTICLE_BODY_FONT_CLASS =
  'text-[length:calc(0.96875rem*var(--article-font-scale,1))] leading-normal';

/** Article-list title / meta sizes, shared by `ArticleRow` and the `SettingsPanel` live preview. */
export const LIST_TITLE_FONT_CLASS =
  'text-[length:calc(0.9375rem*var(--list-font-scale,1))]';
export const LIST_META_FONT_CLASS =
  'text-[length:calc(0.71875rem*var(--list-font-scale,1))]';

/**
 * Category tag inside an article-list title. Sized in `em` so it follows the title across densities
 * and font scales. Stays a plain inline box on purpose: an `inline-block` with its own line height
 * gets its baseline rounded at fractional sizes, pushing the text off-centre (visible in ultra).
 * Inline vertical padding never affects row height.
 */
export const LIST_CATEGORY_TAG_CLASS =
  'mr-1.5 whitespace-nowrap rounded bg-[var(--accent-soft)] px-[0.4em] py-[0.07em] align-[0.07em] text-[0.8em] font-medium text-[var(--accent-strong)]';

/** Push-count column: just wide enough for two digits or `爆` at the list title size. */
export const LIST_PUSH_COUNT_WIDTH_CLASS = 'w-[calc(1.25rem*var(--list-font-scale,1))]';

export const PUSH_TEXT_FONT_CLASS =
  'text-[length:calc(0.9375rem*var(--article-font-scale,1))]';

/** Push header line (tag, author, floor, time). */
export const PUSH_HEADER_CLASS = 'flex items-center gap-1.5 text-[0.8125rem] leading-tight';

/** Indents push text by the tag width (1.125rem) + header gap (0.375rem) so it lines up under the author ID. */
export const PUSH_CONTENT_LAYOUT_CLASS = 'break-words pl-6 leading-snug';

export function getReaderWidthClass(width: ReaderWidth): string {
  if (width === 'wide') return 'max-w-5xl';
  if (width === 'full') return 'max-w-none';
  return 'max-w-3xl';
}

export const PUSH_OP_BADGE_CLASS =
  'shrink-0 rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-[0.625rem] font-bold text-[var(--accent-strong)]';

/**
 * Shared flex ordering classes for the mobile reader idle bottom action cluster
 * (`ArticleReader` `QuickPushBar` and `SettingsPanel` non-interactive preview)
 * so left/right-handed button layout stays strictly in sync.
 */
export function getReaderMobileDockClusterClass(side: ReaderDockSide): string {
  return side === 'left' ? 'order-first flex-row-reverse' : 'order-last flex-row';
}

/**
 * Shared push tag (`推` / `噓` / `→`) color classes used by both `PushRow` in `ArticleReader`
 * and the live previews in `SettingsPanel` so preview and reader styling never drift apart.
 */
export function getPushTagColorClass(
  tag: string,
  style: PushColorStyle,
  isTombstone = false,
): string {
  if (isTombstone) {
    return 'text-[var(--text-muted)] bg-[var(--bg-elevated)] opacity-60';
  }
  if (style === 'classic') {
    return tag === '推'
      ? 'text-[var(--ansi-hl)] bg-[var(--bg-elevated)]'
      : 'text-[var(--ansi-f1-hl)] bg-[var(--bg-elevated)]';
  }
  if (tag === '推') return 'text-emerald-400 bg-emerald-500/12';
  if (tag === '噓') return 'text-rose-400 bg-rose-500/12';
  return 'text-[var(--text-secondary)] bg-[var(--bg-elevated)]';
}

/**
 * Shared push author ID color classes used by both `PushRow` and `SettingsPanel` previews.
 */
export function getPushUserIdColorClass(
  style: PushColorStyle,
  opts: { isOp?: boolean; isTombstone?: boolean; interactive?: boolean } = {},
): string {
  const { isOp = false, isTombstone = false, interactive = false } = opts;
  if (isTombstone) return 'text-[var(--text-muted)]';
  if (style === 'classic') {
    return interactive ? 'text-[var(--ansi-f3-hl)] hover:underline' : 'text-[var(--ansi-f3-hl)]';
  }
  if (isOp) {
    return interactive
      ? 'text-[var(--accent-strong)] hover:underline'
      : 'text-[var(--accent-strong)]';
  }
  return interactive
    ? 'text-[var(--text-push-author)] hover:text-[var(--accent-strong)] hover:underline'
    : 'text-[var(--text-push-author)]';
}

/**
 * Shared push body text color class used by both `PushRow` and `SettingsPanel` previews.
 */
export function getPushContentColorClass(style: PushColorStyle): string {
  return style === 'classic' ? 'text-[var(--ansi-f3)]' : 'text-[var(--text-primary)]';
}
