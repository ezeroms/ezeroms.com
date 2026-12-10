"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import type { Editor } from "@tiptap/core";
import { NodeSelection } from "@tiptap/pm/state";
import { GripVertical } from "lucide-react";
import {
  dropIndexFromRects,
  moveTopLevelBlock,
  topLevelBlockAt,
  topLevelOffset,
} from "@/lib/editor/block-move";

const DRAG_TYPE = "application/x-ezeroms-block";

type Hover = { index: number; top: number; height: number };

/** ドキュメント直下のブロックの DOM（ノードビューの外枠） */
function blockElements(editor: Editor): HTMLElement[] {
  const { view, state } = editor;
  const out: HTMLElement[] = [];
  let offset = 0;
  state.doc.forEach((node) => {
    const dom = view.nodeDOM(offset);
    if (dom instanceof HTMLElement) out.push(dom);
    offset += node.nodeSize;
  });
  return out;
}

/**
 * ブロックの左に出る「⋮⋮」ハンドル。
 * ドラッグで並べ替え、クリックでブロックを選択（Delete で消せる）。
 * キーボードでは Alt+Shift+↑↓（BlockMoveKeymap）。
 */
export function BlockDragHandle({
  editor,
  containerRef,
}: {
  editor: Editor | null;
  /** position: relative の、エディタ本文を包む要素 */
  containerRef: RefObject<HTMLElement | null>;
}) {
  const [hover, setHover] = useState<Hover | null>(null);
  const [dropLine, setDropLine] = useState<number | null>(null);
  const dragFrom = useRef<number | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!editor || !container) return;
    const view = editor.view;

    function relativeTop(rect: DOMRect): number {
      return rect.top - container!.getBoundingClientRect().top;
    }

    function onMove(event: MouseEvent) {
      if (dragFrom.current != null || !editor!.isEditable) return;
      let el = event.target as HTMLElement | null;
      while (el && el.parentElement !== view.dom) el = el.parentElement;
      if (!el || el.parentElement !== view.dom) return;
      let pos: number;
      try {
        pos = view.posAtDOM(el, 0);
      } catch {
        return;
      }
      const block = topLevelBlockAt(view.state.doc, pos);
      if (!block) return;
      const dom = view.nodeDOM(block.offset);
      const rect = (dom instanceof HTMLElement ? dom : el).getBoundingClientRect();
      setHover({ index: block.index, top: relativeTop(rect), height: rect.height });
    }

    function onLeave(event: MouseEvent) {
      const next = event.relatedTarget as Node | null;
      if (next && container!.contains(next)) return;
      if (dragFrom.current == null) setHover(null);
    }

    function targetIndex(event: DragEvent): number {
      const rects = blockElements(editor!).map((dom) => dom.getBoundingClientRect());
      return dropIndexFromRects(rects, event.clientY);
    }

    // ProseMirror より先（キャプチャ）で受けて、自前で移動する
    function onDragOver(event: DragEvent) {
      if (dragFrom.current == null) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
      const index = targetIndex(event);
      const doms = blockElements(editor!);
      const ref = doms[index] ?? doms[doms.length - 1];
      if (!ref) return;
      const rect = ref.getBoundingClientRect();
      setDropLine(relativeTop(rect) + (index >= doms.length ? rect.height : 0));
    }

    function onDrop(event: DragEvent) {
      const from = dragFrom.current;
      if (from == null) return;
      event.preventDefault();
      event.stopPropagation();
      const to = targetIndex(event);
      const { tr } = view.state;
      if (moveTopLevelBlock(tr, from, to)) {
        const target = to > from ? to - 1 : to;
        const node = tr.doc.child(target);
        if (node.type.spec.selectable !== false) {
          tr.setSelection(NodeSelection.create(tr.doc, topLevelOffset(tr.doc, target)));
        }
        view.dispatch(tr.scrollIntoView());
        view.focus();
      }
      dragFrom.current = null;
      setDropLine(null);
    }

    view.dom.addEventListener("mousemove", onMove);
    container.addEventListener("mouseleave", onLeave);
    container.addEventListener("dragover", onDragOver, true);
    container.addEventListener("drop", onDrop, true);
    return () => {
      view.dom.removeEventListener("mousemove", onMove);
      container.removeEventListener("mouseleave", onLeave);
      container.removeEventListener("dragover", onDragOver, true);
      container.removeEventListener("drop", onDrop, true);
    };
  }, [editor, containerRef]);

  // 文書が変わったら位置がずれるので隠す（次のマウス移動で出し直す）
  useEffect(() => {
    if (!editor) return;
    const hide = () => {
      if (dragFrom.current == null) setHover(null);
    };
    editor.on("update", hide);
    return () => {
      editor.off("update", hide);
    };
  }, [editor]);

  if (!editor || !hover) return null;

  function selectBlock() {
    if (!editor || !hover) return;
    const node = editor.state.doc.maybeChild(hover.index);
    if (!node || node.type.spec.selectable === false) return;
    editor
      .chain()
      .focus()
      .setNodeSelection(topLevelOffset(editor.state.doc, hover.index))
      .run();
  }

  return (
    <>
      <button
        type="button"
        draggable
        aria-label="ドラッグでブロックを移動（クリックで選択、Alt+Shift+↑↓ でも移動）"
        title="ドラッグで移動 / クリックで選択"
        className="absolute left-1 z-10 flex h-6 w-5 cursor-grab border-0 items-center justify-center rounded text-muted-foreground hover:text-foreground active:cursor-grabbing"
        style={{ top: hover.top + Math.min(hover.height, 28) / 2 - 12 }}
        contentEditable={false}
        data-block-drag-handle=""
        onMouseDown={(e) => e.stopPropagation()}
        onClick={selectBlock}
        onDragStart={(event) => {
          dragFrom.current = hover.index;
          event.dataTransfer.effectAllowed = "move";
          event.dataTransfer.setData(DRAG_TYPE, String(hover.index));
          const dom = blockElements(editor)[hover.index];
          if (dom) event.dataTransfer.setDragImage(dom, 0, 0);
        }}
        onDragEnd={() => {
          dragFrom.current = null;
          setDropLine(null);
        }}
      >
        <GripVertical className="h-4 w-4" aria-hidden />
      </button>
      {dropLine != null ? (
        <div
          aria-hidden
          className="pointer-events-none absolute left-7 right-2 z-10 h-0.5 rounded bg-primary"
          style={{ top: dropLine - 1 }}
        />
      ) : null}
    </>
  );
}
