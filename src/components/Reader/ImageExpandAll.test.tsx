// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ArticleDetail, MediaItem, PushItem, RichSegment } from '../../../shared/types';

const mocks = vi.hoisted(() => ({
  fetchLinkPreview: vi.fn<(...args: unknown[]) => Promise<unknown>>(async () => null),
}));

vi.mock('../../api/linkPreview', () => ({
  getCachedLinkPreview: () => undefined,
  fetchLinkPreview: (...args: unknown[]) => mocks.fetchLinkPreview(...args),
}));

vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => false, getPlatform: () => 'web' },
  registerPlugin: () => ({}),
  SystemBarsStyle: { Dark: 'DARK', Light: 'LIGHT', Default: 'DEFAULT' },
  SystemBars: { setStyle: vi.fn(async () => {}) },
}));

vi.mock('@capacitor/app', () => ({
  App: { addListener: vi.fn(async () => ({ remove: async () => {} })) },
}));

import { AppStoreProvider } from '../../store/useAppStore';
import { ArticleReader } from './ArticleReader';
import { EXPAND_ALL_HOLD_MAX_MS } from './imageExpandAll';
import { PUSH_LONG_PRESS_DELAY_MS, PUSH_LONG_PRESS_GHOST_CLICK_MS } from './usePushRowLongPress';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const IMG = (n: number) => `https://i.imgur.com/expand${n}.jpg`;
const LINK = 'https://example.com/news/1';

const imageSeg = (n: number): RichSegment => ({
  type: 'image',
  url: IMG(n),
  originalUrl: IMG(n),
});

function makePush(floor: number, overrides?: Partial<PushItem>): PushItem {
  return {
    floor,
    tag: '推',
    userId: `user${floor}`,
    content: `推文 ${floor}`,
    segments: [{ type: 'text', text: `推文 ${floor}` }],
    ipDatetime: '12/28 08:00',
    isOp: false,
    media: [],
    ...overrides,
  };
}

/** Three body images + a plain link, one push image and one image in the OP's inline reply. */
function makeArticle(id = 'M.1798372886.A.FE7', overrides?: Partial<ArticleDetail>): ArticleDetail {
  const media: MediaItem[] = [1, 2, 3, 4, 5].map((n) => ({
    id: `m${n}`,
    url: IMG(n),
    originalUrl: IMG(n),
    source: n <= 3 ? 'body' : 'push',
  }));
  return {
    id,
    aid: '#1eExpandAll',
    board: 'Beauty',
    title: '[正妹] 多圖文章',
    cleanTitle: '多圖文章',
    category: '正妹',
    author: 'opUser (原PO)',
    authorId: 'opUser',
    date: 'Mon Dec 28 08:00:00 2026',
    url: `https://www.ptt.cc/bbs/Beauty/${id}.html`,
    hasAnsiArt: false,
    lines: [
      { segments: [imageSeg(1)] },
      { segments: [imageSeg(2)] },
      { segments: [imageSeg(3)] },
      { segments: [{ type: 'link', url: LINK, label: LINK }] },
    ],
    pushes: [
      makePush(1, { segments: [imageSeg(4)], content: IMG(4) }),
      makePush(2, { inlineReplies: [{ segments: [imageSeg(5)] }] }),
    ],
    stats: { total: 2, push: 2, boo: 0, arrow: 0, score: 2 },
    media,
    ...overrides,
  };
}

const views: Array<() => void> = [];

function renderReader(article: ArticleDetail) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root: Root = createRoot(container);
  const render = (next: ArticleDetail) =>
    act(() => {
      root.render(
        <AppStoreProvider>
          <ArticleReader
            article={next}
            loading={false}
            error={null}
            onRefresh={() => {}}
            onSearchInBoard={() => {}}
            onOpenLogin={() => {}}
          />
        </AppStoreProvider>,
      );
    });
  render(article);
  views.push(() => {
    act(() => root.unmount());
    container.remove();
  });
  return {
    container,
    render,
    collapsed: () =>
      Array.from(container.querySelectorAll<HTMLButtonElement>('article button')).filter((b) =>
        b.textContent?.includes('點擊展開圖片'),
      ),
    images: () => Array.from(container.querySelectorAll<HTMLImageElement>('article img')),
    lightbox: () => document.querySelector('[role="dialog"]'),
  };
}

function pointer(
  type: string,
  target: EventTarget,
  init: { pointerType?: string; x?: number; y?: number; button?: number } = {},
) {
  const evt = new Event(type, { bubbles: true, cancelable: true });
  Object.assign(evt, {
    pointerId: 1,
    pointerType: init.pointerType ?? 'touch',
    clientX: init.x ?? 100,
    clientY: init.y ?? 300,
    button: init.button ?? 0,
    buttons: 1,
  });
  act(() => {
    target.dispatchEvent(evt);
  });
  return evt;
}

const click = (target: EventTarget) =>
  act(() => {
    target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  });

const advance = (ms: number) =>
  act(() => {
    vi.advanceTimersByTime(ms);
  });

function longPress(target: HTMLElement, pointerType = 'touch') {
  pointer('pointerdown', target, { pointerType });
  advance(PUSH_LONG_PRESS_DELAY_MS);
}

function setAutoLoadImages(autoLoadImages: boolean) {
  window.localStorage.setItem('minptt_state_v1', JSON.stringify({ settings: { autoLoadImages } }));
}

describe('long press on a collapsed image expands every image in the article', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    window.localStorage.clear();
    mocks.fetchLinkPreview.mockClear();
    setAutoLoadImages(false);
  });

  afterEach(() => {
    while (views.length > 0) views.pop()!();
    vi.restoreAllMocks();
    vi.useRealTimers();
    window.localStorage.clear();
  });

  it('expands body, push and inline-reply images, but still loads no link previews', () => {
    const view = renderReader(makeArticle());
    expect(view.collapsed()).toHaveLength(5);
    expect(view.images()).toHaveLength(0);

    pointer('pointerdown', view.collapsed()[1]);
    advance(PUSH_LONG_PRESS_DELAY_MS - 1);
    expect(view.collapsed()).toHaveLength(5);
    advance(1);

    expect(view.collapsed()).toHaveLength(0);
    expect(view.images().map((img) => img.getAttribute('src'))).toEqual([1, 2, 3, 4, 5].map(IMG));
    advance(2000);
    expect(mocks.fetchLinkPreview).not.toHaveBeenCalled();
    expect(
      JSON.parse(window.localStorage.getItem('minptt_state_v1')!).settings.autoLoadImages,
    ).toBe(false);
  });

  it('keeps a short tap expanding only the tapped image', () => {
    const view = renderReader(makeArticle());
    const target = view.collapsed()[1];
    pointer('pointerdown', target);
    advance(120);
    pointer('pointerup', target);
    click(target);
    advance(1000);

    expect(view.images().map((img) => img.getAttribute('src'))).toEqual([IMG(2)]);
    expect(view.collapsed()).toHaveLength(4);
  });

  it('cancels when the finger moves past 10px or the browser starts scrolling', () => {
    const view = renderReader(makeArticle());
    const target = view.collapsed()[0];

    pointer('pointerdown', target);
    pointer('pointermove', target, { y: 311 });
    advance(1000);
    expect(view.collapsed()).toHaveLength(5);

    pointer('pointerdown', target);
    pointer('pointercancel', target);
    advance(1000);
    expect(view.collapsed()).toHaveLength(5);

    // Finger jitter within the threshold still counts as a stationary press
    pointer('pointerdown', target);
    pointer('pointermove', target, { y: 306 });
    advance(PUSH_LONG_PRESS_DELAY_MS);
    expect(view.collapsed()).toHaveLength(0);
  });

  it('works with a held left mouse button and ignores the right button', () => {
    const view = renderReader(makeArticle());
    pointer('pointerdown', view.collapsed()[0], { pointerType: 'mouse', button: 2 });
    advance(1000);
    expect(view.collapsed()).toHaveLength(5);

    longPress(view.collapsed()[0], 'mouse');
    expect(view.images()).toHaveLength(5);
  });

  it('swallows the release click after a long hold, then lets the next deliberate tap open the lightbox', () => {
    const view = renderReader(makeArticle());
    const pressed = view.collapsed()[1];
    longPress(pressed);
    advance(3000);
    const image = view.images()[1].closest('button')!;

    // The release only reaches the pressed button, which React has already detached
    expect(pressed.isConnected).toBe(false);
    pointer('pointerup', pressed);
    click(image);
    expect(view.lightbox()).toBeNull();

    pointer('pointerdown', image);
    pointer('pointerup', image);
    click(image);
    expect(view.lightbox()).not.toBeNull();
  });

  it('swallows the trailing click even when the release itself was never reported', () => {
    const view = renderReader(makeArticle());
    longPress(view.collapsed()[1]);
    advance(3000);
    click(view.images()[1].closest('button')!);
    expect(view.lightbox()).toBeNull();
  });

  it('accepts keyboard activation shortly after a release that produced no click', () => {
    const view = renderReader(makeArticle());
    const pressed = view.collapsed()[1];
    longPress(pressed);
    pointer('pointerup', pressed);
    advance(PUSH_LONG_PRESS_GHOST_CLICK_MS);
    click(view.images()[1].closest('button')!);
    expect(view.lightbox()).not.toBeNull();
  });

  it('never swallows a tap when the release was not reported at all', () => {
    const view = renderReader(makeArticle());
    longPress(view.collapsed()[1]);
    const image = view.images()[1].closest('button')!;
    pointer('pointerdown', image);
    pointer('pointerup', image);
    click(image);
    expect(view.lightbox()).not.toBeNull();
  });

  it('blocks the native long-press menu while held and restores it after release', () => {
    const view = renderReader(makeArticle());
    longPress(view.collapsed()[0]);
    const image = view.images()[0];
    const wrapper = image.closest('div')!;
    expect(wrapper.className).toContain('no-touch-callout');

    const contextMenu = () => {
      const evt = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
      act(() => {
        image.dispatchEvent(evt);
      });
      return evt.defaultPrevented;
    };
    expect(contextMenu()).toBe(true);
    pointer('pointerup', image);
    expect(wrapper.className).not.toContain('no-touch-callout');
    expect(contextMenu()).toBe(false);
  });

  it('fires on an early Android contextmenu without opening the push action sheet', () => {
    const view = renderReader(makeArticle());
    const pushImage = view.collapsed()[3];
    pointer('pointerdown', pushImage);
    advance(300);
    const evt = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    act(() => {
      pushImage.dispatchEvent(evt);
    });
    expect(evt.defaultPrevented).toBe(true);
    expect(view.images()).toHaveLength(5);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it('survives a refresh of the same article and resets when switching articles', () => {
    const view = renderReader(makeArticle());
    longPress(view.collapsed()[0]);
    pointer('pointerup', window);

    view.render(makeArticle());
    expect(view.images()).toHaveLength(5);

    const other = makeArticle('M.1798372999.A.ABC');
    view.render(other);
    expect(view.images()).toHaveLength(0);
    expect(view.collapsed()).toHaveLength(5);

    view.render(makeArticle());
    expect(view.collapsed()).toHaveLength(5);
  });

  it('shows the long-press hint only when the article has several images', () => {
    const many = renderReader(makeArticle());
    expect(many.collapsed()[0].textContent).toBe('點擊展開圖片 · 長按全部展開');

    const single = makeArticle('M.1798372111.A.111', {
      lines: [{ segments: [imageSeg(1)] }],
      pushes: [],
      media: [{ id: 'm1', url: IMG(1), originalUrl: IMG(1), source: 'body' }],
    });
    many.render(single);
    expect(many.collapsed()[0].textContent).toBe('點擊展開圖片');
  });

  describe('scroll position', () => {
    const VIEW_TOP = 50;

    /** Lays the images out in a column so rects follow collapsed/expanded state and scrollTop. */
    function mockLayout(view: ReturnType<typeof renderReader>) {
      const scroller = view.container.querySelector('article')!.parentElement as HTMLElement;
      const heights = new Map<string, number>();
      let scrollTop = 0;
      Object.defineProperty(scroller, 'scrollTop', {
        configurable: true,
        get: () => scrollTop,
        set: (v: number) => {
          scrollTop = v;
        },
      });
      const wrappers = () =>
        Array.from(
          view.container.querySelectorAll<HTMLElement>('article button, article div.my-2'),
        ).filter((el) => el.matches('div.my-2') || el.textContent?.includes('點擊展開圖片'));
      const heightOf = (el: HTMLElement) => {
        const src = el.querySelector('img')?.getAttribute('src');
        return src ? (heights.get(src) ?? 160) : 36;
      };
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
        this: HTMLElement,
      ) {
        let top = VIEW_TOP;
        let height = 600;
        const all = wrappers();
        const idx = all.indexOf(this);
        if (idx >= 0) {
          top += all.slice(0, idx).reduce((sum, el) => sum + heightOf(el), 0) - scrollTop;
          height = heightOf(this);
        }
        return { top, height, bottom: top + height, left: 0, right: 400, width: 400 } as DOMRect;
      });
      return {
        scroller,
        topOf: (n: number) => wrappers()[n].getBoundingClientRect().top,
        load: (n: number, height: number) => {
          const img = view.images()[n];
          heights.set(img.getAttribute('src')!, height);
          act(() => {
            img.dispatchEvent(new Event('load'));
          });
        },
        userScrollTo: (v: number) => {
          scrollTop = v;
          act(() => {
            scroller.dispatchEvent(new Event('scroll'));
          });
        },
      };
    }

    it('keeps the pressed image in place while images above it expand and load', () => {
      const view = renderReader(makeArticle());
      const layout = mockLayout(view);
      const before = layout.topOf(2);

      longPress(view.collapsed()[2]);
      expect(layout.topOf(2)).toBe(before);
      expect(layout.scroller.scrollTop).toBe(2 * (160 - 36));

      layout.load(0, 500);
      expect(layout.topOf(2)).toBe(before);
      pointer('pointerup', view.images()[2]);
      layout.load(1, 420);
      expect(layout.topOf(2)).toBe(before);
    });

    it.each([
      ['the user scrolls', (l: ReturnType<typeof mockLayout>) => l.userScrollTo(100)],
      ['a new touch starts', (l: ReturnType<typeof mockLayout>) => pointer('pointerdown', l.scroller)],
      ['the hold times out', () => advance(EXPAND_ALL_HOLD_MAX_MS)],
    ])('stops holding once %s', (_label, interrupt) => {
      const view = renderReader(makeArticle());
      const layout = mockLayout(view);
      longPress(view.collapsed()[2]);
      interrupt(layout);
      const scrollTop = layout.scroller.scrollTop;
      // Partly visible above the pressed image: only an active hold would compensate for it
      layout.userScrollTo(scrollTop);
      layout.load(1, 420);
      expect(layout.scroller.scrollTop).toBe(scrollTop);
    });
  });
});

describe('with auto-load enabled', () => {
  it('renders every image without collapsed buttons', () => {
    window.localStorage.clear();
    setAutoLoadImages(true);
    const view = renderReader(makeArticle());
    expect(view.collapsed()).toHaveLength(0);
    expect(view.images()).toHaveLength(5);
    while (views.length > 0) views.pop()!();
    window.localStorage.clear();
  });
});
