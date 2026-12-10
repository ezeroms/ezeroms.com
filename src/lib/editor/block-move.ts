/**
 * ドラッグハンドルでのブロック移動。ドキュメント直下のブロックだけを扱う。
 */
import { Extension } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { NodeSelection, TextSelection, type Transaction } from "@tiptap/pm/state";

export type TopLevelBlock = { index: number; offset: number; node: PMNode };

/** ドキュメント直下 index 番目のブロックの開始位置 */
export function topLevelOffset(doc: PMNode, index: number): number {
  let offset = 0;
  for (let i = 0; i < index && i < doc.childCount; i++) {
    offset += doc.child(i).nodeSize;
  }
  return offset;
}

/** 位置 pos を含む（または直後の）ドキュメント直下のブロック */
export function topLevelBlockAt(doc: PMNode, pos: number): TopLevelBlock | null {
  if (doc.childCount === 0) return null;
  const clamped = Math.max(0, Math.min(pos, doc.content.size));
  let offset = 0;
  for (let index = 0; index < doc.childCount; index++) {
    const node = doc.child(index);
    const end = offset + node.nodeSize;
    if (clamped < end || index === doc.childCount - 1) {
      return { index, offset, node };
    }
    offset = end;
  }
  return null;
}

/**
 * ブロックの縦位置（上端・下端）とポインタの y から、差し込み先 index（0〜length）を出す。
 * ブロックの上半分なら手前、下半分なら後ろに入れる。
 */
export function dropIndexFromRects(
  rects: readonly { top: number; bottom: number }[],
  y: number,
): number {
  for (let i = 0; i < rects.length; i++) {
    const rect = rects[i]!;
    if (y < (rect.top + rect.bottom) / 2) return i;
  }
  return rects.length;
}

/**
 * from 番目のブロックを、元の並びでの差し込み位置 to（0〜childCount）へ動かす。
 * 動かない場合（同じ場所）は false。
 */
export function moveTopLevelBlock(tr: Transaction, from: number, to: number): boolean {
  const doc = tr.doc;
  const count = doc.childCount;
  if (from < 0 || from >= count || to < 0 || to > count) return false;
  if (to === from || to === from + 1) return false;

  const node = doc.child(from);
  const fromPos = topLevelOffset(doc, from);
  tr.delete(fromPos, fromPos + node.nodeSize);
  const target = to > from ? to - 1 : to;
  tr.insert(topLevelOffset(tr.doc, target), node);
  return true;
}

/**
 * 移動後もカーソル（選択）を同じブロックに残す。
 * テキスト選択はブロック内の相対位置を保ち、それ以外はブロックごと選ぶ。
 */
function reselectMoved(tr: Transaction, from: number, to: number, innerOffset: number | null) {
  const target = to > from ? to - 1 : to;
  const start = topLevelOffset(tr.doc, target);
  const node = tr.doc.child(target);
  if (innerOffset != null && node.isTextblock) {
    const pos = Math.min(start + 1 + innerOffset, start + node.nodeSize - 1);
    tr.setSelection(TextSelection.create(tr.doc, pos));
  } else if (node.type.spec.selectable !== false) {
    tr.setSelection(NodeSelection.create(tr.doc, start));
  }
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    blockMove: {
      /** カーソルのあるブロックを上下に動かす（delta = -1 / 1） */
      moveBlockBy: (delta: -1 | 1) => ReturnType;
    };
  }
}

/** Alt+Shift+↑↓ でブロックを上下に動かす（ドラッグのキーボード版） */
export const BlockMoveKeymap = Extension.create({
  name: "blockMove",
  addCommands() {
    return {
      moveBlockBy:
        (delta) =>
        ({ state, tr, dispatch }) => {
          const { selection } = state;
          const block = topLevelBlockAt(state.doc, selection.from);
          if (!block) return false;
          const to = delta < 0 ? block.index - 1 : block.index + 2;
          if (to < 0 || to > state.doc.childCount) return false;
          if (!dispatch) return true;
          const innerOffset =
            selection instanceof TextSelection && block.node.isTextblock
              ? selection.from - block.offset - 1
              : null;
          if (!moveTopLevelBlock(tr, block.index, to)) return false;
          reselectMoved(tr, block.index, to, innerOffset);
          tr.scrollIntoView();
          return true;
        },
    };
  },
  addKeyboardShortcuts() {
    return {
      "Alt-Shift-ArrowUp": () => this.editor.commands.moveBlockBy(-1),
      "Alt-Shift-ArrowDown": () => this.editor.commands.moveBlockBy(1),
    };
  },
});
