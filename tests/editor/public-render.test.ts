/**
 * 公開ページの最終出力（DB の body_html → sanitizeBody）まで通したテスト。
 */
import { describe, expect, it } from "vitest";
import { bodyJsonToHtml } from "@/lib/editor/body-json";
import type { BodyJson } from "@/lib/editor/extensions";
import { linkCardHtml } from "@/lib/editor/link-card";
import { repairLiteralMarkdownInHtml } from "@/lib/content/legacy-markdown";
import { sanitizeBody } from "@/lib/html";

function doc(...content: NonNullable<BodyJson["content"]>): BodyJson {
  return { type: "doc", content };
}

const card = {
  url: "https://example.com/post",
  title: "記事タイトル",
  description: "説明",
  image: "https://example.com/og.png",
  siteName: "Example",
};

function publicHtml(input: BodyJson): string {
  return sanitizeBody(bodyJsonToHtml(input));
}

describe("リンクカードが公開ページに出る", () => {
  it("カードの構造・クラス・リンク・画像が残る", () => {
    const html = publicHtml(doc({ type: "linkCard", attrs: card }));
    expect(html).toContain('<div class="body-link-card">');
    expect(html).toContain('class="body-link-card__link"');
    expect(html).toContain('href="https://example.com/post"');
    expect(html).toContain('target="_blank"');
    expect(html).toMatch(/rel="[^"]*noopener[^"]*"/);
    expect(html).toContain('<span class="body-link-card__title">記事タイトル</span>');
    expect(html).toContain('<span class="body-link-card__description">説明</span>');
    expect(html).toContain('<img src="https://example.com/og.png"');
  });

  it("YouTube の URL のカードは、勝手に動画埋め込みにならない", () => {
    const html = publicHtml(
      doc({ type: "linkCard", attrs: { ...card, url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" } }),
    );
    expect(html).toContain('class="body-link-card"');
    expect(html).not.toContain("<iframe");
  });

  it("タイトルに Markdown っぽい文字があっても本文全体が壊れない", () => {
    const html = publicHtml(
      doc(
        { type: "paragraph", content: [{ type: "text", text: "前" }] },
        { type: "linkCard", attrs: { ...card, title: "![画像](x) ```code``` [a](<b>)" } },
        { type: "paragraph", content: [{ type: "text", text: "後" }] },
      ),
    );
    expect(html).toContain('class="body-link-card"');
    expect(html).toContain("<p>前</p>");
    expect(html).toContain("<p>後</p>");
  });

  it("javascript: の URL は公開ページに出ない（保存 → 表示のどこかで落ちる）", () => {
    const raw = linkCardHtml({ ...card, url: "https://example.com" }).replace(
      "https://example.com/",
      "javascript:alert(1)",
    );
    expect(sanitizeBody(raw)).not.toContain("javascript:");
  });
});

describe("書いた装飾が公開ページまで残る", () => {
  it("打ち消し線", () => {
    const html = publicHtml(
      doc({ type: "paragraph", content: [{ type: "text", text: "消す", marks: [{ type: "strike" }] }] }),
    );
    expect(html).toMatch(/<(del|s)>消す<\/(del|s)>/);
  });

  it("山かっこ", () => {
    const html = publicHtml(doc({ type: "paragraph", content: [{ type: "text", text: "a <b> c" }] }));
    expect(html).toContain("a &lt;b&gt; c");
  });
});

describe("レガシー記事の修復で画像が消えない", () => {
  it("生 Markdown が残った HTML を直しても <img> は残る", () => {
    const html =
      '<p>[</p>\n<p><img src="/images/a.png" alt=""></p>\n<p>](<a href="https://e.com">https://e.com</a>)</p>\n' +
      '<p><img src="/images/b.png" alt="（注釈）"></p>\n<p><i>斜体</i> と <b>太字</b><br>改行</p>';
    const repaired = repairLiteralMarkdownInHtml(html);
    expect(repaired).toContain('src="/images/a.png"');
    expect(repaired).toContain('src="/images/b.png"');
    expect(sanitizeBody(html)).toContain('src="/images/b.png"');
  });
});

describe("埋め込みの書き方（ショートコード）が残る", () => {
  it("[曲名](spotify:track/…) は Spotify の埋め込みになる", async () => {
    const { markdownToBodyJson } = await import("@/lib/editor/body-json");
    const json = markdownToBodyJson("[Spotify Track](spotify:track/5NsOTUsqq8rjmtCfYzUZL2)");
    expect(JSON.stringify(json)).toContain("spotify:track/5NsOTUsqq8rjmtCfYzUZL2");
    expect(publicHtml(json)).toContain('src="https://open.spotify.com/embed/track/5NsOTUsqq8rjmtCfYzUZL2');
  });

  it("javascript: のようなスキームは引き続きリンクにしない", () => {
    const html = publicHtml(
      doc({
        type: "paragraph",
        content: [{ type: "text", text: "x", marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }] }],
      }),
    );
    expect(html).not.toContain("javascript:");
  });
});

describe("CSS クラス名", () => {
  it("About ページの .link-card（連絡先リンク）と衝突しない", () => {
    const html = publicHtml(doc({ type: "linkCard", attrs: card }));
    expect(html).not.toMatch(/class="link-card[\s"_]/);
  });
});
