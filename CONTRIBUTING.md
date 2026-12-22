# 參與 Linewatch 開發

可以從文件勘誤、重現問題或補一筆測試開始。若想加入新功能，歡迎先在[議題區](https://github.com/hakuei0115/linewatch-demo/issues)描述誰會使用、想完成什麼，以及預期看到的結果。

## 回報問題

請附上作業系統、Node.js 版本、啟動方式、操作角色和最短重現步驟。若是圖表或工單問題，請說明設備、採樣位置和工單階段。例如「操作員在折頁壓輪告警仍存在時，能按下確認復檢並結案」就能直接寫成測試。

範例請使用專案內建的合成資料。分享截圖或記錄前，請遮掉密碼、Cookie、金鑰、連線資訊與個人資料。不要貼出 `.env` 或 `.local/` 的內容。

## 開發流程

1. 從最新的 `main` 建立分支。請依 [README 的快速開始](README.md#快速開始) 準備環境。
2. 以一個可驗證的行為為單位修改。若變更 API，請同步更新 [API 文件](docs/api.md) 和對應測試。
3. 執行基本檢查。若改動畫面、身分驗證或資料讀寫，再執行對應的整合測試。
4. 開啟 Pull Request，說明改動目的、驗證方式和未測項目。畫面異動請附桌機與手機截圖。

```sh
npm ci
npm run typecheck
npm test
npm run build
```

`npm test` 只跑單元測試，涵蓋合成資料重現、告警與復原、工單狀態和 CSV 欄位處理。

## 整合測試

> [!WARNING]
> 測試會重置展示空間、建立工單、重啟服務並覆寫 `docs/` 內的四張截圖。請在獨立的測試副本執行，使用專屬資料卷與帳密，並先確認本機 `4173` 可用。

以下範例使用 PowerShell，沿用[驗證工作流程](.github/workflows/linewatch.yml)的順序。先在測試副本執行 `npm ci`，再建立環境。`COMPOSE_PROJECT_NAME` 讓測試容器與具名資料卷使用獨立的專案名稱。

```powershell
$env:COMPOSE_PROJECT_NAME = 'linewatch-test'
$env:LW_TEST_RUN = '1'
node scripts/init.mjs
docker compose up --build -d --wait
```

### API 與儲存層

先測 API，再從 Compose 內部網路執行需要直連 MariaDB 與 Redis 的測試。API 測試會建立已結案工單，後面的重啟檢查會讀取這筆紀錄。

```powershell
node --env-file=.env --test test/api.test.mjs
docker compose run --rm --no-deps -v "${PWD}/test:/app/test:ro" -e LW_TEST_RUN=1 api node --test test/persistence.test.mjs test/expiry.test.mjs
docker compose restart db redis
docker compose up -d --wait
node --env-file=.env scripts/check-persisted.mjs
```

重啟後應能讀回 `FL-02` 的結案工單，累計採樣為 72 筆。趨勢圖只顯示最近 60 筆。

### 瀏覽器

```powershell
npx playwright install chromium
node --env-file=.env scripts/browser.mjs
```

若已安裝 Microsoft Edge，可略過 Chromium 安裝並先設定 `$env:BROWSER_CHANNEL = 'msedge'`。測試會在 1440 × 1080 和 390 × 844 兩種尺寸下操作登入、選取工位、重播、結案、篩選、分頁和下載，並檢查唯讀權限。

測試結束後，請在同一個 PowerShell 視窗停止測試環境，清除本次工作階段的測試設定。

```powershell
docker compose down
Remove-Item Env:LW_TEST_RUN, Env:COMPOSE_PROJECT_NAME -ErrorAction SilentlyContinue
```

## 版本交付

[GitHub Actions](https://github.com/hakuei0115/linewatch-demo/actions/workflows/linewatch.yml) 會驗證 Pull Request、分支推送及以 `v` 開頭的標籤。只有符合 `vX.Y.Z` 格式、三段皆為數字且通過驗證的標籤，才會發布映像及交付檔。

維護者首次發版前，請檢查 `release` 環境的審核設定、標籤保護，以及 GitHub Container Registry 的套件寫入權限。發版工作會沿用已測試的 Web、API 和設備服務映像，並將 Compose 設定、初始化程式、文件和 `images.env` 打包成 Actions artifact。部署主機由使用者自行管理。

若要使用已發布的套件，請先確認具備映像讀取權限。下載並解壓縮該版本的 `linewatch-vX.Y.Z.tar.gz` 後，在解壓縮目錄執行以下指令。

```sh
node scripts/init.mjs
docker compose --env-file .env --env-file images.env pull
docker compose --env-file .env --env-file images.env up --no-build -d --wait
```

使用 [README 的帳號說明](README.md#使用-docker-compose) 登入。若自行對外提供服務，請另行配置 HTTPS、備份與存取控制。
