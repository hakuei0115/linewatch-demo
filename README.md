# Linewatch 設備後台

繁體中文設備監測作品集。一條虛構風琴紙燈線、三座工位，從負載變化到工單結案都可重現。設備、負載、門檻與維護紀錄完全合成。

![設備總覽與負載趨勢](docs/desktop.png)

## 快速啟動

需要 Node.js 22 LTS（建議 22.22 以上）及可執行 Linux 容器的 Docker Compose v2 以上。首次在專案根目錄執行：

```sh
node scripts/init.mjs
docker compose up --build -d --wait
```

開啟 **http://127.0.0.1:4173**。初始化會建立本機專用的 `.env`，以獨立亂數產生資料庫、Redis、JWT 與兩組使用者密碼。以帳號 **operator** 與該檔的 OP_PASSWORD 登入；唯讀帳號 **viewer** 使用 VIEW_PASSWORD。現有檔案會保留。請將此檔限於操作人員存取，不要貼到截圖、終端紀錄或提交中。帳密只在空資料庫首次建立，修改環境變數不會覆寫現有帳號。

使用 `docker compose down` 停止，MariaDB 資料與 Redis 會話留在具名卷。升級採獨立資料庫，舊版 SQLite 保留原處，此版沒有自動匯入工具。

## 本機程序替代方案

在本次交付的 Windows 整合目錄，可使用已備妥於忽略目錄的可攜版服務：

```powershell
npm ci
npm run init
npm run build
npm run local:windows
```

前往相同網址，按 Ctrl+C 停止本次程序。啟動器只監聽回環，預設 MariaDB 43316、Redis 46379、設備服務 4175，資料寫在 `.local/native-v2`。需要自行取得二進位的新副本可用 MARIADB_HOME 指定含 bin 的 Windows MariaDB 目錄、REDIS_EXE 指定 Redis 伺服器程式；二進位均未納入 Git。本機驗證使用 MariaDB 11.4.5 及 Microsoft 封存的 Windows Redis 3.2.100，相容性測試限回環；常規環境使用 Compose 的 Redis 7.4。

使用自行管理的 MariaDB 11.4、Redis 7.4 時，建立專屬 UTF-8 資料庫 linewatch，授權專用帳號 linewatch 在該庫建表與讀寫，設定 Redis 密碼。在 .env 設好連線後執行 `npm ci`、`npm start`。此命令建置前端並同時啟動 API 與獨立合成設備程序。原生 API 同時供應已建置的靜態資產。若要建立另一個獨立空間，在可直連該資料庫的已安裝副本執行 `node --env-file=.env scripts/space.mjs bench`，產生 bench-operator、bench-viewer 及本機帳密檔；同一對帳號可交接同一空間。

| 環境設定 | 用途 |
|---|---|
| DB_PASSWORD、DB_ROOT_PASSWORD、REDIS_PASSWORD、JWT_SECRET | 由初始化產生。JWT 使用 32 bytes 隨機金鑰；更換後須重新登入 |
| OP_PASSWORD、VIEW_PASSWORD | 首次建立兩個角色的獨立密碼 |
| WEB_PORT、PUBLIC_ORIGIN | 對外回環連接埠和完整來源；原生程序自訂時 PORT 與 WEB_PORT 須一致 |
| DB_HOST、DB_PORT、DB_NAME、DB_USER；REDIS_HOST、REDIS_PORT | 原生服務連線設定；Compose 使用內部服務名稱 |
| DEVICE_URL、DEVICE_PORT | 原生模式預設 http://127.0.0.1:4175 |
| SESSION_SECONDS | 原生模式有效期，預設 1800 秒，可設 1–86400 |

## 操作與權限

| 功能 | 操作員 | 唯讀者 |
|---|---|---|
| 登入、登出、切換設備、重播、查看與匯出歷史 | ✓ | ✓ |
| 注入偏移、回復基準、開單／送檢／結案、重置所屬空間 | ✓ | — |

1. 登入後選「折頁壓輪」，重播最近 60 點，對照 54 N 告警線與 51 N 復原線。前端重播只移動讀取位置。
2. 在「維護工單」建立工單 → 開始處理 → 送交復檢。按「回復基準」加入 12 點後，確認復檢並結案。其他設備可用「注入偏移」重現告警。
3. 在總覽查事件；用設備、類型篩選，翻頁或下載 CSV。工單歷程另可按設備與階段篩選、分頁及下載。手機由左上角開啟導覽。
4. 登出，再使用唯讀帳號登入以檢視同一空間。重置只影響目前帳號所屬空間。

![空白登入畫面](docs/login.png)
![復原後結案與工單歷程](docs/workorder.png)
<img src="docs/mobile.png" width="390" alt="手機設備總覽">

## 架構及獨立規則

```mermaid
flowchart LR
  UI[Vue 3 / TypeScript / Element Plus] --> Stores[Pinia 身分、設備、歷史查詢]
  Stores --> Web[Web / Nginx]
  Web --> API[Node REST API]
  API --> Device[獨立合成設備服務]
  API --> SQL[(MariaDB)]
  API --> Cache[(Redis)]
```

工位各自使用固定種子 7319–7321。讀值由基準、正弦波與小幅可重現擾動合成。折頁壓輪從第 46 點加入 13 N 偏移。平滑值為本點 30% 加前次平滑值 70%；連續三點達到基準 + 8 N 告警，連續四點低於或等於告警線 − 3 N 解除。這些規則只用於示範。合成服務按需產生確定性批次，由 API 提交後才推進模擬時鐘。

MariaDB 遷移建立帳號、空間、工位、最近 60 點採樣、事件、工單與階段歷程。所有寫入在空間列鎖與版本比對下完成；唯一約束防止同一設備告警重複開單。Redis 保存有 TTL 的登入會話及 60 秒版本化讀取快取。每次讀取先取 MariaDB 的 epoch 和 revision，因此舊快取不會取代更新後的資料。Redis 不可用時需驗證身分的操作會失敗。密碼採各自隨機鹽值的 scrypt 雜湊；JWT 由 jose 固定驗證 HS256，登出刪除 Redis 會話。外部主機部署需要自行提供 TLS、資料備份、密碼管理及資源監控。

詳見[實際 REST API 與錯誤碼](docs/api.md)。

## 驗證與交付

執行 `npm ci`、`npm run typecheck`、`npm run build`、`npm test`。整合測試會重置並操作測試空間，請使用專用測試資料庫與帳號。啟動獨立完整系統後，在 PowerShell 執行：

```powershell
$env:LW_TEST_RUN = '1'
node --env-file=.env --test test/api.test.mjs
$env:BROWSER_CHANNEL = 'msedge'
node --env-file=.env scripts/browser.mjs
```

儲存層測試 `node --env-file=.env --test test/persistence.test.mjs test/expiry.test.mjs` 需要能直連專屬 MariaDB 與 Redis，連接埠依環境設定。Compose 環境由 CI 在內部網路執行。瀏覽器測試可改用 Playwright Chromium，清除 BROWSER_CHANNEL 後先執行 `npx playwright install chromium`。測試覆蓋桌機 1440×1080、手機 390×844、角色、重播、維護、查詢、重置與 CSV，更新四張純網頁截圖。

GitHub Actions 在分支、PR 與版本標籤驗證乾淨安裝、型別、建置、測試、五個容器的健康狀態、真實 API、儲存層、重啟與瀏覽器流程。只有 v主版.次版.修訂號 的版本標籤在驗證通過後進入 release 環境，以 packages:write 發布驗證工作實際使用的三個 GHCR 映像，並上傳含 Compose、初始化程式及 images.env 的版本化壓縮檔。啟用前須開放 Actions／GHCR 寫入權限並由管理者設定 release 環境審核與標籤保護。交付檔由 Actions artifacts 取得，保存時間依倉庫設定。解壓後執行 `node scripts/init.mjs`，使用 `docker compose --env-file .env --env-file images.env pull` 及 `docker compose --env-file .env --env-file images.env up --no-build --wait -d`。工作流程沒有連線至部署主機的步驟。