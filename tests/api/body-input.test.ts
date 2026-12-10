import { describe, expect, it } from "vitest";
import { resolveBodyInput, storedBodyJson } from "@/lib/admin/body-input";
import { markdownToHtml } from "@/lib/admin/content";
import { bodyJsonToHtml, markdownToBodyJson } from "@/lib/editor/body-json";
import { linkCardHtml } from "@/lib/editor/link-card";

const card = {
  url: "https://example.com/a",
  title: "T",
  description: "",
  image: "",
  siteName: "",
};

describe("resolveBodyInput", () => {
  it("body_json があればそれを正本にして Markdown と公開 HTML を作る", () => {
    const json = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "本文" }] },
        { type: "linkCard", attrs: card },
      ],
    };
    const result = resolveBodyInput({ body_json: json, body_md: "無視される" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.body_md).toContain("本文");
    expect(result.body_md).not.toContain("無視される");
    expect(result.body_html).toContain("<p>本文</p>");
    expect(result.body_html).toContain(linkCardHtml(card));
    expect(result.body_html).toBe(bodyJsonToHtml(result.body_json));
  });

  it("空の本文は拒む", () => {
    expect(
      resolveBodyInput({ body_json: { type: "doc", content: [{ type: "paragraph" }] } }),
    ).toEqual({ ok: false, error: "本文を入力してください" });
    expect(resolveBodyInput({})).toEqual({ ok: false, error: "本文を入力してください" });
    expect(resolveBodyInput({ body_md: "   " })).toEqual({
      ok: false,
      error: "本文を入力してください",
    });
  });

  it("不正な body_json は Markdown にフォールバックせず拒む", () => {
    const result = resolveBodyInput({
      body_json: { type: "doc", content: [{ type: "iframe" }] },
      body_md: "代わりにこれ",
    });
    expect(result.ok).toBe(false);
  });

  it("body_md だけ（旧クライアント）なら以前と同じ公開 HTML で、JSON も作る", () => {
    const md = "# 見出し\n\n本文 **太字**";
    const result = resolveBodyInput({ body_md: `  ${md}  ` });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.body_md).toBe(md);
    expect(result.body_html).toBe(markdownToHtml(md));
    expect(result.body_json).toEqual(markdownToBodyJson(md));
  });

  it("body_md が文字列以外なら空扱い", () => {
    expect(resolveBodyInput({ body_md: 123 }).ok).toBe(false);
  });
});

describe("storedBodyJson", () => {
  it("正しい JSON はそのまま返す", () => {
    const json = markdownToBodyJson("本文");
    expect(storedBodyJson(json)).toEqual(json);
  });

  it.each([null, undefined, "", { type: "paragraph" }, { type: "doc", content: [{ type: "x" }] }])(
    "使えない値 %j は null（エディタは Markdown から開く）",
    (raw) => {
      expect(storedBodyJson(raw)).toBeNull();
    },
  );
});

describe("storedBodyJson（管理画面の Server Component から Client に渡す値）", () => {
  const allPlain = (v: unknown): boolean => {
    if (Array.isArray(v)) return v.every(allPlain);
    if (v && typeof v === "object") {
      const proto = Object.getPrototypeOf(v);
      return proto === Object.prototype && Object.values(v).every(allPlain);
    }
    return true;
  };

  it("ふつうのオブジェクトだけでできている（null プロトタイプを含まない）", () => {
    const doc = storedBodyJson({
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "見出し" }] },
        { type: "paragraph", content: [{ type: "text", text: "a", marks: [{ type: "link", attrs: { href: "https://example.com" } }] }] },
        { type: "image", attrs: { src: "/a.png" } },
        { type: "linkCard", attrs: { url: "https://example.com" } },
        { type: "youtube", attrs: { videoId: "dQw4w9WgXcQ" } },
      ],
    });
    expect(doc).not.toBeNull();
    expect(allPlain(doc)).toBe(true);
  });

  it("renderBody の body_json もふつうのオブジェクト", () => {
    const r = resolveBodyInput({ body_json: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "x" }] }] } });
    expect(r.ok && allPlain(r.body_json)).toBe(true);
  });
});
