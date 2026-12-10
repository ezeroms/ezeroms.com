"use client";

import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { Extension, type Editor, type Range } from "@tiptap/core";
import { ReactRenderer } from "@tiptap/react";
import { PluginKey } from "@tiptap/pm/state";
import Suggestion, {
  type SuggestionKeyDownProps,
  type SuggestionProps,
} from "@tiptap/suggestion";
import { cn } from "@/lib/cn";
import {
  SLASH_GROUP_LABELS,
  filterSlashItems,
  groupSlashItems,
  moveSlashIndex,
  type SlashItem,
} from "@/lib/editor/slash-items";

export type SlashCommandOptions = {
  /** 画像・動画のアップロードを開く。無ければメニューに出さない */
  onPickMedia?: () => void;
  /** リンクカードの URL を聞く（モーダルなど） */
  onRequestLinkCard?: () => void;
  /** YouTube の URL を聞く */
  onRequestYoutube?: () => void;
};

/** 選んだ項目を実行する。range は「/ と打った文字」の範囲で、先に消す */
export function runSlashItem(
  editor: Editor,
  range: Range,
  item: SlashItem,
  options: SlashCommandOptions,
): void {
  const chain = editor.chain().focus().deleteRange(range);
  switch (item.id) {
    case "paragraph":
      chain.setParagraph().run();
      return;
    case "heading-1":
      chain.setHeading({ level: 1 }).run();
      return;
    case "heading-2":
      chain.setHeading({ level: 2 }).run();
      return;
    case "heading-3":
      chain.setHeading({ level: 3 }).run();
      return;
    case "bullet":
      chain.toggleBulletList().run();
      return;
    case "ordered":
      chain.toggleOrderedList().run();
      return;
    case "quote":
      chain.toggleBlockquote().run();
      return;
    case "code":
      chain.setCodeBlock().run();
      return;
    case "divider":
      chain.setHorizontalRule().run();
      return;
    case "image":
      chain.run();
      options.onPickMedia?.();
      return;
    case "link-card":
      chain.run();
      options.onRequestLinkCard?.();
      return;
    case "youtube":
      chain.run();
      options.onRequestYoutube?.();
      return;
  }
}

type MenuProps = {
  items: SlashItem[];
  command: (item: SlashItem) => void;
};

export type SlashMenuHandle = {
  onKeyDown: (props: SuggestionKeyDownProps) => boolean;
};

const SlashMenu = forwardRef<SlashMenuHandle, MenuProps>(function SlashMenu(
  { items, command },
  ref,
) {
  const [selected, setSelected] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => setSelected(0), [items]);

  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>(`[data-index="${selected}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [selected]);

  useImperativeHandle(ref, () => ({
    onKeyDown({ event }) {
      if (event.isComposing) return false;
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        setSelected((i) => moveSlashIndex(i, event.key === "ArrowDown" ? 1 : -1, items.length));
        return true;
      }
      if (event.key === "Enter" || event.key === "Tab") {
        const item = items[selected];
        if (!item) return false;
        command(item);
        return true;
      }
      return false;
    },
  }));

  if (!items.length) {
    return (
      <div className="w-64 rounded-lg border border-border bg-card p-3 text-xs text-muted-foreground shadow-lg">
        該当するブロックがありません
      </div>
    );
  }

  return (
    <div
      ref={listRef}
      role="listbox"
      aria-label="ブロックを追加"
      className="max-h-80 w-64 overflow-y-auto rounded-lg border border-border bg-card p-1 text-foreground shadow-lg"
    >
      {groupSlashItems(items).map(({ group, items: groupItems }) => (
        <div key={group} className="py-1">
          <div className="px-2 pb-1 text-[11px] font-medium text-muted-foreground">
            {SLASH_GROUP_LABELS[group]}
          </div>
          {groupItems.map(({ item, index }) => (
            <button
              key={item.id}
              type="button"
              role="option"
              aria-selected={index === selected}
              data-index={index}
              className={cn(
                // border-0: 管理画面の button 既定スタイル（枠・背景）を消す約束
                "flex w-full items-center justify-between gap-2 rounded-md border-0 px-2 py-1.5 text-left text-sm",
                index === selected ? "bg-accent text-accent-foreground" : "text-foreground",
              )}
              onMouseEnter={() => setSelected(index)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => command(item)}
            >
              <span className="min-w-0">
                <span className="block truncate">{item.label}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {item.description}
                </span>
              </span>
              {item.markdown ? (
                <kbd className="shrink-0 rounded border border-border px-1 font-mono text-[10px] text-muted-foreground">
                  {item.markdown}
                </kbd>
              ) : null}
            </button>
          ))}
        </div>
      ))}
    </div>
  );
});

const slashPluginKey = new PluginKey("slashCommand");

function placeMenu(el: HTMLElement, rect: DOMRect | null | undefined) {
  if (!rect) return;
  const margin = 8;
  const height = el.offsetHeight || 320;
  const width = el.offsetWidth || 256;
  const below = rect.bottom + 6;
  const top =
    below + height + margin > window.innerHeight
      ? Math.max(margin, rect.top - height - 6)
      : below;
  const left = Math.min(Math.max(margin, rect.left), window.innerWidth - width - margin);
  el.style.top = `${top}px`;
  el.style.left = `${left}px`;
}

/** 「/」で開くブロック追加メニュー */
export const SlashCommand = Extension.create<SlashCommandOptions>({
  name: "slashCommand",

  addOptions() {
    return {};
  },

  addProseMirrorPlugins() {
    const options = this.options;
    return [
      Suggestion<SlashItem, SlashItem>({
        editor: this.editor,
        pluginKey: slashPluginKey,
        char: "/",
        // 段落の中だけ（コードブロックの中では「/」をそのまま打てるように）
        allow: ({ state, range }) => {
          const $from = state.doc.resolve(range.from);
          return $from.parent.type.name === "paragraph";
        },
        items: ({ query }) =>
          filterSlashItems(query, { hasUpload: Boolean(options.onPickMedia) }),
        command: ({ editor, range, props }) => runSlashItem(editor, range, props, options),
        render: () => {
          let renderer: ReactRenderer<SlashMenuHandle, MenuProps> | null = null;
          let container: HTMLDivElement | null = null;

          return {
            onStart(props: SuggestionProps<SlashItem, SlashItem>) {
              renderer = new ReactRenderer(SlashMenu, {
                props: { items: props.items, command: props.command },
                editor: props.editor,
              });
              container = document.createElement("div");
              container.className = "fixed z-[1000]";
              container.dataset.slashMenu = "";
              container.appendChild(renderer.element);
              // 管理画面の色トークンは .admin-root に定義されているので、その中に置く
              (document.querySelector(".admin-root") ?? document.body).appendChild(container);
              placeMenu(container, props.clientRect?.());
            },
            onUpdate(props) {
              renderer?.updateProps({ items: props.items, command: props.command });
              if (container) placeMenu(container, props.clientRect?.());
            },
            onKeyDown(props) {
              if (props.event.key === "Escape") {
                container?.remove();
                container = null;
                return true;
              }
              return renderer?.ref?.onKeyDown(props) ?? false;
            },
            onExit() {
              renderer?.destroy();
              container?.remove();
              renderer = null;
              container = null;
            },
          };
        },
      }),
    ];
  },
});
