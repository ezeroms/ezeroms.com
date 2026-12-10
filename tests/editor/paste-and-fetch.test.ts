// @vitest-environment jsdom
import { Editor } from "@tiptap/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { bodyExtensions } from "@/lib/editor/extensions";
import { fetchLinkCardAttrs, LINK_CARD_OGP_ENDPOINT } from "@/lib/editor/fetch-link-card";
import {
  insertLinkCardHere,
  insertYoutubeHere,
  isInEmptyTopLevelParagraph,
  pasteUrlAsLinkCard,
} from "@/lib/editor/paste-link-card";

const editors: Editor[] = [];
afterEach(() => {
  while (editors.length) editors.pop()!.destroy();
});

function editorWith(html: string): Editor {
  const editor = new Editor({ extensions: bodyExtensions(), content: html });
  editors.push(editor);
  return editor;
}

function types(editor: Editor): string[] {
  const out: string[] = [];
  editor.state.doc.forEach((n) => out.push(n.type.name));
  return out;
}

describe("URL を貼ったらリンクカードにする", () => {
  it("空の段落に URL だけを貼るとカードになり、カードの後ろで書き続けられる", () => {
    const editor = editorWith("<p>前</p><p></p>");
    editor.commands.setTextSelection(editor.state.doc.content.size - 1);
    expect(isInEmptyTopLevelParagraph(editor)).toBe(true);
    expect(pasteUrlAsLinkCard(editor, " https://example.com/post \n")).toBe(true);
    expect(types(editor)).toEqual(["paragraph", "linkCard", "paragraph"]);
    const card = editor.state.doc.child(1);
    expect(card.attrs.url).toBe("https://example.com/post");
    expect(card.attrs.title).toBe("");
    // カーソルはカードの後ろの段落
    expect(editor.state.selection.$from.parent.type.name).toBe("paragraph");
    expect(editor.state.selection.from).toBeGreaterThan(card.nodeSize);
  });

  it("文中に貼ったときはカードにしない", () => {
    const editor = editorWith("<p>見て </p>");
    editor.commands.setTextSelection(4);
    expect(pasteUrlAsLinkCard(editor, "https://example.com")).toBe(false);
    expect(types(editor)).toEqual(["paragraph"]);
  });

  it("リストの中の空項目ではカードにしない", () => {
    const editor = editorWith("<ul><li><p></p></li></ul>");
    editor.commands.setTextSelection(3);
    expect(isInEmptyTopLevelParagraph(editor)).toBe(false);
    expect(pasteUrlAsLinkCard(editor, "https://example.com")).toBe(false);
  });

  it("範囲選択中はカードにしない", () => {
    const editor = editorWith("<p>abc</p>");
    editor.commands.setTextSelection({ from: 1, to: 3 });
    expect(pasteUrlAsLinkCard(editor, "https://example.com")).toBe(false);
  });

  it.each(["見て https://example.com", "javascript:alert(1)", "example.com"])(
    "URL ひとつでない %j はカードにしない",
    (text) => {
      const editor = editorWith("<p></p>");
      expect(pasteUrlAsLinkCard(editor, text)).toBe(false);
      expect(types(editor)).toEqual(["paragraph"]);
    },
  );
});

describe("fetchLinkCardAttrs", () => {
  function jsonResponse(body: unknown, status = 200) {
    return new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  }

  it("OGP API を URL エンコードして呼び、属性を整えて返す", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({
        ok: true,
        title: " タイトル ",
        description: "説明",
        image: "https://example.com/og.png",
        siteName: "Example",
      }),
    );
    const result = await fetchLinkCardAttrs("https://example.com/a?b=1&c=日本", fetchImpl);
    expect(fetchImpl).toHaveBeenCalledWith(
      `${LINK_CARD_OGP_ENDPOINT}?url=${encodeURIComponent("https://example.com/a?b=1&c=%E6%97%A5%E6%9C%AC")}`,
      { credentials: "same-origin" },
    );
    expect(result).toEqual({
      ok: true,
      attrs: {
        url: "https://example.com/a?b=1&c=%E6%97%A5%E6%9C%AC",
        title: "タイトル",
        description: "説明",
        image: "https://example.com/og.png",
        siteName: "Example",
      },
    });
  });

  it("OGP 画像が危険な URL なら落とす", async () => {
    const result = await fetchLinkCardAttrs("https://example.com", async () =>
      jsonResponse({ ok: true, title: "T", image: "javascript:alert(1)" }),
    );
    expect(result?.attrs.image).toBe("");
  });

  it("タイトルが取れなければホスト名にする（開くたびに取り直さないため）", async () => {
    const result = await fetchLinkCardAttrs("https://www.example.com/x", async () =>
      jsonResponse({ ok: true }),
    );
    expect(result).toMatchObject({ ok: true, attrs: { title: "example.com" } });
  });

  it("API がエラーを返したら ok: false だがカードは作れる", async () => {
    const result = await fetchLinkCardAttrs("https://example.com/x", async () =>
      jsonResponse({ error: "Unauthorized" }, 401),
    );
    expect(result).toEqual({
      ok: false,
      error: "Unauthorized",
      attrs: { url: "https://example.com/x", title: "example.com", description: "", image: "", siteName: "" },
    });
  });

  it("通信エラーでも例外にしない", async () => {
    const result = await fetchLinkCardAttrs("https://example.com/x", async () => {
      throw new TypeError("Failed to fetch");
    });
    expect(result).toMatchObject({ ok: false, error: "Failed to fetch" });
  });

  it("JSON でない応答でも例外にしない", async () => {
    const result = await fetchLinkCardAttrs(
      "https://example.com/x",
      async () => new Response("<html>", { status: 502 }),
    );
    expect(result).toMatchObject({ ok: false, error: "HTTP 502" });
  });

  it("URL が不正なら取りに行かず null", async () => {
    const fetchImpl = vi.fn();
    expect(await fetchLinkCardAttrs("javascript:alert(1)", fetchImpl)).toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe("YouTube の URL を貼ったら動画の埋め込みにする", () => {
  it("空の段落に YouTube の URL を貼ると YouTube ブロックになる", () => {
    const editor = editorWith("<p></p>");
    expect(pasteUrlAsLinkCard(editor, "https://youtu.be/dQw4w9WgXcQ")).toBe(true);
    expect(types(editor)).toEqual(["youtube", "paragraph"]);
    expect(editor.state.doc.child(0).attrs.videoId).toBe("dQw4w9WgXcQ");
    expect(editor.state.selection.$from.parent.type.name).toBe("paragraph");
  });

  it("insertYoutubeHere は YouTube 以外の URL を拒む", () => {
    const editor = editorWith("<p></p>");
    expect(insertYoutubeHere(editor, "https://example.com")).toBe(false);
    expect(insertYoutubeHere(editor, "https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toBe(true);
  });

  it("insertLinkCardHere は文中ではカーソル位置に入れる", () => {
    const editor = editorWith("<p>abc</p>");
    editor.commands.setTextSelection(4);
    expect(insertLinkCardHere(editor, "https://example.com")).toBe(true);
    expect(types(editor)).toContain("linkCard");
  });
});
