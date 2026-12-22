# Linewatch

[![Linewatch CI](https://github.com/hakuei0115/linewatch-demo/actions/workflows/linewatch.yml/badge.svg?branch=main&event=push)](https://github.com/hakuei0115/linewatch-demo/actions/workflows/linewatch.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-2563eb.svg)](LICENSE)

**Linewatch 是一套繁體中文設備監測與維護工單系統。** 在一條模擬的風琴紙燈生產線上，你可以重播負載變化、追查告警、安排復檢，最後匯出處理紀錄。三台設備的資料都由程式合成，無須連接硬體。

[快速開始](#快速開始) · [試跑一張工單](#試跑一張工單) · [系統架構](#系統架構) · [REST API](docs/api.md) · [貢獻指南](CONTRIBUTING.md)

![設備總覽顯示三台設備，選取的折頁壓輪已超過負載告警門檻](docs/desktop.png)

## 功能

- **監測與重播**　切換折頁壓輪、紙帶送料與貼合壓台，拖曳時間軸，比對最近 60 筆採樣值、平滑值和告警門檻。
- **工單追蹤**　同一筆告警只能開一張工單。設備復原後才能確認復檢並結案。
- **歷史查詢與匯出**　依設備、事件類型或工單階段篩選。CSV 會匯出查詢當時所有符合條件的紀錄，包含其他分頁。
- **角色與工作空間**　操作員和唯讀者共用同一份進度。不同工作空間各自保存設備狀態、事件與工單。

<details>
<summary>查看登入、工單結案與手機版畫面</summary>

![輸入帳號與密碼的登入頁](docs/login.png)
![折頁壓輪復原後的已結案工單與歷程](docs/workorder.png)
<img src="docs/mobile.png" width="390" alt="手機版在負載趨勢圖上方提供工位切換">

</details>

## 快速開始

準備 Git 與 Node.js 22.13 以上版本。先取得原始碼並建立本機設定，再選用 Docker Compose 或本機服務啟動。

```sh
git clone https://github.com/hakuei0115/linewatch-demo.git
cd linewatch-demo
node scripts/init.mjs
```

初始化程式會建立 `.env`，隨機產生兩組登入密碼和服務金鑰。若檔案已存在，程式會原樣保留。請勿將密碼貼進議題、截圖或提交。

### 使用 Docker Compose

需要能執行 Linux 容器的 Docker 與支援 `--wait` 的 Compose。執行下列指令即可建置前端、啟動五個服務並等待健康檢查完成。

```sh
docker compose up --build -d --wait
```

開啟 [http://127.0.0.1:4173](http://127.0.0.1:4173)，使用下表的帳號和本機 `.env` 中對應的密碼登入。

| 帳號 | 密碼欄位 | 可用操作 |
| --- | --- | --- |
| `operator` | `OP_PASSWORD` | 瀏覽與匯出、模擬負載、處理工單、重置展示 |
| `viewer` | `VIEW_PASSWORD` | 瀏覽、重播、查詢與匯出 |

執行 `docker compose ps` 查看服務狀態，或用 `docker compose logs api` 檢查 API 啟動紀錄。結束時執行 `docker compose down`，具名資料卷會保留。

### 使用本機服務

已有 MariaDB 11.4 與 Redis 7.4 時，可直接用 Node.js 執行 API 和合成設備服務。

1. 在 MariaDB 建立字元集為 `utf8mb4` 的 `linewatch` 資料庫，讓專用帳號能在此庫建表、建立外鍵及讀寫資料。
2. 確認 Redis 已設定密碼。在 `.env` 填入兩個服務的連線設定，詳見[環境變數](#環境變數)。
3. 執行下列指令。API 會建立資料表並在帳號表為空時建立兩個帳號，登入網址與上方相同。

```sh
npm ci
npm start
```

<details>
<summary>Windows 可攜版服務與額外的展示空間</summary>

將 `MARIADB_HOME` 指向含 `bin` 的 Windows 版 MariaDB 目錄，`REDIS_EXE` 指向 Redis 伺服器執行檔。這些程式需自行準備。啟動器會檢查密碼格式，請使用初始化程式產生的 `.env`。

```powershell
npm ci
npm run build
npm run local:windows
```

啟動器預設在本機使用 MariaDB `43316`、Redis `46379` 和設備服務 `4175`，資料保存在 `.local/native-v2`。按 Ctrl+C 停止服務。

若 Node.js 能直連已初始化的 MariaDB，可執行 `node --env-file=.env scripts/space.mjs bench` 建立獨立空間。新帳號為 `bench-operator` 和 `bench-viewer`，密碼保存在 `.local/` 下由指令提示的檔案。

</details>

從舊版升級時，原有 SQLite 檔案會保留。新版使用獨立的 MariaDB 資料庫，不會自動匯入舊資料。

## 試跑一張工單

**折頁壓輪從第 46 筆採樣開始偏移，為什麼到第 50 筆才告警？** 用 `operator` 登入初始班次，按下「重播」就能看到負載變化。

| 步驟 | 操作 | 預期結果 |
| --- | --- | --- |
| 1 | 在「設備總覽」選取「折頁壓輪」，查看第 48 至 50 筆採樣 | 平滑負載連續三筆達到 54 N，觸發一次告警 |
| 2 | 前往「維護工單」，依序選「建立維護工單」、「開始處理」、「送交復檢」 | 工單進入待復檢，告警仍在時無法結案 |
| 3 | 選「回復基準」，再選「確認復檢並結案」 | 新增 12 筆採樣，負載回穩，工單 `FL-02/001` 結案 |
| 4 | 在「設備工單歷程」選「查事件」，類型選「工單」 | 可查看四筆階段紀錄，並用「匯出 CSV」下載 |

想再試一次，可在其他設備選「注入偏移」。**「重置展示」會清除目前空間的事件和工單**，同一空間的其他使用者也會看到初始班次。

## 系統架構

```mermaid
flowchart LR
    UI["Vue 3 · TypeScript<br/>Element Plus · Pinia"] -->|HTTP| Web["Web · Nginx"]
    Web -->|REST| API["Node.js API"]
    API -->|請求採樣批次| Device["合成設備服務"]
    API -->|交易讀寫| DB[("MariaDB")]
    API -->|登入狀態與快取| Cache[("Redis")]
```

[Compose](compose.yaml) 只將 Web 連接埠綁定至本機。直接使用 Node.js 啟動時，API 也會提供建置好的前端檔案。

- **資料生成**　每個工位使用固定種子。合成服務按請求產生每批 12 筆採樣，寫入成功才推進模擬時間。拖曳或重播圖表不會改動資料。
- **告警判定**　這套獨立設計的展示規則將本次讀值的 30% 加上前次平滑值的 70%。折頁壓輪的平滑負載連續三筆達到 54 N 才告警，連續四筆低於或等於 51 N 才復原。
- **資料一致性**　MariaDB 在同一筆交易內檢查版本並更新設備、事件和工單。兩人同時操作時，較舊的版本會收到 `409`，重新載入後即可核對最新進度。
- **登入與權限**　API 驗證 JWT、Redis 中的登入狀態及帳號角色。登出會撤銷該次登入。設備快取依資料版本區分，保留 60 秒。

詳見 [REST API、請求參數與錯誤碼](docs/api.md) 和 [MariaDB 資料表定義](server/schema.sql)。

## 環境變數

[`.env.example`](.env.example) 列出基本欄位。首次使用請執行 `node scripts/init.mjs`。帳號建立後，修改 `.env` 不會同步變更資料庫內的登入密碼。

| 設定 | 用途與預設值 |
| --- | --- |
| `OP_PASSWORD`、`VIEW_PASSWORD` | 首次建立操作員與唯讀者時使用的兩組不同密碼 |
| `JWT_SECRET` | 初始化程式產生的 32 位元組亂數金鑰，採十六進位表示 |
| `DB_PASSWORD`、`DB_ROOT_PASSWORD`、`REDIS_PASSWORD` | 資料庫帳號、資料庫管理員及 Redis 密碼。本機自管模式使用既有服務的連線密碼 |
| `WEB_PORT`、`PUBLIC_ORIGIN` | 預設 `4173` 與 `http://127.0.0.1:4173`。需與瀏覽器實際開啟的來源一致 |
| `DB_HOST`、`DB_PORT`、`DB_NAME`、`DB_USER` | 本機預設 `127.0.0.1`、`3306`、`linewatch`、`linewatch` |
| `REDIS_HOST`、`REDIS_PORT` | 本機預設 `127.0.0.1`、`6379` |
| `PORT`、`DEVICE_PORT`、`DEVICE_URL` | 本機 API 預設 `4173`，須與 `WEB_PORT` 相同。設備服務預設 `4175`，`DEVICE_URL` 預設 `http://127.0.0.1:4175` |
| `SESSION_SECONDS` | 本機登入有效秒數，預設 `1800`，範圍 `1–86400` |

## 專案結構

| 路徑 | 內容 |
| --- | --- |
| [`src/`](src/) | Vue 頁面、趨勢圖、登入與 Pinia 狀態管理 |
| [`server/`](server/) | REST API、設備服務、告警與工單規則、資料存取 |
| [`deploy/`](deploy/) | Nginx 靜態檔案與 API 代理設定 |
| [`scripts/`](scripts/) | 初始化、服務啟動、工作空間與瀏覽器測試 |
| [`test/`](test/) | 單元、API、資料保存及登入到期測試 |
| [`docs/`](docs/) | API 參考文件與實測截圖 |

## 測試與交付

在已安裝相依套件的專案目錄執行以下檢查，不必先啟動資料庫。

```sh
npm run typecheck
npm test
npm run build
```

[GitHub Actions](.github/workflows/linewatch.yml) 會在分支推送與 Pull Request 上啟動完整的 Compose 環境，執行 API 與儲存層測試，重啟 MariaDB 和 Redis 後驗證資料，再用 Chromium 跑桌機及手機操作。詳見[如何在本機重現測試](CONTRIBUTING.md#整合測試)。

通過驗證的 `vX.Y.Z` 版本標籤可觸發映像與 Compose 套件交付。一般分支推送只做驗證。發版設定與套件使用方式請見[版本交付](CONTRIBUTING.md#版本交付)。

## Roadmap

以下是可討論的改進方向，歡迎在[議題區](https://github.com/hakuei0115/linewatch-demo/issues)提出使用情境。

- [ ] 讓使用者自訂合成負載情境，儲存後可再次重播。
- [ ] 在同一條時間軸對照負載變化、告警和工單階段。
- [ ] 依模擬時間區間篩選事件，並沿用該範圍匯出 CSV。

## 參與開發

歡迎回報問題、改善文件或提交 Pull Request。請先閱讀[貢獻指南](CONTRIBUTING.md)，範例與測試一律使用合成資料。

## 授權與致謝

Linewatch 採用 [MIT 授權](LICENSE)，著作權人為 [hakuei0115](https://github.com/hakuei0115)。

感謝 [Vue](https://vuejs.org/)、[Pinia](https://pinia.vuejs.org/)、[Element Plus](https://element-plus.org/)、[MariaDB](https://mariadb.org/)、[Redis](https://redis.io/) 與 [Playwright](https://playwright.dev/) 社群提供開發與測試工具。
