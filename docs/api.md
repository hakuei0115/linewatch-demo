# 本機 REST API

Web 與 API 使用相同來源。寫入請求須帶符合 PUBLIC_ORIGIN 的 Origin 及 X-Linewatch-Request: 1；有本文時採 application/json。登入會設定 HttpOnly、SameSite=Strict 的 Cookie。每次已登入請求都驗證 JWT 簽章、issuer、audience、sub、iat、exp、jti，查 Redis 有效會話及資料庫帳號。預設 1,800 秒到期，有效期內可主動登出。HTTPS 來源會加 Secure；HTTP 僅接受回環來源設定。登入限流每分鐘每帳號 16 次、每連線來源 80 次，反向代理後來源額度共用。

| 方法與路徑 | 用途與參數 |
|---|---|
| POST /api/sessions | username、password；201 設定 Cookie |
| GET /api/session | 目前帳號、角色；匿名時 user 為 null |
| DELETE /api/session | 204；撤銷 Redis 會話並清 Cookie |
| GET /api/devices | 三工位、各最近 60 點、工單、epoch、until、tick 與角色 |
| POST /api/devices/{id}/batches | mode 為 offset 或 baseline；由合成服務取得 12 點後交易寫入，201 |
| POST /api/work-orders | device 為設備 ID；同一告警 episode 最多一張，201 |
| PATCH /api/work-orders/{serial} | phase 為整數 1、2、3，依序處理、送檢、結案。網址以 FL-02~001 表示畫面上的 FL-02/001，200 |
| DELETE /api/workspace | 重置登入帳號所屬空間、輪替 epoch，204 |
| GET /api/events 或 /api/events.csv | 以 device、kind 篩選，kind 可為啟動、告警、復原、工單、模擬 |
| GET /api/work-orders 或 /api/work-orders.csv | 以 device、phase（0–3）篩選；從歷程還原快照當時的階段 |
| GET /health | MariaDB 與 Redis 皆可用回 200，否則 503。設備服務另有自己的 /health |

設備寫入、工單與重置均須傳 If-Match。取 GET /api/devices 的 epoch 和 until，以冒號連接並包一層雙引號。伺服器鎖定空間列後比較版本，資料變動時回 409；重新讀取，核對後再送出。查詢及 CSV 均必填同一組 epoch、until。清單 page 從 1 開始，每頁 5 筆，回傳 items 及 total。CSV 使用相同 SQL 條件與事件序號上界，回傳全部符合的資料，含 UTF-8 BOM、中文標頭、引號及公式前綴跳脫。重置前的快照回 409。

| 狀態碼 | 情況 |
|---|---|
| 400 / 413 / 415 | 欄位或範圍錯誤、超過 4096 bytes、非 JSON |
| 401 / 403 | 帳密錯誤或登入失效、無權操作或來源不符 |
| 404 / 409 / 428 | 找不到資源、版本或狀態衝突、缺少寫入版本 |
| 429 / 503 | 登入節流、相依服務暫不可用 |

內部合成設備服務的 POST /batches 接受設備 ID、種子、樣本序號及模式。它只回傳確定性採樣批次；外部瀏覽器沒有該服務的發布連接埠。API 驗證批次數量與順序後負責平滑、告警、復原、持久化及事件登錄。