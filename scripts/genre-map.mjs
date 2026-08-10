/**
 * Yahoo!ショッピングが返す実カテゴリ名を、サイトのジャンルに割り当てる。
 *
 * 検索キーワード基準で割り当てると、「フィギュア」で検索して出てきた
 * Figmaのデザイン書がフィギュア扱いになるなど実態と食い違う。
 * カテゴリ名はAPIが返す事実なので、そちらを正とする。
 *
 * どのパターンにも当てはまらない商品（工業部品、日用品、家電など）は
 * このサイトの対象外として掲載しない。
 */
const RULES = [
  { key: "trading-card", pattern: /トレーディングカード/ },
  { key: "figure", pattern: /フィギュア|人形/ },
  // 「邦楽の音楽映像ソフト」のようにDVDでもアーティストの音楽作品は music に寄せる
  { key: "music", pattern: /音楽ソフト|K-POP|音楽映像/ },
  { key: "bluray", pattern: /映像ソフト|テレビドラマ/ },
  { key: "game", pattern: /用ソフト|テレビゲーム|ゲーム設定資料集|用周辺機器|ゲーム機本体|NINTENDO|PS[0-9]|プレイステーション/ },
  { key: "book", pattern: /の本|コミック|写真集|作品集|文庫|マンガ論|画集/ },
  { key: "goods", pattern: /コレクション、趣味|ヒーロー遊び|ゲーム、おもちゃ|キャラクターグッズ|ブロック|ミニカー|模型|プラモデル/ },
]

export const GENRE_LABELS = {
  "trading-card": "トレーディングカード",
  figure: "フィギュア",
  game: "ゲーム",
  bluray: "DVD・Blu-ray",
  book: "本・コミック",
  music: "CD・音楽",
  goods: "プレミアグッズ",
}

/** 対象ジャンルに当てはまらなければ null（＝掲載しない） */
export function resolveGenre(categoryName) {
  if (!categoryName) return null
  return RULES.find((rule) => rule.pattern.test(categoryName))?.key ?? null
}
