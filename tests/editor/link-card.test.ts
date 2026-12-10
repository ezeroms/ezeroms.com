import { describe, expect, it } from "vitest";
import {
  escapeCardHtml,
  linkCardDisplayTitle,
  linkCardHtml,
  normalizeHttpUrl,
  sanitizeLinkCardAttrs,
  standaloneUrl,
  stripLinkCards,
} from "@/lib/editor/link-card";
import { firstImageSrc, htmlToPlainText } from "@/lib/content/html-plain";

describe("normalizeHttpUrl", () => {
  it.each([
    ["https://example.com", "https://example.com/"],
    ["  http://example.com/a?b=1#c  ", "http://example.com/a?b=1#c"],
    ["https://日本語.jp/パス", "https://xn--wgv71a119e.jp/%E3%83%91%E3%82%B9"],
  ])("%s → %s", (input, expected) => {
    expect(normalizeHttpUrl(input)).toBe(expected);
  });

  it.each([
    "javascript:alert(1)",
    "JAVASCRIPT:alert(1)",
    "data:text/html,<script>",
    "vbscript:x",
    "ftp://example.com",
    "mailto:a@example.com",
    "//example.com",
    "/relative",
    "example.com",
    "",
    "https://",
    `https://example.com/${"a".repeat(3000)}`,
  ])("%s は拒む", (input) => {
    expect(normalizeHttpUrl(input)).toBeNull();
  });

  it.each([null, undefined, 1, {}, []])("文字列以外 (%s) は拒む", (input) => {
    expect(normalizeHttpUrl(input)).toBeNull();
  });
});

describe("standaloneUrl: 貼り付けがカード化の対象か", () => {
  it.each([
    ["https://example.com/a", "https://example.com/a"],
    ["\n https://example.com/a \n", "https://example.com/a"],
    ["HTTP://EXAMPLE.COM", "http://example.com/"],
  ])("%j はカードにする", (input, expected) => {
    expect(standaloneUrl(input)).toBe(expected);
  });

  it.each([
    "見て https://example.com",
    "https://example.com と https://example.org",
    "https://example.com\nhttps://example.org",
    "example.com",
    "javascript:alert(1)",
    "",
  ])("%j はカードにしない", (input) => {
    expect(standaloneUrl(input)).toBeNull();
  });
});

describe("sanitizeLinkCardAttrs", () => {
  it("URL が不正なら null", () => {
    expect(sanitizeLinkCardAttrs({ url: "javascript:x" })).toBeNull();
    expect(sanitizeLinkCardAttrs(null)).toBeNull();
  });

  it("文字列以外や制御文字を整える", () => {
    expect(
      sanitizeLinkCardAttrs({
        url: "https://example.com",
        title: "  a\u0000b\n\tc  ",
        description: 42,
        image: "javascript:x",
        siteName: ["x"],
      }),
    ).toEqual({
      url: "https://example.com/",
      title: "a b c",
      description: "",
      image: "",
      siteName: "",
    });
  });

  it("長すぎるテキストは切り詰める", () => {
    const attrs = sanitizeLinkCardAttrs({ url: "https://e.com", title: "x".repeat(1000) });
    expect(attrs?.title.length).toBe(300);
    expect(attrs?.title.endsWith("…")).toBe(true);
  });
});

describe("linkCardHtml", () => {
  const base = { url: "https://example.com/p", title: "T", description: "D", image: "https://example.com/i.png", siteName: "S" };

  it("1 行で、中に div を含まない", () => {
    const html = linkCardHtml(base);
    expect(html).not.toContain("\n");
    expect(html.match(/<div\b/g)).toHaveLength(1);
  });

  it("新しいタブで開き、opener を渡さない", () => {
    expect(linkCardHtml(base)).toContain('target="_blank" rel="noopener noreferrer"');
  });

  it("属性値から抜け出せない", () => {
    const html = linkCardHtml({ ...base, title: '"><script>alert(1)</script>', siteName: "' onmouseover='x" });
    expect(html).not.toContain("<script>");
    expect(html).not.toMatch(/=\s*'x/);
    expect(html).toContain("&quot;&gt;&lt;script&gt;");
  });

  it("説明・画像が無ければその要素を出さない", () => {
    const html = linkCardHtml({ ...base, description: "", image: "" });
    expect(html).not.toContain("body-link-card__description");
    expect(html).not.toContain("<img");
  });

  it("サイト名が無ければホスト名を出す", () => {
    expect(linkCardHtml({ ...base, siteName: "" })).toContain(
      '<span class="body-link-card__site">example.com</span>',
    );
  });

  it("URL が不正なら空文字", () => {
    expect(linkCardHtml({ ...base, url: "javascript:alert(1)" })).toBe("");
  });
});

describe("escapeCardHtml", () => {
  it("HTML と Markdown 前処理で意味を持つ文字を実体参照にする", () => {
    expect(escapeCardHtml(`<>&"'\\\`[]`)).toBe("&lt;&gt;&amp;&quot;&#39;&#92;&#96;&#91;&#93;");
  });
});

describe("linkCardDisplayTitle", () => {
  it("タイトル → ホスト名の順に使う", () => {
    const attrs = sanitizeLinkCardAttrs({ url: "https://www.example.com/a" })!;
    expect(linkCardDisplayTitle(attrs)).toBe("example.com");
    expect(linkCardDisplayTitle({ ...attrs, title: "T" })).toBe("T");
  });
});

describe("公開側の抜粋・サムネイルにカードの中身を混ぜない", () => {
  const card = linkCardHtml({
    url: "https://example.com/p",
    title: "カードのタイトル",
    description: "カードの説明",
    image: "https://example.com/og.png",
    siteName: "S",
  });

  it("stripLinkCards はカードだけ取り除く", () => {
    const html = `<p>前</p>${card}<p>後</p>`;
    expect(stripLinkCards(html)).toBe("<p>前</p> <p>後</p>");
  });

  it("複数のカードを取り除く", () => {
    expect(stripLinkCards(`${card}<p>x</p>${card}`)).toBe(" <p>x</p> ");
  });

  it("抜粋（htmlToPlainText）にカードの文字が入らない", () => {
    const text = htmlToPlainText(`${card}<p>本文です</p>`);
    expect(text).toBe("本文です");
  });

  it("サムネイル（firstImageSrc）にカードの OGP 画像を使わない", () => {
    expect(firstImageSrc(`${card}<p>本文</p>`)).toBeNull();
    expect(
      firstImageSrc(`${card}<p><img src="https://cdn.example.com/own.jpg"></p>`),
    ).toBe("https://cdn.example.com/own.jpg");
  });
});
