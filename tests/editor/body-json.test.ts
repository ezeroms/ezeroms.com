// @vitest-environment jsdom
/**
 * 本文 JSON の変換・検証テスト。
 *
 * 「互換性」テストは、ブラウザのエディタ（jsdom 上の本物の Tiptap Editor）で
 * 開いて保存した場合の旧経路と、サーバーの新経路（JSON → 公開 HTML）が
 * 同じ公開 HTML を出すことを確かめる。
 */
import { Editor } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";
import { editorMarkdownToHtml, markdownToHtml } from "@/lib/admin/content";
import {
  editorHtmlToMarkdown,
  markdownToEditorHtml,
} from "@/lib/admin/rich-text";
import {
  BODY_JSON_MAX_BYTES,
  bodyJsonToHtml,
  bodyJsonToMarkdown,
  isBodyJsonEmpty,
  markdownToBodyJson,
  parseBodyJson,
  renderBody,
} from "@/lib/editor/body-json";
import { bodyExtensions, type BodyJson } from "@/lib/editor/extensions";
import { linkCardHtml } from "@/lib/editor/link-card";
import { BODY_CORPUS } from "../fixtures/body-corpus";

const editors: Editor[] = [];
afterEach(() => {
  while (editors.length) editors.pop()!.destroy();
});

function browserEditor(content: string | BodyJson): Editor {
  const editor = new Editor({ extensions: bodyExtensions(), content });
  editors.push(editor);
  return editor;
}

/** これまでの保存経路: エディタで開く → getHTML → turndown → marked */
function legacySaveHtml(md: string): string {
  const editor = browserEditor(markdownToEditorHtml(md));
  return markdownToHtml(editorHtmlToMarkdown(editor.getHTML()));
}

const CARD = {
  url: "https://example.com/post/1",
  title: "記事 <タイトル> & \"引用\"",
  description: "説明文 `code` \\ backslash",
  image: "https://example.com/og.png",
  siteName: "Example",
};

function doc(...content: BodyJson["content"] & object): BodyJson {
  return { type: "doc", content };
}

/**
 * 旧経路では書いた文字が化けていたので、新経路で意図して直したもの。
 * 値は「新経路の公開 HTML に含まれるべき断片」。
 */
const INTENTIONAL_FIXES: Record<string, string[]> = {
  // 旧経路は `1\.` のエスケープを外してしまい、番号付きリスト・箇条書きになっていた
  escapes: ["<p>1. 番号ではない</p>", "<p>* 箇条書きではない</p>"],
  // 旧経路は ```ts の言語名をコードの 1 行目にしてしまい、言語指定も消えていた
  codeFence: ['<pre><code class="language-ts">const a = 1;'],
  mixed: ['<pre><code class="language-bash">echo hi'],
};

describe("互換性: 旧保存経路と新保存経路の公開 HTML が一致する", () => {
  for (const [name, md] of Object.entries(BODY_CORPUS)) {
    if (INTENTIONAL_FIXES[name]) continue;
    it(name, () => {
      const expected = legacySaveHtml(md);
      const actual = bodyJsonToHtml(markdownToBodyJson(md));
      expect(actual).toBe(expected);
    });
  }

  for (const [name, fragments] of Object.entries(INTENTIONAL_FIXES)) {
    it(`${name}: 旧経路の文字化けを直している`, () => {
      const md = BODY_CORPUS[name]!;
      const legacy = legacySaveHtml(md);
      const actual = bodyJsonToHtml(markdownToBodyJson(md));
      expect(actual).not.toBe(legacy);
      for (const fragment of fragments) {
        expect(actual).toContain(fragment);
        expect(legacy).not.toContain(fragment);
      }
    });
  }
});

describe("往復で崩れない", () => {
  for (const [name, md] of Object.entries(BODY_CORPUS)) {
    it(`${name}: JSON → Markdown → JSON が同じ`, () => {
      const first = markdownToBodyJson(md);
      const second = markdownToBodyJson(bodyJsonToMarkdown(first));
      expect(second).toEqual(first);
    });
  }

  it("ブラウザのエディタに JSON を読ませても、そのまま getJSON で返る", () => {
    const json = markdownToBodyJson(BODY_CORPUS.mixed);
    const editor = browserEditor(json);
    expect(editor.getJSON()).toEqual(json);
  });
});

describe("リンクカード", () => {
  const cardDoc = doc(
    { type: "paragraph", content: [{ type: "text", text: "前" }] },
    { type: "linkCard", attrs: CARD },
    { type: "paragraph", content: [{ type: "text", text: "後" }] },
  );

  it("公開 HTML にカードがそのまま入る", () => {
    const html = bodyJsonToHtml(cardDoc);
    expect(html).toContain(linkCardHtml(CARD));
    expect(html).toContain("<p>前</p>");
    expect(html).toContain("<p>後</p>");
    // カードが <p> で包まれない
    expect(html).not.toMatch(/<p>\s*<div class="body-link-card"/);
  });

  it("タイトルや説明は HTML エスケープされる", () => {
    const html = bodyJsonToHtml(cardDoc);
    expect(html).toContain("記事 &lt;タイトル&gt; &amp; &quot;引用&quot;");
    expect(html).not.toContain("<タイトル>");
    // バックスラッシュとバッククォートは Markdown 前処理に巻き込まれない
    expect(html).toContain("&#96;code&#96; &#92; backslash");
  });

  it("Markdown（body_md）から開き直しても属性が復元される", () => {
    const md = bodyJsonToMarkdown(cardDoc);
    const reopened = markdownToBodyJson(md);
    expect(reopened).toEqual(parseOk(cardDoc));
  });

  it("ブラウザのエディタでも同じ JSON・同じ公開 HTML になる", () => {
    const editor = browserEditor(cardDoc);
    expect(editor.getJSON()).toEqual(parseOk(cardDoc));
    const legacy = markdownToHtml(editorHtmlToMarkdown(editor.getHTML()));
    expect(legacy).toBe(bodyJsonToHtml(cardDoc));
  });

  it("insertLinkCard コマンドは不正な URL を拒む", () => {
    const editor = browserEditor("<p></p>");
    expect(editor.commands.insertLinkCard({ url: "javascript:alert(1)" })).toBe(false);
    expect(editor.commands.insertLinkCard({ url: "https://example.com" })).toBe(true);
    expect(editor.getJSON().content?.some((n) => n.type === "linkCard")).toBe(true);
  });

  it("javascript: の URL を持つカードは公開 HTML に出ない", () => {
    const html = bodyJsonToHtml(
      doc({ type: "linkCard", attrs: { ...CARD, url: "javascript:alert(1)" } }),
    );
    expect(html).not.toContain("javascript:");
    expect(html).not.toContain("body-link-card");
  });

  it("画像 URL が http(s) 以外なら画像だけ落とす", () => {
    const html = bodyJsonToHtml(
      doc({ type: "linkCard", attrs: { ...CARD, image: "data:image/png;base64,AAAA" } }),
    );
    expect(html).toContain('class="body-link-card"');
    expect(html).not.toContain("data:image");
    expect(html).not.toContain("<img");
  });

  it("タイトルが無いときはホスト名を出す", () => {
    const html = bodyJsonToHtml(
      doc({ type: "linkCard", attrs: { url: "https://www.example.org/x" } }),
    );
    expect(html).toContain('<span class="body-link-card__title">example.org</span>');
  });
});

function parseOk(input: unknown): BodyJson {
  const result = parseBodyJson(input);
  if (!result.ok) throw new Error(result.error);
  return result.doc;
}

describe("parseBodyJson: 保存 API に来る JSON の検証", () => {
  it("正しいドキュメントは通す", () => {
    expect(parseBodyJson(markdownToBodyJson(BODY_CORPUS.mixed)).ok).toBe(true);
  });

  it.each([
    ["中身の無い doc（エディタは必ず段落を 1 つ持つ）", { type: "doc", content: [] }],
    ["null", null],
    ["文字列", "<p>hi</p>"],
    ["配列", []],
    ["doc 以外のルート", { type: "paragraph", content: [] }],
  ])("%s は拒む", (_label, input) => {
    expect(parseBodyJson(input).ok).toBe(false);
  });

  it("スキーマに無いノードは拒む", () => {
    const result = parseBodyJson(doc({ type: "script", content: [] } as never));
    expect(result.ok).toBe(false);
  });

  it("スキーマに無いマークは拒む", () => {
    const result = parseBodyJson(
      doc({
        type: "paragraph",
        content: [{ type: "text", text: "x", marks: [{ type: "evil" }] }],
      }),
    );
    expect(result.ok).toBe(false);
  });

  it("入れ子のルール違反（段落の中に段落）は拒む", () => {
    const result = parseBodyJson(
      doc({ type: "paragraph", content: [{ type: "paragraph" }] } as never),
    );
    expect(result.ok).toBe(false);
  });

  it("空のテキストノードは拒む", () => {
    const result = parseBodyJson(
      doc({ type: "paragraph", content: [{ type: "text", text: "" }] }),
    );
    expect(result.ok).toBe(false);
  });

  it("大きすぎる本文は拒む", () => {
    const big = "あ".repeat(Math.ceil(BODY_JSON_MAX_BYTES / 3) + 10);
    const result = parseBodyJson(
      doc({ type: "paragraph", content: [{ type: "text", text: big }] }),
    );
    expect(result).toEqual({ ok: false, error: "本文が大きすぎます" });
  });

  it("循環参照でも例外にならず拒む", () => {
    const cyclic: Record<string, unknown> = { type: "doc" };
    cyclic.content = [cyclic];
    expect(parseBodyJson(cyclic).ok).toBe(false);
  });

  it("未知の属性は落として正本にする", () => {
    const result = parseOk(
      doc({ type: "paragraph", attrs: { onclick: "alert(1)" }, content: [{ type: "text", text: "x" }] }),
    );
    expect(JSON.stringify(result)).not.toContain("onclick");
  });
});

describe("isBodyJsonEmpty", () => {
  it.each([
    ["空段落だけ", doc({ type: "paragraph" }, { type: "paragraph" })],
    ["空白だけ", doc({ type: "paragraph", content: [{ type: "text", text: "  " }] })],
  ])("%s は空", (_label, input) => {
    expect(isBodyJsonEmpty(parseOk(input))).toBe(true);
  });

  it.each([
    ["テキスト", doc({ type: "paragraph", content: [{ type: "text", text: "a" }] })],
    ["画像だけ", doc({ type: "image", attrs: { src: "https://e.com/a.jpg" } })],
    ["カードだけ", doc({ type: "linkCard", attrs: CARD })],
    ["区切り線だけ", doc({ type: "horizontalRule" })],
  ])("%s は空ではない", (_label, input) => {
    expect(isBodyJsonEmpty(parseOk(input))).toBe(false);
  });
});

describe("renderBody", () => {
  it("JSON・Markdown・公開 HTML をそろえて返す", () => {
    const json = markdownToBodyJson(BODY_CORPUS.mixed);
    const rendered = renderBody(json);
    expect(rendered.body_json).toBe(json);
    expect(rendered.body_md).toBe(bodyJsonToMarkdown(json));
    expect(rendered.body_html).toBe(editorMarkdownToHtml(rendered.body_md));
  });
});

describe("公開 HTML に書いた文字がそのまま出る", () => {
  function publicHtmlOf(text: string): string {
    return bodyJsonToHtml(
      doc({ type: "paragraph", content: [{ type: "text", text }] }),
    );
  }

  it.each([
    ["山かっこ", "a <tag> b", "<p>a &lt;tag&gt; b</p>"],
    ["実体参照っぽい文字列", "&lt; と &amp;", "<p>&amp;lt; と &amp;amp;</p>"],
    ["アンパサンド", "A & B", "<p>A &amp; B</p>"],
    ["番号っぽい行頭", "1. 番号ではない", "<p>1. 番号ではない</p>"],
    ["箇条書きっぽい行頭", "- 箇条書きではない", "<p>- 箇条書きではない</p>"],
    ["見出しっぽい行頭", "# 見出しではない", "<p># 見出しではない</p>"],
    ["アスタリスク", "2*3*4", "<p>2*3*4</p>"],
    ["アンダースコア", "snake_case_name", "<p>snake_case_name</p>"],
    ["バッククォート", "a `b` c", "<p>a `b` c</p>"],
    ["バックスラッシュ", "C:\\path\\to", "<p>C:\\path\\to</p>"],
  ])("%s", (_label, text, expected) => {
    expect(publicHtmlOf(text).trim()).toBe(expected);
  });

  it("打ち消し線が残る", () => {
    const html = bodyJsonToHtml(
      doc({
        type: "paragraph",
        content: [{ type: "text", text: "消す", marks: [{ type: "strike" }] }],
      }),
    );
    expect(html.trim()).toBe("<p><del>消す</del></p>");
  });
});

describe("空段落の扱い", () => {
  const card = { url: "https://example.com/c", title: "C" };

  it("末尾の空段落（エディタが自動で足すもの）は公開 HTML の空行にしない", () => {
    const html = bodyJsonToHtml(
      doc(
        { type: "codeBlock", content: [{ type: "text", text: "x" }] },
        { type: "paragraph" },
        { type: "paragraph" },
      ),
    );
    expect(html).not.toContain("rt-blank");
    expect(html.trim().endsWith("</pre>")).toBe(true);
  });

  it("文中の空段落（意図した空行）は残す", () => {
    const html = bodyJsonToHtml(
      doc(
        { type: "paragraph", content: [{ type: "text", text: "A" }] },
        { type: "paragraph" },
        { type: "paragraph", content: [{ type: "text", text: "B" }] },
      ),
    );
    expect(html).toContain('<p class="rt-blank"><br></p>');
  });

  it("ブラウザのエディタが末尾に足した空段落も同じく落ちる", () => {
    const editor = browserEditor(doc({ type: "paragraph", content: [{ type: "text", text: "A" }] }, { type: "linkCard", attrs: card }));
    // 何か編集すると TrailingNode が末尾に空段落を足す
    editor.commands.insertContentAt(1, "x");
    const json = editor.getJSON() as BodyJson;
    expect(json.content?.at(-1)?.type).toBe("paragraph");
    const html = bodyJsonToHtml(json);
    expect(html.trim().endsWith("</a></div>")).toBe(true);
  });

  it("カードの隣の空段落は画像と同じく空行にしない", () => {
    const html = bodyJsonToHtml(
      doc(
        { type: "paragraph", content: [{ type: "text", text: "A" }] },
        { type: "paragraph" },
        { type: "linkCard", attrs: card },
        { type: "paragraph" },
        { type: "paragraph", content: [{ type: "text", text: "B" }] },
      ),
    );
    expect(html).not.toContain("rt-blank");
  });
});

describe("エディタ HTML → Markdown（全フォーム共通の変換）", () => {
  it.each([
    ["空段落", "<p></p>"],
    ["属性付きの空段落", '<p style="text-align: left;"></p>'],
    ["改行だけ", '<p style="text-align: left;"><br class="ProseMirror-trailingBreak"></p>'],
    ["空段落が複数", '<p style="text-align: left;"></p><p></p>'],
  ])("%s だけなら空文字", (_label, html) => {
    expect(editorHtmlToMarkdown(html)).toBe("");
  });

  it("属性付きの空段落（文中）を空行として残す", () => {
    expect(
      editorHtmlToMarkdown(
        '<p style="text-align: left;">A</p><p style="text-align: left;"></p><p style="text-align: left;">B</p>',
      ),
    ).toBe("A\n\n&nbsp;\n\nB");
  });

  it("ブラウザのエディタで空行を入れて保存しても、公開 HTML に空行が残る", () => {
    const html = legacySaveHtml(BODY_CORPUS.spacers);
    expect(html.match(/rt-blank/g)).toHaveLength(2);
  });
});
