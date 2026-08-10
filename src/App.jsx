import { useEffect, useMemo, useRef, useState } from 'react'
import './App.css'
import data from './data/catalog.json'
import { BarcodeScanner } from './BarcodeScanner'

const saveKey = 'buyback-price-alert.saved'
const { generatedAt, genres, items } = data

const yen = (value) => `${Number(value).toLocaleString('ja-JP')}円`

function readSaved() {
  try { return JSON.parse(localStorage.getItem(saveKey)) ?? [] } catch { return [] }
}

function App() {
  const [genre, setGenre] = useState('all')
  const [keyword, setKeyword] = useState('')
  const [minSellers, setMinSellers] = useState(3)
  const [saved, setSaved] = useState([])
  const [savedLoaded, setSavedLoaded] = useState(false)
  const [scanning, setScanning] = useState(false)
  const [scanMessage, setScanMessage] = useState('')
  const resultRef = useRef(null)

  useEffect(() => {
    setSaved(readSaved())
    setSavedLoaded(true)
  }, [])

  useEffect(() => {
    if (!savedLoaded) return
    try { localStorage.setItem(saveKey, JSON.stringify(saved)) } catch { /* 保存できなくても検索は続く */ }
  }, [saved, savedLoaded])

  const filtered = useMemo(() => {
    const query = keyword.trim().toLowerCase()
    return items
      .filter((item) => genre === 'all' || item.genre === genre)
      .filter((item) => item.sellerCount >= minSellers)
      .filter((item) => !query || item.title.toLowerCase().includes(query) || item.jan.includes(query))
  }, [genre, keyword, minSellers])

  function handleScan(code) {
    setScanning(false)
    setKeyword(code)
    const hit = items.find((item) => item.jan === code)
    if (hit) {
      setGenre('all')
      setScanMessage(`${code} → ${hit.title}`)
      resultRef.current?.scrollIntoView({ behavior: 'smooth' })
    } else {
      setScanMessage(`${code} はカタログに未収録です。下のリンクから各モールの検索結果を直接確認できます。`)
    }
  }

  const toggleSaved = (jan) => {
    setSaved((current) => current.includes(jan) ? current.filter((item) => item !== jan) : [...current, jan])
  }

  const scannedUnknown = scanMessage && !items.some((item) => item.jan === keyword.trim())

  return (
    <main className="app-shell">
      <section className="hero">
        <div>
          <span className="brand">BuybackAlert</span>
          <h1>同じ商品なのに、店によっていくら違うのか。</h1>
          <p>
            JANコードが同じ商品について、Yahoo!ショッピングに出品している全店舗の価格を集計し、
            最安値と中央値の差が大きい順に並べています。新品と中古の最安値も分けて表示します。
          </p>
        </div>
        <aside className="answer-box">
          <span>掲載状況</span>
          <strong>{items.length.toLocaleString('ja-JP')}商品 / {genres.length}ジャンル</strong>
          <p>{generatedAt} 時点の価格です。仕入れ前に必ず各サイトで最新価格を確認してください。</p>
        </aside>
      </section>

      <section className="scan-panel">
        <div>
          <h2>バーコードで調べる</h2>
          <p>商品のJANコード（またはISBN）をカメラで読み取り、カタログ内を検索します。</p>
        </div>
        <button type="button" className="scan-button" onClick={() => { setScanning((value) => !value); setScanMessage('') }}>
          {scanning ? 'カメラを閉じる' : 'カメラを起動する'}
        </button>
      </section>

      {scanning && <BarcodeScanner onDetected={handleScan} onError={(message) => setScanMessage(message)} />}
      {scanMessage && <p className="scan-message">{scanMessage}</p>}
      {scannedUnknown && /^\d{8}$|^\d{13}$/.test(keyword.trim()) && (
        <div className="fallback-links">
          <a href={`https://shopping.yahoo.co.jp/search?p=${keyword.trim()}`} target="_blank" rel="noreferrer">Yahoo!ショッピングで検索</a>
          <a href={`https://search.rakuten.co.jp/search/mall/${keyword.trim()}/`} target="_blank" rel="noreferrer">楽天市場で検索</a>
          <a href={`https://www.amazon.co.jp/s?k=${keyword.trim()}`} target="_blank" rel="noreferrer">Amazonで検索</a>
        </div>
      )}

      <section className="search-panel">
        <input
          type="text"
          value={keyword}
          onChange={(event) => setKeyword(event.target.value)}
          placeholder="商品名またはJANコードで絞り込む"
          aria-label="商品名またはJANコード"
        />
        <select value={genre} onChange={(event) => setGenre(event.target.value)} aria-label="ジャンル">
          <option value="all">すべてのジャンル（{items.length}）</option>
          {genres.map((item) => <option key={item.key} value={item.key}>{item.label}（{item.count}）</option>)}
        </select>
        <label className="range-field">
          <span>出品者{minSellers}店舗以上</span>
          <input type="range" min="3" max="15" value={minSellers} onChange={(event) => setMinSellers(Number(event.target.value))} />
        </label>
      </section>

      <section className="summary-grid">
        <article><span>該当商品</span><strong>{filtered.length}</strong><p>条件に合う商品</p></article>
        <article><span>保存した商品</span><strong>{saved.length}</strong><p>比較用にブラウザへ保存</p></article>
        <article><span>最大価格差</span><strong>{filtered.length ? `${Math.round(filtered[0].spreadRatio * 100)}%` : '—'}</strong><p>最安と中央値の差</p></article>
      </section>

      <section className="content-grid" ref={resultRef}>
        {filtered.slice(0, 60).map((item) => (
          <article className="card" key={item.jan}>
            <div className="card-topline">
              <span>{genres.find((genreItem) => genreItem.key === item.genre)?.label ?? item.categoryName}</span>
              <span className="spread-badge">価格差 {Math.round(item.spreadRatio * 100)}%</span>
            </div>
            {item.image && <img className="card-image" src={item.image} alt="" loading="lazy" />}
            <h2>{item.title}</h2>
            <div className="price-rows">
              <div><span>実質最安</span><strong>{yen(item.lowest)}</strong></div>
              <div><span>中央値</span><strong>{yen(item.median)}</strong></div>
              <div><span>最高</span><strong>{yen(item.highest)}</strong></div>
            </div>
            <div className="tag-row">
              <span>{item.sellerCount}店舗</span>
              {item.lowestNew && <span>新品最安 {yen(item.lowestNew)}</span>}
              {item.lowestUsed && <span>中古最安 {yen(item.lowestUsed)}</span>}
            </div>
            <div className="card-actions">
              <a className="primary-link" href={`/item/${item.jan}/`}>店舗別の価格を見る</a>
              <button type="button" onClick={() => toggleSaved(item.jan)}>
                {saved.includes(item.jan) ? '保存済み' : '保存'}
              </button>
            </div>
          </article>
        ))}
        {!filtered.length && <p className="empty-text">条件に合う商品がありません。ジャンルや出品者数の条件を緩めてください。</p>}
      </section>

      <section className="seo-section">
        <div className="answer-box">
          <h2>BuybackAlertは、同一JANの商品を出品者ごとに比較し、価格差が大きい順に並べるサイトです。</h2>
          <p>本・DVD・CD・ゲーム・トレーディングカード・フィギュア・プレミアグッズを扱っています。</p>
        </div>
        <div className="source-note">
          <h2>数字の意味と、扱っていない情報</h2>
          <ul>
            <li>価格・出品者名・在庫・新品中古の別は Yahoo!ショッピング（Yahoo!デベロッパーネットワーク）から取得しています。一部商品は楽天ブックスの価格も併記しています。</li>
            <li><strong>ここに出ている「価格差」は、同じ商品を出している店舗間の販売価格の差です。買取価格や確定利益ではありません。</strong>仕入れの候補を絞るための指標としてお使いください。</li>
            <li>「実質最安」は、同じJANに数量違い（1個売りとまとめ売り）や状態の悪い出品が混ざることがあるため、最も安い1割を除いた価格です。極端な外れ値でランキングが決まらないようにしています。中央値の10倍を超える出品がある商品は、数量違いの可能性が高いため掲載していません。</li>
            <li>Amazon、楽天市場、メルカリ、ヤフオクの価格は含まれていません。これらは公開APIが無いか、利用に別途審査が必要なためです。</li>
            <li>中古価格は Yahoo!ショッピングに出店している中古販売店の出品分です。実店舗のみの買取業者の価格は含みません。</li>
            <li>価格は取得時点のもので、変動します。仕入れ前に必ず各サイトで最新の価格と在庫を確認してください。</li>
          </ul>
          <p className="disclosure">
            当サイトはアフィリエイトプログラムを利用しており、リンク経由の購入で報酬を受け取ることがあります。
            報酬の有無は掲載順位に影響しません。並び順は価格差の大きさのみで決まります。
          </p>
        </div>
      </section>
    </main>
  )
}

export default App
