// @vitest-environment jsdom
import { Editor } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";
import { htmlToEditableMarkdown, markdownToHtml } from "@/lib/admin/content";
import { bodyJsonToHtml, bodyJsonToMarkdown, markdownToBodyJson } from "@/lib/editor/body-json";
import { bodyExtensions, type BodyJson } from "@/lib/editor/extensions";
import { checkMigration } from "@/lib/editor/migration-check";
import { youtubeIdFrom } from "@/lib/editor/youtube";
import { sanitizeBody } from "@/lib/html";

const ID = "dQw4w9WgXcQ";
const editors: Editor[] = [];
afterEach(() => {
  while (editors.length) editors.pop()!.destroy();
});

function youtubeNodes(json: BodyJson): string[] {
  return (json.content ?? []).filter((n) => n.type === "youtube").map((n) => n.attrs?.videoId as string);
}

describe("youtubeIdFrom", () => {
  it.each([
    [`youtube:${ID}`, ID],
    [`https://www.youtube.com/watch?v=${ID}&t=10`, ID],
    [`https://youtu.be/${ID}`, ID],
    [`https://www.youtube.com/shorts/${ID}`, ID],
    [`https://www.youtube.com/embed/${ID}`, ID],
    [`https://www.youtube-nocookie.com/embed/${ID}?rel=0`, ID],
  ])("%s → %s", (input, expected) => {
    expect(youtubeIdFrom(input)).toBe(expected);
  });

  it.each(["youtube:short", "youtube:<script>xx", "https://example.com/watch?v=" + ID, "", null])(
    "%j は null",
    (input) => {
      expect(youtubeIdFrom(input as string)).toBeNull();
    },
  );
});

describe("既存記事の YouTube が消えない", () => {
  it("`[](youtube:ID)` は YouTube ブロックになる", () => {
    const json = markdownToBodyJson(`前\n\n[](youtube:${ID})\n\n後`);
    expect(youtubeNodes(json)).toEqual([ID]);
    expect(json.content?.map((n) => n.type)).toEqual(["paragraph", "youtube", "paragraph"]);
  });

  it("保存された生の <iframe> を管理画面で開いても動画が残る（以前は消えていた）", () => {
    const stored =
      `<p>前</p>\n<iframe src="https://www.youtube.com/embed/${ID}" allowfullscreen loading="lazy"></iframe>\n\n<p>後</p>\n`;
    const md = htmlToEditableMarkdown(stored);
    expect(md).toContain(`[](youtube:${ID})`);
    const json = markdownToBodyJson(md);
    expect(youtubeNodes(json)).toEqual([ID]);
  });

  it("div.youtube-embed（公開側の埋め込み HTML）も読み込める", () => {
    const stored = markdownToHtml(`[](youtube:${ID})`);
    expect(stored).toContain('class="youtube-embed"');
    expect(youtubeNodes(markdownToBodyJson(htmlToEditableMarkdown(stored)))).toEqual([ID]);
  });

  it("移行チェックで、iframe の記事の公開表示が変わらない", () => {
    const stored = `<p>見て</p>\n<iframe src="https://www.youtube.com/embed/${ID}" allowfullscreen loading="lazy"></iframe>\n\n<p>笑った</p>\n`;
    const check = checkMigration(htmlToEditableMarkdown(stored), stored);
    expect(check).toMatchObject({ error: null, textChanged: false, mediaChanged: false, linksChanged: false });
  });

  it("保存は `[](youtube:ID)` のままで、公開ページでは埋め込みになる", () => {
    const json: BodyJson = { type: "doc", content: [{ type: "youtube", attrs: { videoId: ID } }] };
    expect(bodyJsonToMarkdown(json)).toBe(`[](youtube:${ID})`);
    const html = sanitizeBody(bodyJsonToHtml(json));
    expect(html).toContain('<div class="youtube-embed">');
    expect(html).toContain(`src="https://www.youtube-nocookie.com/embed/${ID}"`);
  });

  it("不正な ID のブロックは公開ページに出ない", () => {
    const json: BodyJson = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "a" }] },
        { type: "youtube", attrs: { videoId: '"><script>' } },
      ],
    };
    const html = bodyJsonToHtml(json);
    expect(html).not.toContain("script");
    expect(html).not.toContain("iframe");
  });
});

describe("エディタでの挿入", () => {
  function editorWith(html: string) {
    const editor = new Editor({ extensions: bodyExtensions(), content: html });
    editors.push(editor);
    return editor;
  }

  it("insertYoutube は URL から入れられ、不正な URL は拒む", () => {
    const editor = editorWith("<p></p>");
    expect(editor.commands.insertYoutube("https://example.com")).toBe(false);
    expect(editor.commands.insertYoutube(`https://youtu.be/${ID}`)).toBe(true);
    expect(youtubeNodes(editor.getJSON() as BodyJson)).toEqual([ID]);
  });

  it("ブラウザのエディタでも同じ JSON・同じ公開 HTML", () => {
    const json = markdownToBodyJson(`[](youtube:${ID})\n\n本文`);
    const editor = editorWith("<p></p>");
    editor.commands.setContent(json);
    expect(youtubeNodes(editor.getJSON() as BodyJson)).toEqual([ID]);
    expect(bodyJsonToHtml(editor.getJSON() as BodyJson)).toBe(bodyJsonToHtml(json));
  });
});
