/**
 * vite build の後に、商品ごと・ジャンルごとの静的HTMLを dist/ に書き出す。
 * SPAのままだと配信HTMLが空の殻で、検索エンジンに中身が見えないため。
 */
import { readFile, writeFile, mkdir } from "node:fs/promises"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const root = join(dirname(fileURLToPath(import.meta.url)), "..")
const dist = join(root, "dist")
const SITE = "https://buybackalert.jp"

const { generatedAt, genres, items } = JSON.parse(await readFile(join(root, "src/data/catalog.json"), "utf8"))

const escape = (value) =>
  String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
const yen = (value) => `${Number(value).toLocaleString("ja-JP")}円`
const genreLabel = (key) => genres.find((genre) => genre.key === key)?.label ?? key

function layout({ title, description, canonical, jsonLd, body }) {
  return `<!doctype html>
<html lang="ja">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${escape(title)}</title>
<meta name="description" content="${escape(description)}" />
<meta name="robots" content="index,follow,max-image-preview:large" />
<link rel="canonical" href="${canonical}" />
<link rel="icon" type="image/svg+xml" href="/favicon.svg" />
<meta property="og:title" content="${escape(title)}" />
<meta property="og:description" content="${escape(description)}" />
<meta property="og:url" content="${canonical}" />
<meta property="og:type" content="website" />
<script type="application/ld+json">${JSON.stringify(jsonLd)}</script>
<link rel="stylesheet" href="/static-page.css" />
</head>
<body>
<header class="page-header"><a href="/">BuybackAlert</a><span>同一商品の店舗別価格比較</span></header>
${body}
<footer class="page-footer">
<p>価格・出品者名・在庫・新品中古の別は Yahoo!ショッピング（Yahoo!デベロッパーネットワーク）より取得。一部商品は楽天ブックスの価格を併記しています。</p>
<p><strong>表示している「価格差」は同じ商品を出している店舗間の販売価格の差であり、買取価格や確定利益ではありません。</strong></p>
<p>「実質最安」は、同じJANに数量違いや状態の悪い出品が混ざることがあるため、最も安い1割を除いた価格です。</p>
<p>Amazon・楽天市場・メルカリ・ヤフオクの価格は含みません（公開APIが無いか、別途審査が必要なため）。</p>
<p>価格は ${generatedAt} 時点のもので変動します。仕入れ前に各サイトで最新価格と在庫を確認してください。</p>
<p>当サイトはアフィリエイトプログラムを利用しています。報酬の有無は掲載順位に影響しません。</p>
<p><a href="/">すべての商品を見る</a></p>
</footer>
</body>
</html>
`
}

let written = 0

for (const item of items) {
  const canonical = `${SITE}/item/${item.jan}/`
  const title = `${item.title} の店舗別価格（${item.sellerCount}店舗・実質最安${yen(item.lowest)}） | BuybackAlert`
  const description = `${item.title}（JAN ${item.jan}）を扱う${item.sellerCount}店舗の価格を比較。実質最安${yen(item.lowest)}、中央値${yen(item.median)}、最高${yen(item.highest)}。価格差は約${Math.round(item.spreadRatio * 100)}%です。`

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: item.title,
    gtin13: item.jan.length === 13 ? item.jan : undefined,
    image: item.image ?? undefined,
    brand: item.brand ? { "@type": "Brand", name: item.brand } : undefined,
    offers: {
      "@type": "AggregateOffer",
      priceCurrency: "JPY",
      lowPrice: item.lowest,
      highPrice: item.highest,
      offerCount: item.sellerCount,
    },
    ...(item.reviewRate && item.reviewCount
      ? { aggregateRating: { "@type": "AggregateRating", ratingValue: item.reviewRate, reviewCount: item.reviewCount, bestRating: 5 } }
      : {}),
  }

  const offerRows = item.offers
    .map(
      (offer) => `<tr>
<td>${escape(offer.seller)}</td>
<td>${offer.condition === "used" ? "中古" : "新品"}</td>
<td class="num">${yen(offer.price)}</td>
<td>${offer.inStock ? "在庫あり" : "要確認"}</td>
<td><a href="${escape(offer.url)}" target="_blank" rel="nofollow sponsored noopener">見る</a></td>
</tr>`,
    )
    .join("\n")

  const body = `<main class="static-page">
<nav class="crumbs"><a href="/">ホーム</a> / <a href="/genre/${item.genre}/">${escape(genreLabel(item.genre))}</a> / ${escape(item.title)}</nav>
<h1>${escape(item.title)}</h1>
<p class="lead">JAN ${escape(item.jan)}${item.brand ? ` / ${escape(item.brand)}` : ""}${item.releaseDate ? ` / 発売 ${escape(item.releaseDate)}` : ""}</p>
<div class="price-summary">
<div><span>実質最安</span><strong>${yen(item.lowest)}</strong></div>
<div><span>中央値</span><strong>${yen(item.median)}</strong></div>
<div><span>最高</span><strong>${yen(item.highest)}</strong></div>
<div><span>出品店舗</span><strong>${item.sellerCount}</strong></div>
<div><span>価格差</span><strong>${Math.round(item.spreadRatio * 100)}%</strong></div>
</div>
${item.lowestNew || item.lowestUsed ? `<p class="lead">新品最安 ${item.lowestNew ? yen(item.lowestNew) : "—"} / 中古最安 ${item.lowestUsed ? yen(item.lowestUsed) : "—"}</p>` : ""}
<h2>店舗別の価格</h2>
<div class="table-wrap">
<table>
<thead><tr><th>店舗</th><th>状態</th><th>価格</th><th>在庫</th><th></th></tr></thead>
<tbody>
${offerRows}
</tbody>
</table>
</div>
<h2>他モールで確認する</h2>
<p class="lead">当サイトが価格を取得していないモールは、検索結果へのリンクを用意しています。</p>
<ul class="mall-links">
<li><a href="https://www.amazon.co.jp/s?k=${item.jan}" target="_blank" rel="nofollow noopener">Amazonで ${item.jan} を検索</a></li>
<li><a href="https://search.rakuten.co.jp/search/mall/${item.jan}/" target="_blank" rel="nofollow noopener">楽天市場で ${item.jan} を検索</a></li>
<li><a href="https://jp.mercari.com/search?keyword=${item.jan}" target="_blank" rel="nofollow noopener">メルカリで ${item.jan} を検索</a></li>
<li><a href="https://auctions.yahoo.co.jp/search/search?p=${item.jan}" target="_blank" rel="nofollow noopener">ヤフオクで ${item.jan} を検索</a></li>
</ul>
</main>`

  const dir = join(dist, "item", item.jan)
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, "index.html"), layout({ title, description, canonical, jsonLd, body }), "utf8")
  written++
}

for (const genre of genres) {
  const genreItems = items.filter((item) => item.genre === genre.key)
  const canonical = `${SITE}/genre/${genre.key}/`
  const title = `${genre.label}の店舗別価格差ランキング | BuybackAlert`
  const description = `${genre.label}の商品${genreItems.length}件について、同一JANを扱う店舗間の価格差を大きい順に並べています。`
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: title,
    numberOfItems: genreItems.length,
    itemListElement: genreItems.slice(0, 50).map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      url: `${SITE}/item/${item.jan}/`,
      name: item.title,
    })),
  }
  const body = `<main class="static-page">
<nav class="crumbs"><a href="/">ホーム</a> / ${escape(genre.label)}</nav>
<h1>${escape(genre.label)}の店舗別価格差ランキング</h1>
<p class="lead">同じJANの商品を扱う店舗間で、最安値と中央値の差が大きい順に${genreItems.length}件を並べています。</p>
<div class="table-wrap">
<table>
<thead><tr><th>商品</th><th>店舗</th><th>実質最安</th><th>中央値</th><th>価格差</th></tr></thead>
<tbody>
${genreItems
  .map(
    (item) => `<tr>
<td><a href="/item/${item.jan}/">${escape(item.title)}</a></td>
<td class="num">${item.sellerCount}</td>
<td class="num">${yen(item.lowest)}</td>
<td class="num">${yen(item.median)}</td>
<td class="num">${Math.round(item.spreadRatio * 100)}%</td>
</tr>`,
  )
  .join("\n")}
</tbody>
</table>
</div>
</main>`
  const dir = join(dist, "genre", genre.key)
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, "index.html"), layout({ title, description, canonical, jsonLd, body }), "utf8")
  written++
}

const urls = [
  { loc: `${SITE}/`, priority: "1.0", freq: "daily" },
  ...genres.map((genre) => ({ loc: `${SITE}/genre/${genre.key}/`, priority: "0.8", freq: "daily" })),
  ...items.map((item) => ({ loc: `${SITE}/item/${item.jan}/`, priority: "0.7", freq: "daily" })),
]
await writeFile(
  join(dist, "sitemap.xml"),
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((url) => `<url><loc>${url.loc}</loc><lastmod>${generatedAt}</lastmod><changefreq>${url.freq}</changefreq><priority>${url.priority}</priority></url>`).join("\n")}
</urlset>
`,
  "utf8",
)
await writeFile(join(dist, "robots.txt"), `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`, "utf8")

console.log(`静的ページ生成: ${written} ページ / sitemap ${urls.length} URL`)
