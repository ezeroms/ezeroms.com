/**
 * 空の段落に URL だけを貼ったらリンクカード（YouTube なら動画の埋め込み）にする。
 * Notion のブックマークと同じ動き。文中に貼った URL は今まで通りテキストリンクのまま。
 */
import type { Editor } from "@tiptap/core";
import type { JSONContent } from "@tiptap/core";
import { sanitizeLinkCardAttrs, standaloneUrl } from "@/lib/editor/link-card";
import { youtubeIdFrom } from "@/lib/editor/youtube";

/** カーソルが、ドキュメント直下の空段落にあるか */
export function isInEmptyTopLevelParagraph(editor: Editor): boolean {
  const { selection } = editor.state;
  if (!selection.empty) return false;
  const { $from } = selection;
  return (
    $from.depth === 1 &&
    $from.parent.type.name === "paragraph" &&
    $from.parent.content.size === 0
  );
}

/** 貼り付けたテキストをカードにしたら true（呼び出し側は既定の貼り付けを止める） */
export function pasteUrlAsLinkCard(editor: Editor, text: string): boolean {
  const url = standaloneUrl(text);
  if (!url || !isInEmptyTopLevelParagraph(editor)) return false;
  const videoId = youtubeIdFrom(url);
  if (videoId) return insertBlockHere(editor, { type: "youtube", attrs: { videoId } });
  return insertLinkCardHere(editor, url);
}

/**
 * 空段落にいれば、その段落をブロックに置き換えて後ろに段落を作り、カーソルを移す
 * （続けて文章を書けるように）。そうでなければカーソル位置に入れる。
 */
function insertBlockHere(editor: Editor, block: JSONContent): boolean {
  if (!isInEmptyTopLevelParagraph(editor)) {
    return editor.chain().focus().insertContent(block).run();
  }
  const { $from } = editor.state.selection;
  const from = $from.before();
  const to = $from.after();
  return editor
    .chain()
    .focus()
    .insertContentAt({ from, to }, [block, { type: "paragraph" }])
    // ブロック（葉ノードなので大きさ 1）の直後の段落の中
    .setTextSelection(from + 2)
    .run();
}

/** YouTube の URL から埋め込みを入れる（URL が YouTube でなければ false） */
export function insertYoutubeHere(editor: Editor, rawUrl: string): boolean {
  const videoId = youtubeIdFrom(rawUrl);
  if (!videoId) return false;
  return insertBlockHere(editor, { type: "youtube", attrs: { videoId } });
}

/** URL からリンクカードを入れる */
export function insertLinkCardHere(editor: Editor, rawUrl: string): boolean {
  const attrs = sanitizeLinkCardAttrs({ url: rawUrl });
  if (!attrs) return false;
  return insertBlockHere(editor, { type: "linkCard", attrs });
}
