/**
 * 「/」メニューの項目と絞り込み。実行処理はエディタ側（SlashCommand.tsx）が持つ。
 */

export type SlashItemId =
  | "paragraph"
  | "heading-1"
  | "heading-2"
  | "heading-3"
  | "bullet"
  | "ordered"
  | "quote"
  | "code"
  | "divider"
  | "image"
  | "link-card"
  | "youtube";

export type SlashGroup = "basic" | "structure" | "media";

export type SlashItem = {
  id: SlashItemId;
  group: SlashGroup;
  label: string;
  description: string;
  /** 「#」など、行頭で打てば同じブロックになる書き方 */
  markdown?: string;
  /** 英語・ひらがな・略語。スペース区切り */
  keywords: string;
};

export const SLASH_GROUP_LABELS: Record<SlashGroup, string> = {
  basic: "基本",
  structure: "構成",
  media: "メディア",
};

export const SLASH_ITEMS: readonly SlashItem[] = [
  { id: "paragraph", group: "basic", label: "テキスト", description: "ふつうの段落", keywords: "text paragraph p 本文 段落 てきすと ほんぶん" },
  { id: "heading-1", group: "basic", label: "見出し1", description: "大きな区切り", markdown: "#", keywords: "heading h1 title 見出し みだし" },
  { id: "heading-2", group: "basic", label: "見出し2", description: "中くらいの見出し", markdown: "##", keywords: "heading h2 見出し みだし" },
  { id: "heading-3", group: "basic", label: "見出し3", description: "小さな見出し", markdown: "###", keywords: "heading h3 見出し みだし" },
  { id: "bullet", group: "basic", label: "箇条書き", description: "点で並べる", markdown: "-", keywords: "bullet list ul リスト 箇条書き かじょうがき りすと" },
  { id: "ordered", group: "basic", label: "番号付きリスト", description: "順番のある手順", markdown: "1.", keywords: "numbered ordered list ol 番号 リスト ばんごう りすと" },
  { id: "quote", group: "structure", label: "引用", description: "言葉を引用する", markdown: ">", keywords: "quote blockquote 引用 いんよう" },
  { id: "code", group: "structure", label: "コード", description: "コードを書く", markdown: "```", keywords: "code snippet pre コード こーど" },
  { id: "divider", group: "structure", label: "区切り線", description: "話題の切れ目", markdown: "---", keywords: "divider hr line rule 線 区切り くぎりせん" },
  { id: "image", group: "media", label: "画像・動画", description: "ファイルをアップロード", keywords: "image picture photo video movie 画像 写真 動画 がぞう しゃしん どうが" },
  { id: "youtube", group: "media", label: "YouTube", description: "動画を埋め込む", keywords: "youtube video movie embed 動画 埋め込み ゆーちゅーぶ どうが" },
  { id: "link-card", group: "media", label: "リンクカード", description: "URL をカードで見せる", keywords: "link card bookmark url ogp embed リンク カード ブックマーク 埋め込み りんく かーど" },
];

function normalize(text: string): string {
  return text.normalize("NFKC").toLowerCase().trim();
}

/**
 * 「/」の後に打った文字で絞り込む。
 * ラベルの前方一致 → ラベル・キーワードの部分一致 の順に並べる。
 */
export function filterSlashItems(
  query: string,
  options: { hasUpload?: boolean } = {},
): SlashItem[] {
  const available = SLASH_ITEMS.filter(
    (item) => item.id !== "image" || options.hasUpload,
  );
  const q = normalize(query);
  if (!q) return [...available];

  const prefix: SlashItem[] = [];
  const partial: SlashItem[] = [];
  for (const item of available) {
    const label = normalize(item.label);
    const haystack = `${label} ${normalize(item.keywords)} ${item.markdown ?? ""}`;
    if (label.startsWith(q) || item.keywords.split(" ").some((k) => normalize(k).startsWith(q))) {
      prefix.push(item);
    } else if (haystack.includes(q)) {
      partial.push(item);
    }
  }
  return [...prefix, ...partial];
}

/** 連続する同じグループをまとめる（キーボード移動用の通し番号つき） */
export function groupSlashItems(
  items: readonly SlashItem[],
): { group: SlashGroup; items: { item: SlashItem; index: number }[] }[] {
  const groups: { group: SlashGroup; items: { item: SlashItem; index: number }[] }[] = [];
  items.forEach((item, index) => {
    const last = groups[groups.length - 1];
    if (last && last.group === item.group) last.items.push({ item, index });
    else groups.push({ group: item.group, items: [{ item, index }] });
  });
  return groups;
}

/** 上下キーでの移動（端で折り返す） */
export function moveSlashIndex(current: number, delta: number, length: number): number {
  if (length <= 0) return 0;
  return (((current + delta) % length) + length) % length;
}
