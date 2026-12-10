// @vitest-environment jsdom
import { Editor } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";
import {
  BlockMoveKeymap,
  dropIndexFromRects,
  moveTopLevelBlock,
  topLevelBlockAt,
  topLevelOffset,
} from "@/lib/editor/block-move";
import { bodyExtensions } from "@/lib/editor/extensions";
import {
  SLASH_ITEMS,
  filterSlashItems,
  groupSlashItems,
  moveSlashIndex,
} from "@/lib/editor/slash-items";

const editors: Editor[] = [];
afterEach(() => {
  while (editors.length) editors.pop()!.destroy();
});

function editorWith(html: string): Editor {
  const editor = new Editor({ extensions: bodyExtensions(), content: html });
  editors.push(editor);
  return editor;
}

function texts(editor: Editor): string[] {
  const out: string[] = [];
  editor.state.doc.forEach((node) => out.push(node.type.name === "linkCard" ? `card:${node.attrs.url}` : node.textContent));
  return out;
}

describe("filterSlashItems", () => {
  const ids = (q: string, hasUpload = true) => filterSlashItems(q, { hasUpload }).map((i) => i.id);

  it("何も打っていなければ全部（アップロード先が無ければ画像は出さない）", () => {
    expect(ids("")).toEqual(SLASH_ITEMS.map((i) => i.id));
    expect(ids("", false)).not.toContain("image");
  });

  it.each([
    ["見出し", ["heading-1", "heading-2", "heading-3"]],
    ["みだし", ["heading-1", "heading-2", "heading-3"]],
    ["h2", ["heading-2"]],
    ["りんく", ["link-card"]],
    ["ゆーちゅーぶ", ["youtube"]],
    ["card", ["link-card"]],
    ["ｃａｒｄ", ["link-card"]],
    ["CODE", ["code"]],
    ["---", ["divider"]],
  ])("%s → %j", (query, expected) => {
    expect(ids(query)).toEqual(expected);
  });

  it("前方一致が部分一致より先に来る", () => {
    // 「リスト」は箇条書き・番号付きリストのキーワード前方一致
    const result = ids("リスト");
    expect(result.slice(0, 2).sort()).toEqual(["bullet", "ordered"]);
  });

  it("該当なしは空", () => {
    expect(ids("zzzz")).toEqual([]);
  });
});

describe("groupSlashItems / moveSlashIndex", () => {
  it("グループにまとめても通し番号は元の並び", () => {
    const groups = groupSlashItems(filterSlashItems("", { hasUpload: true }));
    expect(groups.map((g) => g.group)).toEqual(["basic", "structure", "media"]);
    const flat = groups.flatMap((g) => g.items.map((x) => x.index));
    expect(flat).toEqual(flat.map((_, i) => i));
  });

  it.each([
    [0, 1, 3, 1],
    [2, 1, 3, 0],
    [0, -1, 3, 2],
    [0, 1, 0, 0],
  ])("current=%i delta=%i length=%i → %i", (current, delta, length, expected) => {
    expect(moveSlashIndex(current, delta, length)).toBe(expected);
  });
});

describe("ブロック移動", () => {
  const html = "<p>A</p><p>B</p><p>C</p><p>D</p>";

  it("topLevelOffset / topLevelBlockAt", () => {
    const { doc } = editorWith(html).state;
    expect(topLevelOffset(doc, 0)).toBe(0);
    expect(topLevelOffset(doc, 2)).toBe(6);
    expect(topLevelBlockAt(doc, 0)?.index).toBe(0);
    expect(topLevelBlockAt(doc, 4)?.index).toBe(1);
    expect(topLevelBlockAt(doc, 999)?.index).toBe(3);
    expect(topLevelBlockAt(doc, -5)?.index).toBe(0);
  });

  it("入れ子（リストの中）の位置でも直下のブロックを返す", () => {
    const { doc } = editorWith("<p>A</p><ul><li><p>x</p></li><li><p>y</p></li></ul><p>B</p>").state;
    const insideList = 3 + 4; // リスト内のテキスト付近
    const block = topLevelBlockAt(doc, insideList);
    expect(block?.index).toBe(1);
    expect(block?.node.type.name).toBe("bulletList");
  });

  it.each([
    [0, 2, ["B", "A", "C", "D"]],
    [0, 4, ["B", "C", "D", "A"]],
    [3, 0, ["D", "A", "B", "C"]],
    [2, 1, ["A", "C", "B", "D"]],
  ])("%i 番目を %i へ", (from, to, expected) => {
    const editor = editorWith(html);
    const { tr } = editor.state;
    expect(moveTopLevelBlock(tr, from, to)).toBe(true);
    editor.view.dispatch(tr);
    expect(texts(editor)).toEqual(expected);
  });

  it.each([
    [1, 1],
    [1, 2],
    [-1, 0],
    [0, 9],
    [9, 0],
  ])("動かない・範囲外 (%i → %i) は false で文書を変えない", (from, to) => {
    const editor = editorWith(html);
    const { tr } = editor.state;
    expect(moveTopLevelBlock(tr, from, to)).toBe(false);
    expect(tr.docChanged).toBe(false);
  });

  it("リンクカードや画像のような atom ブロックも動かせる", () => {
    const editor = editorWith("<p>A</p><p>B</p>");
    editor.commands.setContent({
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "A" }] },
        { type: "linkCard", attrs: { url: "https://example.com/" } },
        { type: "paragraph", content: [{ type: "text", text: "B" }] },
      ],
    });
    const { tr } = editor.state;
    moveTopLevelBlock(tr, 1, 0);
    editor.view.dispatch(tr);
    expect(texts(editor)).toEqual(["card:https://example.com/", "A", "B"]);
  });

  it("移動は 1 回の取り消しで元に戻る", () => {
    const editor = editorWith(html);
    const { tr } = editor.state;
    moveTopLevelBlock(tr, 0, 4);
    editor.view.dispatch(tr);
    editor.commands.undo();
    expect(texts(editor)).toEqual(["A", "B", "C", "D"]);
  });
});

describe("dropIndexFromRects", () => {
  const rects = [
    { top: 0, bottom: 20 },
    { top: 20, bottom: 60 },
    { top: 60, bottom: 80 },
  ];
  it.each([
    [-10, 0],
    [5, 0],
    [15, 1],
    [39, 1],
    [41, 2],
    [79, 3],
    [500, 3],
  ])("y=%i → %i", (y, expected) => {
    expect(dropIndexFromRects(rects, y)).toBe(expected);
  });

  it("ブロックが無ければ 0", () => {
    expect(dropIndexFromRects([], 10)).toBe(0);
  });
});

describe("Alt+Shift+↑↓ のブロック移動（moveBlockBy）", () => {
  function withKeymap(html: string): Editor {
    const editor = new Editor({
      extensions: bodyExtensions({ extra: [BlockMoveKeymap] }),
      content: html,
    });
    editors.push(editor);
    return editor;
  }

  it("カーソルのある段落を下へ動かし、カーソル位置も保つ", () => {
    const editor = withKeymap("<p>A</p><p>Bcd</p><p>C</p>");
    // 「Bcd」の c の前（段落 1 の内側 offset 1）
    editor.commands.setTextSelection(topLevelOffset(editor.state.doc, 1) + 2);
    expect(editor.commands.moveBlockBy(1)).toBe(true);
    expect(texts(editor)).toEqual(["A", "C", "Bcd"]);
    const { from } = editor.state.selection;
    expect(from).toBe(topLevelOffset(editor.state.doc, 2) + 2);
  });

  it("上へ動かす", () => {
    const editor = withKeymap("<p>A</p><p>B</p><p>C</p>");
    editor.commands.setTextSelection(topLevelOffset(editor.state.doc, 2) + 1);
    editor.commands.moveBlockBy(-1);
    expect(texts(editor)).toEqual(["A", "C", "B"]);
  });

  it("端ではそれ以上動かない", () => {
    const editor = withKeymap("<p>A</p><p>B</p>");
    editor.commands.setTextSelection(1);
    expect(editor.commands.moveBlockBy(-1)).toBe(false);
    editor.commands.setTextSelection(topLevelOffset(editor.state.doc, 1) + 1);
    expect(editor.commands.moveBlockBy(1)).toBe(false);
    expect(texts(editor)).toEqual(["A", "B"]);
  });

  it("リストの中にカーソルがあってもリスト全体を動かす", () => {
    const editor = withKeymap("<p>A</p><ul><li><p>x</p></li><li><p>y</p></li></ul>");
    editor.commands.setTextSelection(topLevelOffset(editor.state.doc, 1) + 3);
    editor.commands.moveBlockBy(-1);
    expect(editor.state.doc.child(0).type.name).toBe("bulletList");
    expect(editor.state.doc.child(1).textContent).toBe("A");
  });

  it("選んだリンクカードを動かすと、カードを選んだままになる", () => {
    // 末尾がカードだと TrailingNode が空段落を足すので、カードを真ん中に置く
    const editor = withKeymap("<p>A</p>");
    editor.commands.setContent({
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "A" }] },
        { type: "linkCard", attrs: { url: "https://example.com/" } },
        { type: "paragraph", content: [{ type: "text", text: "B" }] },
      ],
    });
    editor.commands.setNodeSelection(topLevelOffset(editor.state.doc, 1));
    editor.commands.moveBlockBy(-1);
    expect(texts(editor)).toEqual(["card:https://example.com/", "A", "B"]);
    expect(editor.state.selection.from).toBe(0);
    expect((editor.state.selection as { node?: { type: { name: string } } }).node?.type.name).toBe("linkCard");
  });
});
