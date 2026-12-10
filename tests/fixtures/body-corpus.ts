/**
 * 本文の代表的な書き方。互換性テスト（旧保存経路 = 新保存経路）に使う。
 * 実データに出てくる書き方を増やしたら、ここにも足す。
 */
export const BODY_CORPUS: Record<string, string> = {
  plain: "今日は晴れ。\n\n散歩に行った。",
  inlineMarks:
    "**太字** と *斜体* と ~~打ち消し~~ と `code` と [リンク](https://example.com/a?b=1&c=2)。",
  headings: "# 見出し1\n\n本文\n\n## 見出し2\n\n### 見出し3\n\n本文",
  lists:
    "- りんご\n- みかん\n  - 温州\n  - 不知火\n- ぶどう\n\n1. 一つ目\n2. 二つ目\n3. 三つ目",
  quote: "> 引用の一行目\n> 二行目\n\n本文",
  codeFence: "```ts\nconst a = 1;\nconsole.log(`x ${a}`);\n```\n\n後ろの段落",
  codeFenceNoLang: "```\nplain code\n```",
  divider: "前\n\n---\n\n後",
  image: "![](https://cdn.example.com/a.jpg)",
  imageWithCaption: '![代替](https://cdn.example.com/b.jpg "注釈 \\"引用\\" つき")\n\n本文',
  imagesStacked:
    "前文\n\n![](https://cdn.example.com/1.jpg)\n\n![](https://cdn.example.com/2.jpg)\n\n後文",
  video:
    '<video src="https://cdn.example.com/v.mp4" controls playsinline preload="metadata" loop></video>\n\n後文',
  alignCenter: ":::align-center\n中央の段落\n:::\n\n:::align-right\n## 右の見出し\n:::",
  spacers: "一段落目\n\n&nbsp;\n\n&nbsp;\n\n空行のあと",
  spacerBesideImage: "&nbsp;\n\n![](https://cdn.example.com/c.jpg)\n\n&nbsp;\n\n本文",
  hardBreak: "一行目  \n二行目",
  escapes: "1\\. 番号ではない\n\n\\* 箇条書きではない\n\n#ハッシュタグ",
  htmlEntities: "A &amp; B &lt;tag&gt; \"quote\" 'single'",
  japaneseLong:
    "吾輩は猫である。名前はまだ無い。どこで生れたかとんと見当がつかぬ。何でも薄暗いじめじめした所でニャーニャー泣いていた事だけは記憶している。",
  mixed:
    "# タイトル\n\n導入文に **強調** と [リンク](https://example.com)。\n\n![](https://cdn.example.com/m.jpg \"写真\")\n\n- 項目 *a*\n- 項目 `b`\n\n> 引用\n\n```bash\necho hi\n```\n\n---\n\n終わり",
  youtubeShortcode: "[](youtube:dQw4w9WgXcQ)",
  spotifyShortcode: "花火\n\n[Spotify Track](spotify:track/5NsOTUsqq8rjmtCfYzUZL2)",
  autolinkBare: "https://example.com/bare を見て",
};
