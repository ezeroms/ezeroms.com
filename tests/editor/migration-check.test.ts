import { describe, expect, it } from "vitest";
import { htmlToEditableMarkdown, markdownToHtml } from "@/lib/admin/content";
import { checkMigration } from "@/lib/editor/migration-check";
import { BODY_CORPUS } from "../fixtures/body-corpus";

describe("checkMigration: 既存記事の移行チェック", () => {
  for (const [name, md] of Object.entries(BODY_CORPUS)) {
    it(`${name}: 文字・画像・リンクが失われない`, () => {
      const stored = markdownToHtml(md);
      const check = checkMigration(md, stored);
      expect(check.error).toBeNull();
      expect(check.json?.type).toBe("doc");
      expect(check.mediaChanged).toBe(false);
      expect(check.linksChanged).toBe(false);
    });
  }

  it("column のように公開 HTML から Markdown に戻して開く記事でも失われない", () => {
    const stored = markdownToHtml(BODY_CORPUS.mixed);
    const check = checkMigration(htmlToEditableMarkdown(stored), stored);
    expect(check.error).toBeNull();
    expect(check.textChanged).toBe(false);
    expect(check.mediaChanged).toBe(false);
    expect(check.linksChanged).toBe(false);
  });

  it("文字が変わる行を検出できる", () => {
    const check = checkMigration("こんにちは", "<p>こんばんは</p>");
    expect(check.textChanged).toBe(true);
    expect(check.sameAsStored).toBe(false);
  });

  it("画像が消える行を検出できる", () => {
    const check = checkMigration("本文", '<p>本文</p><p><img src="https://e.com/a.jpg"></p>');
    expect(check.mediaChanged).toBe(true);
  });

  it("リンク先が変わる行を検出できる", () => {
    const check = checkMigration("[a](https://e.com/new)", '<p><a href="https://e.com/old">a</a></p>');
    expect(check.linksChanged).toBe(true);
  });

  it("変わらない行は完全一致として扱う", () => {
    const md = "本文 **太字**";
    const check = checkMigration(md, markdownToHtml(md));
    expect(check).toMatchObject({ sameAsStored: true, textChanged: false, mediaChanged: false, linksChanged: false });
  });
});
