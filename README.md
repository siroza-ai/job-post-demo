# 求人原稿アシスタント（デモ）

仕事のメモから求人原稿の下書きを作るデモです。足りない項目は質問で聞き、確かめたほうがよい言葉には付せんの印を付けます。人が確かめてから原稿をコピーします。

**デモ：https://job-post-demo.pages.dev**
サンプル1〜3（訪問介護・内科クリニック・食堂。すべて架空）は誰でも操作できます。ご自分のメモを AI で読み取るときは合言葉が必要です（ご希望の方にお送りします）。

## AI に任せきりにしない仕組み

1. **メモの読み取り**：AI（Google の Gemini）が、メモから求人の項目（職種・仕事の内容・給与・勤務時間など）と、その元になった文を読み取ります
2. **足りない所**：求人で書く項目の一覧（2024年4月からの「仕事の内容の変更の範囲」なども含む）と比べ、足りない項目だけを質問で聞きます。読み取った項目は、メモの中に元の文があるかをプログラムで確かめます
3. **原稿を確かめる**：原稿の中の気になる言葉（性別・年齢を限る表現、言い切りの表現など）に番号の付せんを付け、「理由」と「次にすること」を示します。スマホでは札を押すと、印のすぐ下で理由を読めます
4. **人の確認**：確かめた所に印を付けてから、原稿をコピーします

確かめる所は候補です。法律に合っているかを保証するものではありません。求人サイトへの自動掲載や、メモ・原稿の保存はしません。

## 作り

| 場所 | 中身 |
| --- | --- |
| `public/` | 画面（HTML・CSS・JavaScript）・サンプル3件・書体（Zen Maru Gothic・BIZ UDPGothic。SIL Open Font License 1.1） |
| `public/rules.js` | 求人で書く項目と、確かめる言葉の決まり |
| `functions/api/extract.js`・`draft.js` | Cloudflare Pages Functions の API（メモの読み取り・原稿づくり） |
| `lib/assist-core.js` | API の中身（入力の確認・合言葉・回数の制限・Gemini への送信・結果の整え方）。手元のサーバーと共通 |
| `server.js` | 手元で動かすためのサーバー |
| `tests/` | テスト（`npm test`） |

外部の npm パッケージは使っていません。API キーはサーバーの環境変数だけに置き、画面には出しません。

## 手元で動かす

Node.js 20 以上を用意します。

```sh
cp .env.example .env
# .env に GOOGLE_API_KEY などを設定（キーがなくてもサンプル1〜3は動きます）
npm start
```

ブラウザーで `http://127.0.0.1:3001` を開きます。

## Cloudflare Pages で公開する

```sh
wrangler pages project create job-post-demo --production-branch main
wrangler pages secret put GOOGLE_API_KEY --project-name job-post-demo
wrangler pages secret put DEMO_PASSCODE --project-name job-post-demo
wrangler pages secret put ALLOWED_ORIGIN --project-name job-post-demo
wrangler pages deploy --project-name job-post-demo --branch main
```

秘密の値（キー・合言葉）は、コマンドを実行したときに入力します。リポジトリには書きません。モデル名と回数の制限（1分6回・1日100回）は `wrangler.toml` の `[vars]` で変えられます。回数の制限は実行環境の中の数え方で、厳密な不正防止ではありません。

## 守ること

- 架空のデータだけを使ってください。実在の会社名・個人情報・公開前の情報は入力しないでください
- 入れたメモは Google の AI に送られます。無料枠では、送った内容がサービスの改善に使われることがあります
- 原稿は必ず人が読み直してください。掲載する求人サイトの決まりと、最新の公的資料（[厚生労働省](https://www.mhlw.go.jp/stf/seisakunitsuite/bunya/koyou_roudou/koyou/haken-shoukai/r0604anteisokukaisei1.html)）も確かめてください

## 作者

SIROZA
