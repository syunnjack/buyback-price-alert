# Buyback Price Alert

中古品・買取価格アラート

## Repository

Recommended repository name: `buyback-price-alert`

## Domain candidates

Confirmed domain: `buybackalert.jp`

Other candidates:

- `buybackalert.jp`
- `kaitoriwatch.jp`
- `sellprice.jp`
- `sateialert.jp`

## Concept

スマホ、ゲーム、フィギュア、ブランド品の買取価格変動を通知し、査定リードと買取送客へつなげる。

## Technical Selection

- Frontend: Vite + React 19
- Styling: Plain CSS
- Initial data: Static alert seed records in `src/App.jsx`
- Local state: localStorage for MVP saved alerts and UGC requests
- Notification integrations: LINE Messaging API, X API, transactional email provider, Slack Incoming Webhooks
- Future data layer: Supabase or Cloudflare D1
- SEO/AIO/LLMO: structured data, answer block, FAQ, sitemap, robots and `llms.txt`

## Revenue Paths

- 買取送客
- 査定リード
- EC affiliate
- 有料ウォッチ
- 広告

## Commands

```bash
npm install
npm run dev
npm run lint
npm run build
```
