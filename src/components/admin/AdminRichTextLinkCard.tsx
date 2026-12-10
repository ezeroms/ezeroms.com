"use client";

import { useEffect, useRef, useState } from "react";
import {
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type ReactNodeViewProps,
} from "@tiptap/react";
import { Link2, RefreshCw, Trash2 } from "lucide-react";
import { cn } from "@/lib/cn";
import { LinkCard } from "@/lib/editor/extensions";
import { fetchLinkCardAttrs } from "@/lib/editor/fetch-link-card";
import {
  linkCardDisplayTitle,
  linkCardHost,
  sanitizeLinkCardAttrs,
  type LinkCardAttrs,
} from "@/lib/editor/link-card";

/** 同じ URL を同時に何度も取りに行かない */
const inFlight = new Map<string, ReturnType<typeof fetchLinkCardAttrs>>();

function fetchOnce(url: string) {
  const existing = inFlight.get(url);
  if (existing) return existing;
  const promise = fetchLinkCardAttrs(url).finally(() => inFlight.delete(url));
  inFlight.set(url, promise);
  return promise;
}

function LinkCardView({
  node,
  updateAttributes,
  deleteNode,
  selected,
  editor,
  getPos,
}: ReactNodeViewProps) {
  const attrs = sanitizeLinkCardAttrs(node.attrs as LinkCardAttrs);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  async function load() {
    if (!attrs) return;
    setLoading(true);
    setError(null);
    const result = await fetchOnce(attrs.url);
    if (!mounted.current || !result) return;
    setLoading(false);
    updateAttributes(result.attrs);
    if (!result.ok) setError("ページ情報を取得できませんでした");
  }

  // 挿入直後（タイトル未取得）だけ自動で取りに行く
  useEffect(() => {
    if (attrs && !attrs.title && editor.isEditable) void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- URL が変わったときだけ
  }, [attrs?.url]);

  function toTextLink() {
    if (!attrs || typeof getPos !== "function") return;
    const pos = getPos();
    if (typeof pos !== "number") return;
    editor
      .chain()
      .focus()
      .insertContentAt(
        { from: pos, to: pos + node.nodeSize },
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: attrs.url,
              marks: [{ type: "link", attrs: { href: attrs.url } }],
            },
          ],
        },
      )
      .run();
  }

  if (!attrs) {
    return (
      <NodeViewWrapper className="my-3 rounded-md border border-destructive/50 p-3 text-xs text-destructive">
        URL が不正なリンクカードです（公開ページには表示されません）
        <button type="button" className="ml-2 underline" onClick={deleteNode}>
          削除
        </button>
      </NodeViewWrapper>
    );
  }

  const site = attrs.siteName || linkCardHost(attrs.url);

  return (
    <NodeViewWrapper
      className={cn("group/card relative my-3", selected && "rounded-lg ring-2 ring-ring")}
      data-link-card-view=""
    >
      <div
        className="body-link-card body-link-card--editor"
        contentEditable={false}
        data-drag-handle
      >
        <a
          className="body-link-card__link"
          href={attrs.url}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => {
            // 編集中はクリックでブロックを選ぶ（⌘/Ctrl クリックで開く）
            if (!(e.metaKey || e.ctrlKey)) e.preventDefault();
          }}
        >
          <span className="body-link-card__body">
            <span className="body-link-card__title">
              {loading && !attrs.title ? "読み込み中…" : linkCardDisplayTitle(attrs)}
            </span>
            {attrs.description ? (
              <span className="body-link-card__description">{attrs.description}</span>
            ) : null}
            <span className="body-link-card__site">{site}</span>
          </span>
          {attrs.image ? (
            <span className="body-link-card__thumb">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={attrs.image} alt="" draggable={false} />
            </span>
          ) : null}
        </a>
      </div>
      {error ? <p className="m-0 mt-1 text-xs text-muted-foreground">{error}</p> : null}
      {editor.isEditable ? (
        <div
          contentEditable={false}
          className="absolute right-2 top-2 flex gap-1 opacity-0 transition-opacity group-hover/card:opacity-100 group-focus-within/card:opacity-100"
        >
          <CardButton label="ページ情報を取り直す" onClick={() => void load()} disabled={loading}>
            <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
          </CardButton>
          <CardButton label="テキストリンクに戻す" onClick={toTextLink}>
            <Link2 className="h-3.5 w-3.5" />
          </CardButton>
          <CardButton label="カードを削除" onClick={deleteNode}>
            <Trash2 className="h-3.5 w-3.5" />
          </CardButton>
        </div>
      ) : null}
    </NodeViewWrapper>
  );
}

function CardButton({
  label,
  onClick,
  disabled,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border bg-card text-muted-foreground shadow-sm hover:text-foreground disabled:opacity-50"
    >
      {children}
    </button>
  );
}

export const EditorLinkCard = LinkCard.extend({
  addNodeView() {
    return ReactNodeViewRenderer(LinkCardView, {
      stopEvent({ event }) {
        return (event.target as HTMLElement | null)?.closest?.("button") != null;
      },
    });
  },
});
