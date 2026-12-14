# DEPLOY — 部署

## 1. 架構

Tripfolio 是**一個 Cloudflare Worker**（`tripfolio`）：同一個 Worker 回答 `/api/*`、`/ws/*`、`/s/*`，承載 Durable Object（每個旅程一個 `TripDO`，只用在即時同步；A1 只是會回 ping 的佔位），其餘路徑交給靜態資產（`dist/client`，SPA fallback 到 `index.html`）。

- **兩個前端入口**：`index.html`（app）與 `share.html`（唯讀分享頁，獨立 bundle、不載編輯器）。`/s/<token>` 由 Worker 交給 `share.html`，並加 `x-robots-tag: noindex`。
- **D1 `DB`**：全部結構化資料（A1 只有 `meta` 表；真正的 schema 在 A3）。
- **R2 `MEDIA`**：照片（2048／400）、文件、收據；文件類只經 Worker 驗權讀取。**R2 `BACKUPS`**：D1 每日備份（e11-t03）。
- **cron**：`0 17 * * *`（UTC，雪梨 03:00）跑 D1 每日備份（e11-t03，§10）；只在正式站，`env.preview` 的 `triggers.crons` 是空的。

設定都在 `wrangler.jsonc`。一個 Worker 一次部署：前端與 API 永遠是同一個 commit。建置時 `APP_VERSION`（commit SHA）寫進兩個 HTML 的 `<meta name="app-version">`，部署時也以 `--var APP_VERSION:<sha>` 給 Worker（`GET /api/health` 回傳）；smoke test 就是查這個。

## 2. 環境

| 環境 | Worker | 網址 | D1 | R2 | Durable Object 資料 |
| --- | --- | --- | --- | --- | --- |
| 正式 | `tripfolio` | <https://tripfolio.genelee.dev>（自訂網域，`wrangler.jsonc` 的 `routes`）；舊網址 <https://tripfolio.genelee-pro.workers.dev> 照常可用 | `tripfolio` | `tripfolio-media`、`tripfolio-backups` | 正式站自己的 |
| PR 預覽 | `tripfolio-pr-<PR 號>` | `https://tripfolio-pr-<號>.genelee-pro.workers.dev` | `tripfolio-staging`（所有預覽共用） | 與正式站相同的兩個 bucket | 每個預覽自己的，PR 關閉時隨 Worker 刪除 |
| staging（手動） | `tripfolio-preview` | `https://tripfolio-preview.genelee-pro.workers.dev` | `tripfolio-staging` | 同上 | 自己的 |

（子網域 `genelee-pro` 沿用同帳號的 TKU Arcade；第一次部署後以 wrangler 印出的網址為準，若不同要改這裡和 `deploy.yml` 的 `SITE_URL`。）

PR 預覽以 `CLOUDFLARE_ENV=preview` 建置（Vite 的 Cloudflare 外掛把 `env.preview` 的設定烤進 `dist/`），再用 `wrangler deploy --name tripfolio-pr-<號>` 部署成**獨立的 Worker**。

**R2 預覽與正式共用**（A1 照指示設定）：之後寫 R2 的批次（E6 照片、e11-t03 備份）必須讓預覽寫到獨立的前綴（例如 `preview/`），或在預覽環境不寫，不能和真正的旅程混在一起；刪旅程連帶清 R2（e11-t06）也只能刪自己前綴下的物件。

**為什麼每個 PR 一個 Worker，而不是 `wrangler versions upload`**（同 TKU Arcade、LongTalk 的經驗）：

- 正式 Worker 的 version 和正式站共用同一個 Durable Object namespace 與 D1，預覽會直接動到正式站的資料。
- Durable Object 的 migration 不能經由 `versions upload` 套用；新增 DO class 的 PR 根本做不出預覽。
- Cloudflare 不給實作 Durable Object 的 Worker 預覽網址。

## 3. 一次性設定

### 3.1 Cloudflare API token

可以直接沿用 TKU Arcade 的 token（同一個帳號、同樣的權限）。要新建的話：儀表板 → My Profile → API Tokens → Create Token → 範本「Edit Cloudflare Workers」，再**加上 D1 Edit**。帳號限定為自己的帳號。

| 範圍 | 權限 | 為什麼 |
| --- | --- | --- |
| Account | Workers Scripts：Edit | 部署、刪除預覽 Worker、`wrangler secret put` |
| Account | D1：Edit | `wrangler d1 migrations apply --remote` |
| Account | Workers R2 Storage：Read（範本給 Edit 也可以） | 部署時確認 R2 綁定的 bucket |
| Account | Account Settings：Read | wrangler 讀取帳號與 workers.dev 子網域 |
| User | User Details：Read、Memberships：Read | wrangler 確認身分（範本內建） |

### 3.2 GitHub repo 與 secrets

repo 預定為 `GeneCLee6/Tripfolio`（私人）。**A1 完成時還沒有 remote**，由擁有者建立：

```sh
gh repo create GeneCLee6/Tripfolio --private --source . --remote origin
git push -u origin main
gh secret set CLOUDFLARE_API_TOKEN      # 貼上 3.1 的 token
gh secret set CLOUDFLARE_ACCOUNT_ID     # 儀表板右側欄 Account ID，或 npx wrangler whoami
gh secret list                          # 確認兩個都在
```

**沒設定 secret 時，部署與預覽 workflow 會跳過（notice，不是失敗）**，CI 照跑。

### 3.3 GitHub 分支保護

`main` 設為受保護分支：要求 PR、要求 `CI / verify` 通過、禁止 force-push（`CLAUDE.md` 規則 7、8）。在 GitHub → Settings → Branches → Add rule 設定（私人 repo 的分支保護需要 GitHub Pro；沒有的話靠 `CLAUDE.md` 規則與習慣）。

### 3.4 已建好的資源（2026-11-09 由 A1 建立，不用再建）

| 種類 | 名稱 | id | 用途 |
| --- | --- | --- | --- |
| D1 | `tripfolio` | `3a5cba15-7516-409d-adad-e548a43cae34` | 正式站（APAC） |
| D1 | `tripfolio-staging` | `2565701d-fb58-406f-9e86-91728e858240` | 所有 PR 預覽與 staging 共用（APAC） |
| R2 | `tripfolio-media` | — | 照片、文件、收據（正式與預覽都綁定，見 §2） |
| R2 | `tripfolio-backups` | — | D1 每日備份（e11-t03） |

**正式站的 D1 id 只能出現在 `wrangler.jsonc` 頂層**，不要放進 `env.preview`。

萬一要在別的帳號重建，指令如下（在 repo 外的資料夾跑，避免 wrangler 改到 `wrangler.jsonc`），再把新的 id 填回 `wrangler.jsonc` 與上表：

```sh
npx wrangler d1 create tripfolio
npx wrangler d1 create tripfolio-staging
npx wrangler r2 bucket create tripfolio-media
npx wrangler r2 bucket create tripfolio-backups
```

## 4. 日常流程

1. 開分支、開 PR（標題英文、照 ROADMAP 批次號）。
2. `ci.yml`：`npm ci` → lint → check-i18n → typecheck → test → build → budget，全綠才可合併。
3. `preview.yml`：套用 staging 的 D1 遷移 → 建置 → 部署 `tripfolio-pr-<號>` → smoke test → 在 PR 留言預覽網址（同一則留言隨每次 push 更新）。
4. 在預覽站看過，`gh pr merge <號> --squash --delete-branch`。
5. `deploy.yml`（CI 在 `main` 綠了之後）：套用正式 D1 的遷移 → 建置 → `wrangler deploy` → smoke test。**合併就是上線。**
6. PR 關閉（合併或放棄）時，`preview.yml` 的 `cleanup` 刪掉 `tripfolio-pr-<號>` 與它的 Durable Object 資料。

| Workflow | 何時 | 做什麼 |
| --- | --- | --- |
| `ci.yml` | PR 到 `main`、push 到 `main` | lint、check-i18n、typecheck、test、build、budget |
| `preview.yml` | PR 開啟、更新、重開；關閉 | 部署並留言預覽網址；關閉時刪除 |
| `deploy.yml` | CI 在 `main` 成功後；或手動 Run workflow | 部署正式站 |

smoke test 檢查：首頁 `<meta name="app-version">` 是這個 commit（最多重試約一分鐘）、未知路徑回 200（SPA fallback）、`/api/health` 回 `"ok":true`、`/s/smoke` 回的是 `share.html`。

部署之間不會重疊：正式站一個 concurrency group（排隊、不中途取消），每個 PR 一個（新的 push 取代進行中的預覽部署）。漏刪的預覽：在 repo 外的資料夾執行 `npx wrangler delete --name tripfolio-pr-<號>`。

## 5. 本機與手動部署

```sh
npm run dev                                                           # http://localhost:5176，Worker 與 TripDO 一起跑
npx wrangler d1 migrations apply DB --local --config wrangler.jsonc   # 本機 D1
```

手動部署通常不需要。要的話：

- 正式站：GitHub Actions → Deploy → Run workflow，或本機：

  ```sh
  npx wrangler d1 migrations apply DB --remote --config wrangler.jsonc   # 有新遷移時
  npm run deploy                                                          # build + wrangler deploy
  ```

- staging（`tripfolio-preview`）：

  ```sh
  npx wrangler d1 migrations apply DB --remote --env preview --config wrangler.jsonc
  CLOUDFLARE_ENV=preview npm run build && npx wrangler deploy
  ```

本機 secret 放 `.dev.vars`（不進 git）。

## 6. D1 遷移規則

- 現有：`0001_init.sql`（骨架，只有一張 `meta`）；`trips`、`members` 等表由 A3 加。
- 遷移檔放 `migrations/`，用 `npx wrangler d1 migrations create DB <名稱> --config wrangler.jsonc` 產生，檔名帶流水號，**已合併的檔案不要改、不要刪**；要改就再加一個。
- workflow 在**建置之前**套用遷移（建置後 Vite 外掛會把 wrangler 導向 `dist/` 的設定，那份設定不接受 `--env`）。
- 遷移在新程式上線**之前**套用，所以每個遷移都要讓**舊程式照常運作**：只加表、加欄位（給預設值）、加索引；刪欄位或改名分兩次 PR。
- staging 被所有預覽共用：某個 PR 的遷移套到 staging 後，即使 PR 沒合併也會留著。staging 可以清空重建；正式站不行。
- 查看狀態：`npx wrangler d1 migrations list DB --remote --config wrangler.jsonc`（staging 加 `--env preview`）。

## 7. Durable Object migration 只增不改

- `wrangler.jsonc` 的 `migrations`（DO 的）**只能往後加**：已部署的 tag 不要改、不要刪。現有：`v1` `TripDO`（SQLite 版，免費方案只能用這種）；下一個是 `v2`。
- 刪除或改名 DO class 要用新的 tag（`deleted_classes`／`renamed_classes`），而且**會刪資料**，先問擁有者。
- `env.preview` **不會繼承**頂層的綁定與 `vars`：新增 DO、D1、R2 綁定或 var 時，頂層與 `env.preview` 各寫一次；DO 的 `migrations` 只寫在頂層。

## 8. 回滾

```sh
npx wrangler deployments list
npx wrangler rollback                                     # 回到上一個 version
npx wrangler rollback <version-id> --message "rollback: <原因>"
```

`rollback` 換回程式與靜態資產，**不會**撤銷 D1 遷移或 DO migration（所以第 6、7 節的「只增」很重要）。回滾後盡快開 revert PR，讓 `main` 與正式站一致。

## 9. Secrets 清單

### GitHub Actions secrets（repo 建立後就需要）

| 名稱 | 用途 |
| --- | --- |
| `CLOUDFLARE_API_TOKEN` | 部署、遷移、刪除預覽（§3.1） |
| `CLOUDFLARE_ACCOUNT_ID` | 指定 Cloudflare 帳號 |

### Worker secrets（之後的批次加入）

| 名稱 | 批次 | 用途 |
| --- | --- | --- |
| `ORS_API_KEY` | B2 之前 | OpenRouteService 路線（擁有者註冊後 `npx wrangler secret put ORS_API_KEY`） |
| `GOOGLE_CLIENT_SECRET` | H3（e1-t06） | Google 登入（選用）；用戶端 ID 是 `wrangler.jsonc` 的 var `GOOGLE_CLIENT_ID`，見 §13 |

只用 `wrangler secret put` 放在 Worker，**不進前端、不進 repo**。PR 預覽是每次新建的 Worker，不會自動有這些 secret；需要時由該批次在 `preview.yml` 加一步，沒設定就 notice 跳過。

## 10. D1 備份與還原

**備份**：`wrangler.jsonc` 頂層的 cron `0 17 * * *`（UTC，雪梨 AEST 03:00）觸發 `worker/index.ts` 的 `scheduled`，由 `worker/backup.ts` 透過 `DB` 綁定把整個資料庫匯出成 SQL（`CREATE TABLE`＋每列一行 `INSERT`＋索引），gzip 後寫到 R2 `tripfolio-backups`：

```
backups/<APP_ENV>/<UTC 日期 YYYY-MM-DD>/d1.sql.gz
```

- `<APP_ENV>` 來自 Worker 的 `APP_ENV` var，沒設就是 `production`。**R2 與預覽共用**（§2），所以預覽一定要設 `APP_ENV`（例如 `preview`），才不會寫進正式站的前綴；目前預覽的 `triggers.crons` 是空的，平常根本不會跑。
- 一天一個檔，同一天再跑會覆蓋。`customMetadata`：`env`、`appVersion`（commit）、`rows`（總筆數）、`tables`（各表筆數的 JSON）。
- 寫入成功後才刪除**同一前綴下**超過 30 天的備份；別的環境的前綴不會碰。
- 包含 `d1_migrations`（還原後的遷移紀錄是對的），不包含 D1 自己的 `_cf_*` 表。每次 1000 筆分頁讀取。
- 備份成功後同一個 cron 接著跑匯率與**清理**（`worker/cleanup.ts`，e11-t06：刪除滿 30 天的旅程連 R2、滿 7 天的已刪附件、逾時 pending 上傳、舊速率紀錄；log `cleanup_done`）；備份失敗時清理跳過（`cleanup_skipped`）。
- 每次記一行 log：成功 `backup_done`（key、表數、筆數、位元組、刪掉幾個），失敗 `backup_failed` 並重新丟出錯誤，該次 cron 在儀表板顯示為 failed。不需要任何新 secret。

限制（同 TKU Arcade）：

- 分頁讀取、不是快照，備份途中的寫入可能在、也可能不在裡面（清晨跑、寫入很少，可接受）；精確的時間點用下面的 Time Travel。
- 整份匯出放在記憶體裡。資料庫大到幾十 MB 時要改成串流或分檔。
- 超過 2^53 的整數會失準（JavaScript 數字）；目前沒有這種欄位，新增時要注意。

**確認有在跑**：儀表板 → R2 → `tripfolio-backups` → `backups/production/` 有沒有當天（UTC）的資料夾（`wrangler r2 object list` 不存在，只能看儀表板），或 Workers → `tripfolio` → Logs 搜尋 `backup_done`／`backup_failed`。

### 10.1 還原（先選 A，只有超過 A 的時間窗才用 B）

**A. Time Travel**（D1 內建，精確到分鐘；免費方案保留 7 天）：

```sh
npx wrangler d1 time-travel info tripfolio                                   # 看目前的 bookmark
npx wrangler d1 time-travel restore tripfolio --timestamp=<ISO 8601 時間>    # 就地還原，會覆蓋現況
```

**B. 從 R2 的備份還原到一個新的空資料庫**。備份裡有 `CREATE TABLE`，所以**目標必須是空的**（不能直接倒進正在用的 `tripfolio` 或 `tripfolio-staging`）。以下指令都在 repo 根目錄跑：

1. 取回並解壓（`<日期>` 是 UTC 日期）：

   ```sh
   npx wrangler r2 object get tripfolio-backups/backups/production/<日期>/d1.sql.gz --remote --file backup.sql.gz
   gunzip backup.sql.gz                      # 得到 backup.sql；沒有 gunzip 就用下一行
   node -e "require('fs').writeFileSync('backup.sql', require('zlib').gunzipSync(require('fs').readFileSync('backup.sql.gz')))"
   ```

2. **先排練**：建一個臨時的空資料庫，倒進去檢查。不要拿 `tripfolio-staging` 排練：它不是空的，而且所有預覽都讀它，正式資料（成員、token 雜湊）不該出現在預覽站。

   ```sh
   npx wrangler d1 create tripfolio-restore-<日期>                 # 在 repo 外的資料夾跑，避免改到 wrangler.jsonc
   npx wrangler d1 execute tripfolio-restore-<日期> --remote --file backup.sql
   npx wrangler d1 execute tripfolio-restore-<日期> --remote --command "SELECT (SELECT count(*) FROM trips) AS trips, (SELECT count(*) FROM members) AS members, (SELECT group_concat(name) FROM d1_migrations) AS migrations"
   ```

   筆數要和該備份 R2 物件的 `customMetadata.tables` 相同（儀表板點開物件可看）。

3. 確認無誤後，開 PR 把 `wrangler.jsonc` **頂層**的 `database_name`、`database_id` 換成新的（§3.4 也要改），合併即生效；接著 `npx wrangler d1 migrations list DB --remote --config wrangler.jsonc` 應該只列出備份之後才加的遷移，由 `deploy.yml` 套用。舊資料庫留著，確定沒問題再由擁有者刪除。
4. 若只是排練，`npx wrangler d1 delete tripfolio-restore-<日期>` 刪掉臨時資料庫，並刪掉本機的 `backup.sql*`（裡面有正式資料）。

### 10.2 本機觸發與排練

`/__scheduled` 會被靜態資產的 SPA fallback 接走（只有 `/api/*`、`/ws/*`、`/s/*` 先進 Worker），本機要用 `/cdn-cgi/handler/scheduled`。建置後的 `dist/tripfolio/wrangler.json` 預設把狀態放在 `dist/tripfolio/.wrangler`，加 `--persist-to .wrangler/state` 才會和 `d1 migrations apply --local` 用同一份本機 D1／R2：

```sh
npm run build
npx wrangler d1 migrations apply DB --local --config wrangler.jsonc
npx wrangler dev --config dist/tripfolio/wrangler.json --persist-to .wrangler/state --test-scheduled --port 8799
curl "http://localhost:8799/cdn-cgi/handler/scheduled?cron=0+17+*+*+*"   # 另一個終端機；log 出現 backup_done
# 停掉 wrangler dev 後：取回、倒進本機的空 staging D1（--env preview 是另一個本機資料庫）
npx wrangler r2 object get tripfolio-backups/backups/production/<日期>/d1.sql.gz --local --config wrangler.jsonc --file .wrangler/restore/backup.sql.gz
gunzip -k .wrangler/restore/backup.sql.gz
npx wrangler d1 execute DB --local --env preview --config wrangler.jsonc --file .wrangler/restore/backup.sql
npx wrangler d1 migrations apply DB --local --env preview --config wrangler.jsonc   # 應該回報 No migrations to apply
```

實測（2026-11-09，本機，不是正式站）：本機 D1 套用遷移並寫入一個旅程與一位成員 → 觸發 → `backup_done`（11 張表、5 筆、1348 bytes）→ 取回、解壓 → 倒進空的本機 staging D1 → 兩邊 trips／members／meta 筆數、旅程名稱（含單引號）、`d1_migrations`、23 個索引都相同，`migrations apply` 回報沒有待套用的遷移。**正式站的每日執行與遠端還原（10.1 B）要在第一次部署後由擁有者做一次**，再勾 AC-11.3。

## 12. 安全檢查

e11-t04 的速率限制與回應標頭都在 Worker：`worker/security/ratelimit.ts`（限制表 `LIMITS`）、`worker/security/headers.ts`（標頭與 CSP），由 `worker/app.ts` 套用；測試在 `tests/worker/security/`。

### 12.1 速率限制

D1 的 `rateLimits` 表，固定時間窗（`bucket` 是時間窗起點的 epoch 分鐘，分鐘窗與小時窗共用一張表，超過一小時的列順手刪掉）。盡力而為：並發請求可能多放過幾個；**D1 本身出錯時放行**，每個 isolate 只記一次 `rate_limit_unavailable` log。超過時回 `429`：

```json
{ "error": { "code": "rate_limited", "message": "at most 10 requests per hour", "details": { "retryAfterS": 1800 } } }
```

並帶 `Retry-After: <秒>`（任何 handler 丟出的 429 都會補上這個標頭）。

| 路由 | 上限 | 依據 | 位置 |
| --- | --- | --- | --- |
| `POST /api/trips`（不需登入） | 10／小時 | 用戶 IP（`CF-Connecting-IP`） | `LIMITS.tripCreate` |
| `POST /api/join/:token` | 20／小時 | IP | `LIMITS.join` |
| `GET /api/share/:token` | 120／分鐘 | IP | `LIMITS.share` |
| `GET /api/media/*` | 600／分鐘 | IP | `LIMITS.media` |
| `POST`／`PUT`／`PATCH`／`DELETE /api/trips/:id/*` | 120／分鐘 | 成員 token（存 SHA-256 前 32 碼，不存 token） | `LIMITS.write` |
| `POST /api/trips/:id/attachments/sign` | 60／分鐘（另計，也算進上一列） | 成員 | `SIGN_PER_MINUTE`（`worker/media.ts`） |
| 地點搜尋、貼連結解析 | 30／分鐘 | 成員 | `GEO_LIMITS`（`worker/proxy/geocode.ts`、`parse.ts`） |
| 連結預覽 `og` | 20／分鐘 | 成員 | `OG_LIMITS`（`worker/proxy/og.ts`） |
| 匯率手動更新 | 2／分鐘 | 旅程 | `FX_REFRESH_PER_MINUTE`（`worker/proxy/fx.ts`） |
| 路線 | 每旅程與全站每日配額 | `apiUsage` | `worker/proxy/route.ts` |

- 沒帶 token 或 token 格式不對的寫入不計數：handler 不碰 D1 直接回 401。
- **本機例外**：IP 是 `127.0.0.1`／`::1`（miniflare 的本機請求，Cloudflare 上不會出現）時不套用以 IP 計的限制，否則一次本機 e2e 就會用完每小時 10 個建旅程。成員的寫入限制照樣套用。沒有 `CF-Connecting-IP` 的請求共用 `unknown` 一格。
- 外部 API 一律計入 `apiUsage`：`photon`／`nominatim`／`ors`（`worker/proxy/geocode.ts`、`route.ts`）、`fx`（`fx.ts`）、`og`（`worker/security/usage.ts`，只算真的對外連線的 200／502）。

### 12.2 回應標頭

每個經過 Worker 的回應（API、`/s/*` 分享頁、Worker 交給靜態資產的請求）：

| 標頭 | 值 |
| --- | --- |
| `X-Content-Type-Options` | `nosniff` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `Permissions-Policy` | `camera=(self), geolocation=(self), microphone=()` |
| `X-Robots-Tag` | `noindex`（整站，不是公開網站） |
| `Content-Security-Policy`（只有 HTML） | 見下 |

```
default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob: https:; connect-src 'self' https://tiles.openfreemap.org https://*.openfreemap.org; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'
```

- `style-src 'unsafe-inline'`：styled-components 會注入 `<style>`。`img-src https:`：願望清單的連結預覽保留來源網站的圖片網址。`worker-src blob:`：MapLibre。
- handler 自己設的 CSP 不覆蓋（`/api/media/*` 的圖片是 `default-src 'none'; sandbox`）。
- `vite dev` 的 HTML 有 Vite 內嵌的 React Refresh 腳本和 HMR WebSocket，所以只有 dev server（`import.meta.env.MODE === 'development'`）放寬為 `script-src 'self' 'unsafe-inline'`、`connect-src ws: wss: …`；建置與測試都用正式版。
- 瀏覽器實測（2026-11-09，本機 `vite preview`＋建置後的檔案）：建旅程、日程頁、`/trips/:id/map`（OpenFreeMap 樣式、瓦片、字型都載入，地圖正常）、分享頁 `/s/:token` 都沒有 CSP 違規，唯一的回報是 zod 啟動時用 `Function('')` 偵測能否 JIT（被擋就退回一般模式，不影響功能）。

**已補（合併時）**：`public/_headers` 把同一組標頭（CSP 只給 `/` 與 `/index.html`）加到靜態資產上，Workers Static Assets 會讀這個檔。原本的說明：`run_worker_first` 只有 `/api/*`、`/ws/*`、`/s/*`，所以 app 本身的 `index.html` 與 `/assets/*` **不經過 Worker、目前沒有這些標頭**。建議加 `public/_headers`（Workers 靜態資產支援，不多花 Worker 請求數）：

```
/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(self), geolocation=(self), microphone=()
  X-Robots-Tag: noindex
  Content-Security-Policy: <上面那一行>
```

（或把 `run_worker_first` 改成 `true`，但每個靜態檔都會算一次 Worker 請求。）

### 12.3 部署後驗證

```sh
BASE=https://<正式或預覽網址>
curl -sI $BASE/api/health          # nosniff、referrer-policy、permissions-policy、x-robots-tag: noindex、cache-control: no-store
curl -sI $BASE/s/AAAAAAAAAAAAAAAAAAAAAA   # 以上＋content-security-policy
curl -sI $BASE/                    # 加了 public/_headers 之後才會有以上標頭
# 速率限制：第 11 次回 429 與 Retry-After（會建 10 個空旅程，只在預覽站做）
for i in $(seq 1 11); do curl -s -o /dev/null -w "%{http_code} " -X POST $BASE/api/trips \
  -H 'content-type: application/json' \
  -d '{"name":"rl","startDate":"2026-12-20","endDate":"2026-12-21","tz":"Asia/Tokyo","owner":{"name":"T","color":"teal"}}'; done
```

本機實測（2026-11-09，`vite preview`）：`/api/health`、`/s/:token` 的標頭如上；`POST /api/trips` 第 11 次回 429（當時還沒有本機例外，`rateLimits` 列 `ip:trip-create:127.0.0.1` 計到 11）。**正式站的 `curl -I` 要等第一次部署後做**。

## 14. 用量頁與 Cloudflare Analytics token（e11-t05）

用量頁在 `/admin/usage?key=<ADMIN_KEY>`，資料來自 `GET /api/admin/usage?key=…`（`worker/admin/usage.ts`）。它是**全站**的數字，不屬於任何旅程，所以不用 memberToken，而是用一把只有部署者知道的金鑰：

- `ADMIN_KEY` 沒設 → `503 admin_disabled`（頁面顯示「用量頁停用中」）；金鑰錯 → `403`；每個 IP 每分鐘 10 次（錯的金鑰也算，擋猜測；本機 loopback 不限）。
- 頁面上沒有任何成員個資；會出現旅程名稱（R2 用量前五名），所以金鑰不要外流。金鑰只放在網址，不會存在裝置上；用完關分頁即可。

### 14.1 設定 `ADMIN_KEY`（必要）

```sh
# 產生一把夠長的隨機金鑰，然後設成 secret（正式與預覽各一次）
node -e "console.log(require('crypto').randomBytes(24).toString('base64url'))"
npx wrangler secret put ADMIN_KEY
npx wrangler secret put ADMIN_KEY --env preview
```

本機：在 repo 根目錄的 `.dev.vars`（已在 `.gitignore`，**不要 commit**）加一行 `ADMIN_KEY=local-admin-key-e2e`，`e2e/admin.spec.ts` 預設用這個值（或用環境變數 `ADMIN_KEY` 覆寫）。

### 14.2 Cloudflare Analytics token（選用）

不設的話，頁面的 Cloudflare 區塊顯示「需要設定 token」，`cf` 回 `null`，其他指標照常。要看 Workers 請求、D1 讀寫列數、DO 時數，就：

1. Cloudflare 儀表板 → My Profile → API Tokens → Create Token → Custom token。
2. 權限只給 **Account → Account Analytics → Read**（不要給 Edit 類權限）；Account Resources 選這個帳號。
3. 設成 secret，並設帳號 ID（儀表板右側的 Account ID；不是機密，用 secret 或 var 都可以，變數名 `CF_ACCOUNT_ID` 或 `CLOUDFLARE_ACCOUNT_ID` 擇一）：

```sh
npx wrangler secret put CF_ANALYTICS_TOKEN
npx wrangler secret put CF_ACCOUNT_ID
# 預覽環境同樣再做一次 --env preview
```

查詢失敗（權限不足、帳號 ID 錯）時 `cfStatus: 'error'`，頁面顯示提示，Worker 記一行 `usage_cf_failed`。

Worker 送到 `https://api.cloudflare.com/client/v4/graphql` 的查詢（`CF_USAGE_QUERY`，近 24 小時；D1 是按日的資料集，所以用昨天＋今天的 UTC 日期）：

```graphql
query TripfolioUsage($account: String!, $since: Time!, $until: Time!, $sinceDate: Date!, $untilDate: Date!) {
  viewer {
    accounts(filter: { accountTag: $account }) {
      workersInvocationsAdaptive(limit: 10000, filter: { datetime_geq: $since, datetime_leq: $until }) {
        sum { requests }
      }
      d1AnalyticsAdaptiveGroups(limit: 10000, filter: { date_geq: $sinceDate, date_leq: $untilDate }) {
        sum { rowsRead rowsWritten }
      }
      durableObjectsPeriodicGroups(limit: 10000, filter: { datetimeMinute_geq: $since, datetimeMinute_leq: $until }) {
        sum { activeTime }
      }
    }
  }
}
```

`activeTime` 是微秒，頁面換成秒，再以每個物件 128 MB 換成 GB-s 對照免費額度。

### 14.3 指標與上限

| 指標 | 來源 | 上限 |
| --- | --- | --- |
| 外部 API 今日（photon／nominatim／ors／fx／og） | `apiUsage` 當天 UTC 加總 | ors 2,000、fx 100（代理強制）；photon 5,000、nominatim 2,000、og 1,000（公平使用，自訂預算，只拿來警示） |
| R2 容量 | `attachments.bytes + thumbBytes`（含尚未清除的已刪附件；不含備份 bucket） | 10 GB；每旅程對照 1.5 GB |
| D1 今日寫入（估計） | `rateLimits` 今天的計數＋`apiUsage` 今天的計數＋今天的 `expenseHistory` 列（下限） | 100,000 |
| D1 各表筆數、旅程狀態 | `COUNT(*)`；進行中／封存／已刪（30 天內）／待清除（超過 30 天） | — |
| Workers 請求、D1 讀寫列數、DO 時數 | Cloudflare GraphQL（14.2） | 100,000 請求、500 萬讀、10 萬寫、13,000 GB-s／日 |

任何指標 ≥ 80% 會出現在 `warnings`、頁面頂端的警示列與該條的「接近上限」（超過 100% 為「超過上限」），並在 Worker 日誌記一行 `{"event":"usage_warning",…}`（`wrangler tail` 看得到）。日誌只在有人打開用量頁時才記；每日 cron 主動檢查還沒做。數 `COUNT(*)` 會掃整張表，算在 D1 讀取裡，這也是限流的原因之一。

## 13. Google 登入（選用，e1-t06）

程式已在（`worker/auth-google.ts`、`migrations/0010_users.sql`），**預設關閉**：`GOOGLE_CLIENT_ID` 是空字串時 `/api/auth/google/start` 與 `/api/auth/me` 回 503 `auth_disabled`，前端完全不顯示登入按鈕與設定頁「帳號」卡。三樣都設好才會開：`GOOGLE_CLIENT_ID`（var）、`GOOGLE_CLIENT_SECRET`（secret）、`APP_ORIGIN`（var，已填）。

### 13.1 Google Cloud Console（擁有者做一次）

1. <https://console.cloud.google.com/> 建一個專案（例如 `tripfolio`）。
2. 「APIs & Services → OAuth consent screen」（新版叫 Google Auth Platform → Branding／Audience／Data access）：User type **External**；App name「旅誌 Tripfolio」、support email、developer email；scopes 只要 `openid`、`.../auth/userinfo.email`、`.../auth/userinfo.profile`（都是非敏感，不需審核）。發布狀態可以留在 **Testing** 並把朋友的 Gmail 加進 Test users（上限 100 人，但 Testing 狀態的授權 7 天會過期要重登）；要免重登就按 **Publish app**（只用基本 scope，不用送審）。
3. 「Credentials → Create credentials → OAuth client ID」：Application type **Web application**。
   - Authorized JavaScript origins：`https://tripfolio.genelee.dev`、`https://tripfolio.genelee-pro.workers.dev`（staging 要測再加 `https://tripfolio-preview.genelee-pro.workers.dev`）。
   - **Authorized redirect URIs**（要一字不差）：
     - `https://tripfolio.genelee.dev/api/auth/google/callback`
     - `https://tripfolio.genelee-pro.workers.dev/api/auth/google/callback`
     - （選用）`https://tripfolio-preview.genelee-pro.workers.dev/api/auth/google/callback`
4. 記下 Client ID（`…apps.googleusercontent.com`）與 Client secret。

### 13.2 放進 Worker

```sh
# Client ID 不是祕密：寫進 wrangler.jsonc 的 vars.GOOGLE_CLIENT_ID（頂層＝正式；env.preview 也有一份）走 PR
# Client secret 是祕密：
npx wrangler secret put GOOGLE_CLIENT_SECRET               # 正式
npx wrangler secret put GOOGLE_CLIENT_SECRET --env preview # staging（要測才放）
```

`APP_ORIGIN` 已在 `wrangler.jsonc`（正式 `https://tripfolio.genelee.dev`、preview `https://tripfolio-preview.genelee-pro.workers.dev`）；正式站另有 `APP_ORIGINS`（逗號分隔，現在是舊網址 `https://tripfolio.genelee-pro.workers.dev`）。網址若改了要同時改這裡與 Console 的 redirect URI。`redirect_uri` 與登入後的跳轉：請求的 origin 是 `APP_ORIGIN` 或 `APP_ORIGINS` 之一就用它（state cookie 只屬於發起登入的那個網域，所以要回到同一個網域），其他任何 host 一律用 `APP_ORIGIN`，不會照抄請求的 host。**PR 預覽**（`tripfolio-pr-<號>`）的網址不在 redirect URI 清單上、也沒有 secret，所以預覽站上登入一律關閉；要測就用 staging。`GOOGLE_CLIENT_SECRET` 同時是 OAuth state cookie 的 HMAC 金鑰，換 secret 只會讓正在登入中（10 分鐘內）的人要重按一次。

### 13.3 行為與安全

- 流程：`GET /api/auth/google/start` → 302 到 Google（`scope=openid email profile`、`state`、`nonce`、PKCE S256；三者放在簽章過的 `tf_oauth` cookie，10 分鐘，`Path=/api/auth/google`）→ `GET /api/auth/google/callback` 驗 state、用 `GOOGLE_CLIENT_SECRET`＋`code_verifier` 換 token、用 Google JWKS（快取依 `max-age`）驗 `id_token` 的簽章、`iss`、`aud`、`exp`、`nonce` → upsert `users` → 建 `sessions`（30 天、使用就延長）→ `tf_session` cookie `HttpOnly; Secure; SameSite=Lax; Path=/` → 302 回 `APP_ORIGIN/`。失敗回 `/?signin=failed`（清單頁顯示「Google 登入沒有完成」）。
- `GET /api/auth/me`、`POST /api/auth/logout`、`POST /api/auth/trips`（列出帳號綁定的旅程；這台裝置還沒有該旅程有效 token 的，**當場發一個新的 memberToken**，所以換手機登入就找得回；每帳號 10 次／分）、`GET/POST/DELETE /api/trips/:id/members/me/link`（memberToken＋session，把「這台裝置在這趟旅程的身分」綁到帳號；每帳號每趟旅程一位）。`/api/auth/trips` 用 POST 而非 GET：`SameSite=Lax` 只擋跨站的非 GET，發 token 的請求不該能被跨站導覽觸發。
- 登入**不取代** memberToken：每個 `/api/trips/:id/*` 仍要 Bearer token。log 只記失敗原因代碼，不記 code、token、email。D1 只存 session cookie 的 SHA-256。
- 限流：start／callback 每 IP 30 次／分（`ip:auth-google:*`），`/api/auth/trips` 每帳號 10 次／分（`user:auth-trips:*`），都在同一張 `rateLimits`。
- **清理（留給 cleanup cron，e11-t06 的後續）**：`DELETE FROM sessions WHERE expiresAt < now`；`userMembers` 沒有 tripId 與外鍵（旅程清除刪 members 時不會被擋），孤兒用 `DELETE FROM userMembers WHERE memberId NOT IN (SELECT id FROM members)` 掃掉。現在不清也不影響正確性（過期 session 查不到、孤兒連結 join 不到成員）。

### 13.4 上線後驗證（AC-1.4 要做完這段才能勾）

1. `curl -s $BASE/api/auth/me` → 設定前 503 `auth_disabled`；設定後 401 `unauthorized`。
2. 手機 A：清單頁按「用 Google 登入，換手機也找得到旅程」→ 選帳號 → 回到清單、顯示頭像與名字。
3. 進一趟旅程 → 設定 →「帳號」卡 →「把這個身分綁到我的 Google 帳號」→ 顯示「已綁定到 <email>」。
4. 手機 B（或無痕視窗，沒有任何 token）：登入同一個帳號 → 清單出現那趟旅程，點進去身分是同一位成員。
5. 登出 → 按鈕回來；`tf_session` cookie 消失（DevTools → Application → Cookies）。

