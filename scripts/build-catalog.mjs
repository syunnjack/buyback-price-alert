/**
 * せどり向けの価格差カタログをビルド時に生成する。
 *
 * なぜビルド時か:
 *   Yahoo!ショッピングAPIは CORS ヘッダを返さないため、静的サイトの
 *   ブラウザから直接は呼べない。楽天APIも Referer を登録URLで検証する。
 *   よってサーバを持たない構成では、ビルド時に取得して静的JSONにするのが唯一の手。
 *   結果として全商品ページが静的HTMLになり、検索エンジンにも中身が見える。
 *
 * 取得できるもの / できないもの:
 *   ○ Yahoo!ショッピングの同一JANにおける全出品者の実価格（新品・中古とも）
 *   ○ 出品者名（駿河屋・ブックオフ等の中古業者もYahoo出店分は取れる）
 *   ○ 楽天ブックスの実価格（本・DVD・CD・ゲーム）
 *   × Amazon（PA-API未取得）、楽天市場（IchibaItem未提供）、メルカリ（公開APIなし）
 *
 * したがって本カタログが示すのは「同一JANの出品者間価格差」であり、
 * 確定利益ではない。UI側でもそう表示すること。
 */
import { writeFile, mkdir } from "node:fs/promises"
import { dirname, join } from "node:path"
import { resolveGenre, GENRE_LABELS } from "./genre-map.mjs"
import { fileURLToPath } from "node:url"

const root = join(dirname(fileURLToPath(import.meta.url)), "..")

const YAHOO_APP_ID = process.env.YAHOO_CLIENT_ID
const RAKUTEN_APP_ID = process.env.RAKUTEN_APPLICATION_ID || process.env.RAKUTEN_APP_ID
const RAKUTEN_ACCESS_KEY = process.env.RAKUTEN_ACCESS_KEY
const RAKUTEN_AFFILIATE_ID = process.env.RAKUTEN_AFFILIATE_ID
const RAKUTEN_ORIGIN = process.env.RAKUTEN_ALLOWED_ORIGIN || "https://dvdjan.jp"

if (!YAHOO_APP_ID) throw new Error("YAHOO_CLIENT_ID が必要です")

const YAHOO_ENDPOINT = "https://shopping.yahooapis.jp/ShoppingWebService/V3/itemSearch"
const RAKUTEN_BOOKS_ENDPOINT = "https://openapi.rakuten.co.jp/services/api/BooksDVD/Search/20170404"

const REQUEST_INTERVAL_MS = 900
/** 出品者がこれ未満だと価格差を語れないので載せない */
const MIN_SELLERS = 3
/** 最安と中央値の差がこの割合未満なら、仕入れ候補として意味が薄い */
const MIN_SPREAD_RATIO = 0.12

// 検索キーワードは実在のジャンル語。カテゴリIDはAPIが返す値をそのまま使い、こちらでは決め打ちしない。
const GENRE_SEEDS = [
  { key: "trading-card", label: "トレーディングカード", queries: ["ポケモンカード BOX", "遊戯王 BOX", "ワンピースカード BOX", "MTG BOX", "デュエルマスターズ BOX"] },
  { key: "figure", label: "フィギュア", queries: ["フィギュア 限定", "ねんどろいど", "figma", "一番くじ フィギュア", "スケールフィギュア"] },
  { key: "game", label: "ゲーム", queries: ["Nintendo Switch ソフト", "PS5 ソフト", "Switch 限定版", "レトロゲーム ソフト"] },
  { key: "bluray", label: "DVD・Blu-ray", queries: ["Blu-ray BOX", "DVD BOX", "アニメ Blu-ray 初回限定"] },
  { key: "book", label: "本・コミック", queries: ["コミック 全巻セット", "画集", "写真集", "専門書"] },
  { key: "music", label: "CD・音楽", queries: ["CD 初回限定盤", "アナログレコード", "ライブ Blu-ray"] },
  { key: "goods", label: "プレミアグッズ", queries: ["限定 グッズ", "アニメ グッズ 限定", "イベント限定 グッズ", "アクリルスタンド 限定"] },
]

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function yahooSearch(params) {
  const query = new URLSearchParams({ appid: YAHOO_APP_ID, ...params })
  const response = await fetch(`${YAHOO_ENDPOINT}?${query}`, { signal: AbortSignal.timeout(20000) })
  if (response.status === 429) {
    await wait(6000)
    return yahooSearch(params)
  }
  if (!response.ok) throw new Error(`Yahoo HTTP ${response.status}`)
  const json = await response.json()
  return json.hits || []
}

/** 楽天ブックスに同じJANがあれば、その価格も比較対象に加える */
async function rakutenBooksByJan(jan) {
  if (!RAKUTEN_APP_ID) return null
  const params = new URLSearchParams({
    applicationId: RAKUTEN_APP_ID,
    format: "json",
    formatVersion: "2",
    jan,
    hits: "1",
  })
  if (RAKUTEN_ACCESS_KEY) params.set("accessKey", RAKUTEN_ACCESS_KEY)
  if (RAKUTEN_AFFILIATE_ID) params.set("affiliateId", RAKUTEN_AFFILIATE_ID)
  try {
    const response = await fetch(`${RAKUTEN_BOOKS_ENDPOINT}?${params}`, {
      headers: { Origin: RAKUTEN_ORIGIN, Referer: `${RAKUTEN_ORIGIN}/` },
      signal: AbortSignal.timeout(15000),
    })
    if (!response.ok) return null
    const data = await response.json()
    const item = data.Items?.[0]
    if (!item?.title || typeof item.itemPrice !== "number") return null
    return {
      source: "楽天ブックス",
      price: item.itemPrice,
      url: item.affiliateUrl || item.itemUrl,
      title: item.title,
      image: item.largeImageUrl || item.mediumImageUrl || null,
      releaseDate: item.salesDate || null,
    }
  } catch {
    return null
  }
}

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2)
}

/** JANごとに全出品者を引いて価格差を出す */
async function buildItem(jan) {
  const hits = await yahooSearch({ jan_code: jan, results: "30", sort: "+price" })
  const offers = hits
    .filter((hit) => typeof hit.price === "number" && hit.price > 0 && hit.url)
    .map((hit) => ({
      source: "Yahoo!ショッピング",
      seller: hit.seller?.name ?? "不明",
      price: hit.price,
      condition: hit.condition === "used" ? "used" : "new",
      inStock: Boolean(hit.inStock),
      url: hit.url,
      point: hit.point?.amount ?? null,
    }))
  if (offers.length < MIN_SELLERS) return null

  const reference = hits[0]
  const rakuten = await rakutenBooksByJan(jan)
  if (rakuten) {
    offers.push({ source: rakuten.source, seller: "楽天ブックス", price: rakuten.price, condition: "new", inStock: true, url: rakuten.url, point: null })
  }

  offers.sort((a, b) => a.price - b.price)
  const prices = offers.map((offer) => offer.price)
  const rawLowest = prices[0]
  const highest = prices[prices.length - 1]
  const mid = median(prices)

  // 同じJANでも「単巻のみ」「特典だけ」「ケースのみ」「1パック売り」が
  // 同じコードで出品されることがあり、最安値をそのまま使うと別物の価格で
  // ランキングが決まってしまう。中央値の20%を下回る出品は同一商品として
  // 不自然なので除外し、残りの最安を「実質最安」とする。
  const plausible = prices.filter((price) => price >= mid * 0.2)
  const lowest = plausible.length ? plausible[0] : prices[0]

  const spread = mid - lowest
  const spreadRatio = mid > 0 ? spread / mid : 0
  if (spreadRatio < MIN_SPREAD_RATIO) return null
  // 中央値の10倍を超える出品がある商品は、数量違いが混ざっている可能性が高い。
  // 価格差の指標として信用できないので載せない。
  if (highest > mid * 10) return null

  const usedOffers = offers.filter((offer) => offer.condition === "used")
  const newOffers = offers.filter((offer) => offer.condition === "new")

  // ジャンルは検索キーワードではなく Yahoo が返す実カテゴリで決める。
  // キーワード基準だと「フィギュア」で出てきたデザイン書がフィギュア扱いになる。
  const genre = resolveGenre(reference.genreCategory?.name)
  // 対象ジャンルに当てはまらない商品（工業部品・日用品・家電など）は載せない
  if (!genre) return null

  return {
    jan,
    title: rakuten?.title || reference.name,
    genre,
    categoryName: reference.genreCategory?.name ?? null,
    categoryId: reference.genreCategory?.id ?? null,
    brand: reference.brand?.name ?? null,
    releaseDate: rakuten?.releaseDate || reference.releaseDate || null,
    image: rakuten?.image || reference.image?.medium || reference.image?.small || null,
    reviewRate: reference.review?.rate ?? null,
    reviewCount: reference.review?.count ?? null,
    sellerCount: offers.length,
    lowest,
    rawLowest,
    median: mid,
    highest,
    spread,
    spreadRatio: Number(spreadRatio.toFixed(3)),
    lowestUsed: usedOffers.length ? usedOffers[0].price : null,
    lowestNew: newOffers.length ? newOffers[0].price : null,
    offers: offers.slice(0, 20),
  }
}

const seenJan = new Set()
const items = []
let apiCalls = 0

for (const genre of GENRE_SEEDS) {
  const candidates = new Map()
  for (const query of genre.queries) {
    try {
      apiCalls++
      const hits = await yahooSearch({ query, results: "30", sort: "-review_count", in_stock: "true" })
      for (const hit of hits) {
        const jan = String(hit.janCode || "").trim()
        // JANが無い商品は他店と突き合わせられないので対象外（オリパ・福袋など）
        if (!/^\d{8}$|^\d{13}$/.test(jan) || seenJan.has(jan) || candidates.has(jan)) continue
        candidates.set(jan, hit)
      }
    } catch (error) {
      console.log(`  検索失敗 ${query}: ${String(error.message).slice(0, 50)}`)
    }
    await wait(REQUEST_INTERVAL_MS)
  }

  console.log(`${genre.label}: JAN候補 ${candidates.size} 件`)

  for (const jan of candidates.keys()) {
    seenJan.add(jan)
    try {
      apiCalls++
      const item = await buildItem(jan)
      if (item) items.push(item)
    } catch (error) {
      console.log(`  ${jan}: ${String(error.message).slice(0, 50)}`)
    }
    await wait(REQUEST_INTERVAL_MS)
  }
  console.log(`${genre.label}: 掲載 ${items.filter((item) => item.genre === genre.key).length} 件（API ${apiCalls} 回）`)
}

items.sort((a, b) => b.spreadRatio - a.spreadRatio || b.spread - a.spread)

const genres = Object.entries(GENRE_LABELS)
  .map(([key, label]) => ({ key, label, count: items.filter((item) => item.genre === key).length }))
  .filter((genre) => genre.count > 0)

await mkdir(join(root, "src/data"), { recursive: true })
await writeFile(
  join(root, "src/data/catalog.json"),
  `${JSON.stringify({ generatedAt: new Date().toISOString().slice(0, 10), genres, items }, null, 1)}\n`,
  "utf8",
)

console.log(`\n生成完了`)
console.log(`  掲載商品: ${items.length} 件`)
console.log(`  ジャンル: ${genres.length}`)
console.log(`  API呼び出し: ${apiCalls} 回`)
