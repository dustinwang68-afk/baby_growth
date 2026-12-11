# 宝宝成长档案 Baby Growth Archive

供一个家庭长期记录宝宝成长的多设备 **PWA**（可安装到手机桌面）：注册登录、创建/加入家庭、记录喂养 / 睡眠 / 换尿布 / 疫苗 / 体温用药，写家人日记并互相留言，按月/按日的时间轴首页，一键导出 / 导入 JSON 备份。

> **关于验证**：这份代码是在一个**禁止出站网络访问**的沙箱环境里编写的（`npm install` 会直接因 DNS 解析失败而报错），本轮交付**没有**在该环境里实际跑起来验证过。代码经过了仔细的人工审查（字段对齐、SQL 语句、Postgres/IPv4 连接方式等都查证过官方文档），但请你按下面的步骤实际部署一遍，遇到报错把日志发给我，我可以继续修。

---

## 一、整体架构：为什么不是"全部放在 GitHub 上"

你要求"做成 PWA 并部署在 GitHub 上"，但 **GitHub Pages 只能托管纯静态文件**，没法运行 Fastify 这样的后端服务、也没法跑数据库。而这个 app 的核心需求是"多设备看到同一份家庭数据"，必须有一个真实在线的服务端 + 数据库。

所以实际架构是三块免费服务拼在一起，**全程不需要信用卡**：

| 模块 | 放在哪 | 作用 | 免费额度 |
|---|---|---|---|
| 前端（PWA） | **GitHub Pages** | 静态页面 + 可安装到手机桌面 | 完全免费，无限制 |
| 后端 API | **Render**（Web Service，直接连你的 GitHub 仓库，push 即自动重新部署） | 跑 Fastify，处理登录/记录/日记等所有接口 | 免费，但 15 分钟没请求会"休眠"，之后第一个请求要等约 1 分钟唤醒 |
| 数据库 + 照片存储 | **Supabase**（免费 Postgres + Storage） | 数据的唯一真实来源；日记照片存在 Supabase Storage | 永久免费（不像 Render 的免费 Postgres 30 天就会过期删除），500MB 数据库 + 1GB 文件存储，项目连续 **7 天没有任何访问会自动暂停**，在 Supabase 控制台点一下 "Restore/Resume" 即可恢复，数据不会丢 |

代码仓库本身仍然只有一个，放在 GitHub：`frontend/` 的构建产物由 GitHub Actions 自动发布到 GitHub Pages；`backend/` 由 Render 监听同一个仓库自动部署。你只需要维护这一个仓库。

---

## 二、部署步骤（照着做一遍，大概 20–30 分钟）

### 第 1 步：建 GitHub 仓库并推送代码

```bash
cd baby-growth-app
git init   # 如果 git status 显示已经是仓库就跳过
git add .
git commit -m "init: baby growth PWA"
# 去 github.com 新建一个空仓库，比如叫 baby-growth-app，然后：
git remote add origin https://github.com/<你的用户名>/baby-growth-app.git
git branch -M main
git push -u origin main
```

### 第 2 步：建 Supabase 项目（数据库 + 照片存储，免费，无需信用卡）

1. 打开 [supabase.com](https://supabase.com) → 用 GitHub 账号注册/登录 → **New Project**。
2. 随便填项目名，设置一个数据库密码（**记下来**，后面要用），区域选离你最近的（比如 Singapore）。
3. 等 1-2 分钟项目创建完成后，左侧菜单 **Project Settings → Database**，找到 **Connect** 按钮，弹出的面板里选 **"Session pooler"**（⚠️ 不要选 "Direct connection"，那个是 IPv6-only，Render 连不上），记下 **Connection parameters** 里的 `host`、`port`、`user`、`database` 四个值（下一步要分别填到 Render 的环境变量里）。
   > 不建议手动拼接完整的 `postgresql://user:password@host:port/db` 连接串再粘到 Render——如果密码里有特殊字符需要做 URL 转义，手动拼接很容易出错且不易察觉（后端会报 `password authentication failed`，看起来像密码错了，其实是拼接格式错了）。本项目的后端支持直接用 `PGHOST`/`PGPORT`/`PGUSER`/`PGPASSWORD`/`PGDATABASE` 五个独立变量，密码整个粘到 `PGPASSWORD` 一个字段里就行，不用手动拼接。
4. 左侧菜单 **Storage** → **New bucket**，名字填 `media`，**Public bucket 打开**（这样上传的照片才能直接显示），创建。
5. 左侧菜单 **Project Settings → API**，记下两个值：
   - **Project URL**（形如 `https://xxxx.supabase.co`）→ 对应 `SUPABASE_URL`
   - **service_role** 密钥（不是 anon key！在 "Project API keys" 里，点显示）→ 对应 `SUPABASE_SERVICE_ROLE_KEY`。**这个密钥只填在 Render 后端的环境变量里，绝不能出现在前端代码或公开仓库里**。

### 第 3 步：把后端部署到 Render

1. 打开 [render.com](https://render.com) → 用 GitHub 账号注册/登录 → **New +** → **Web Service**。
2. 选择 Connect 你刚才推送的 GitHub 仓库。
3. 关键配置：
   - **Root Directory**：`backend`
   - **Runtime**：Node
   - **Build Command**：`npm install && npm run build`
   - **Start Command**：`npm start`
   - **Instance Type**：Free
4. **Environment** 里添加这几个变量：

   | 变量名 | 值 |
   |---|---|
   | `PGHOST` | 第 2 步 Session pooler 的 host，形如 `aws-0-ap-southeast-1.pooler.supabase.com` |
   | `PGPORT` | `5432` |
   | `PGUSER` | 第 2 步 Session pooler 的 user，形如 `postgres.xxxxxxxxxxxx` |
   | `PGPASSWORD` | 第 2 步设置的数据库密码（整个密码粘贴进去，不用拼接、不用转义） |
   | `PGDATABASE` | `postgres` |
   | `JWT_SECRET` | 随便一串长随机字符串，例如用 `openssl rand -hex 32` 生成，或者点 Render 环境变量输入框旁边的 "Generate" |
   | `CORS_ORIGIN` | 先填 `*`，等第 4 步拿到 GitHub Pages 域名后回来改成那个域名（例如 `https://你的用户名.github.io`） |
   | `SUPABASE_URL` | 第 2 步的 Project URL |
   | `SUPABASE_SERVICE_ROLE_KEY` | 第 2 步的 service_role 密钥 |
   | `SUPABASE_STORAGE_BUCKET` | `media` |

5. 点 **Create Web Service**。第一次构建要几分钟，成功后你会得到一个形如 `https://baby-growth-backend-xxxx.onrender.com` 的地址——**记下这个地址**，这是 `API_BASE_URL`。
6. 打开这个地址加 `/api/health`（例如 `https://baby-growth-backend-xxxx.onrender.com/api/health`），能看到 `{"ok":true}` 就说明后端跑起来了，并且启动时已经自动建好了数据库表。

> Render 免费服务 15 分钟没有请求会休眠，家人很久没打开 app 后第一次操作会转圈等待约 30–60 秒（唤醒时间），属于免费额度正常现象，不是故障。

### 第 4 步：把前端发布到 GitHub Pages

1. GitHub 仓库页面 → **Settings → Pages**，"Build and deployment" 的 **Source** 选 **GitHub Actions**。
2. 仓库页面 → **Settings → Secrets and variables → Actions → Variables** 标签页 → **New repository variable**：
   - Name: `API_BASE_URL`
   - Value: 第 3 步拿到的 Render 地址，**不要带结尾斜杠**，例如 `https://baby-growth-backend-xxxx.onrender.com`
3.（可选，但建议做）本地各自跑一次 `npm install` 并把生成的 `package-lock.json` 提交上去，这样依赖版本是锁定的、构建更快更稳定：
   ```bash
   cd backend && npm install && cd ..
   cd frontend && npm install && cd ..
   git add backend/package-lock.json frontend/package-lock.json
   git commit -m "chore: add lockfiles"
   git push
   ```
   不做这一步也完全可以直接进行下一步——CI 工作流不依赖锁定文件。
4. push 到 `main` 会自动触发 `.github/workflows/deploy-pages.yml`（仓库页面 **Actions** 标签页能看到进度），几分钟后完成，访问：
   ```
   https://<你的用户名>.github.io/<仓库名>/
   ```
5. 回到 Render 后端的环境变量，把 `CORS_ORIGIN` 改成 `https://<你的用户名>.github.io`（只要协议+域名，不要仓库路径），保存后 Render 会自动重新部署一次。

至此，手机和电脑都可以打开上面那个 `github.io` 链接使用了，而且可以"添加到主屏幕"安装成 PWA。

### 第 5 步：开启"每天 18:00 推送提醒"（可选）

这一步让家庭成员每天 18:00 收到一条提醒记录宝宝日常的推送通知。原理是 Web Push：每个人需要先在"设置"页里点一次"开启每日 18:00 提醒"（浏览器会弹出"允许通知"），之后服务器才能定时推给他们。

1. **生成一对 VAPID 密钥**（用于给推送签名，不是任何人的账号密码，是这个 App 专用的一组随机密钥）。本地有 Node 的话：
   ```bash
   node -e '
   const crypto = require("crypto");
   function b64urlToBuf(s){s=s.replace(/-/g,"+").replace(/_/g,"/");while(s.length%4)s+="=";return Buffer.from(s,"base64");}
   function bufToB64url(b){return b.toString("base64").replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");}
   const {publicKey,privateKey}=crypto.generateKeyPairSync("ec",{namedCurve:"prime256v1"});
   const pub=publicKey.export({format:"jwk"}), priv=privateKey.export({format:"jwk"});
   const x=b64urlToBuf(pub.x), y=b64urlToBuf(pub.y), d=b64urlToBuf(priv.d);
   console.log("VAPID_PUBLIC_KEY="+bufToB64url(Buffer.concat([Buffer.from([4]),x,y])));
   console.log("VAPID_PRIVATE_KEY="+bufToB64url(d));
   '
   ```
   也可以用 `npx web-push generate-vapid-keys`。
2. **再生成一个随机密钥**作为定时任务的口令（谁都可以，比如 `openssl rand -hex 32`），记作 `CRON_SECRET`。
3. 回到 Render 后端的 **Environment**，新增：

   | 变量名 | 值 |
   |---|---|
   | `VAPID_PUBLIC_KEY` | 第 1 步生成的公钥 |
   | `VAPID_PRIVATE_KEY` | 第 1 步生成的私钥 |
   | `VAPID_SUBJECT` | `mailto:` 加你的邮箱，例如 `mailto:you@example.com`（推送协议要求，不会展示给用户） |
   | `PUSH_CRON_SECRET` | 第 2 步生成的 `CRON_SECRET`，两边必须完全一致 |

   保存后 Render 会自动重新部署一次。
4. 仓库页面 → **Settings → Secrets and variables → Actions → Secrets** 标签页（注意是 **Secrets**，不是 Variables）→ **New repository secret**：
   - Name: `CRON_SECRET`
   - Value: 第 2 步生成的同一个值
5. `.github/workflows/daily-push.yml` 会在每天 UTC 10:00（即北京/新加坡时间 18:00）自动调用后端触发推送，无需手动操作；也可以在 **Actions** 标签页手动点 "Run workflow" 立即测试一次。GitHub 的定时任务偶尔会晚几分钟触发，属于正常现象。

---

## 三、PWA 怎么安装 / 验证

- **iPhone (Safari)**：打开链接 → 分享按钮 → "添加到主屏幕"。
- **Android (Chrome)**：打开链接 → 右上角菜单 → "安装应用"（或地址栏会自动出现安装图标）。
- **桌面 Chrome/Edge**：地址栏右侧会出现一个"安装"图标。

验证离线能力：安装后先正常打开一次 App（联网状态下），把手机切到飞行模式，重新打开图标 —— 应该仍能看到已加载过的界面外壳（新数据请求会失败并显示错误提示，这是预期行为：离线时拿不到最新家庭数据，但壳子和静态资源能秒开）。

实现方式见 `frontend/public/sw.js`：手写的 Service Worker，"网络优先、离线兜底"策略，不依赖任何构建插件，便于你直接读懂和修改。`frontend/public/manifest.webmanifest` 定义图标、名称、主题色。图标在 `frontend/public/icons/`，是本轮生成的一套原创奶嘴图标（奶油白→粉色渐变），如果想换成自己的图，替换这几个 PNG 文件并保持文件名、尺寸一致即可。

---

## 四、本地开发 / 本地整体试跑

### 方式 A：分别起前后端（日常开发推荐）

```bash
# 后端：最省事的方式是直接用第 2 步申请的 Supabase 连接串（这样本地和线上用
# 同一份数据，不用额外装本地数据库）：
cd backend
npm install
export DATABASE_URL="postgresql://postgres.xxxx:[YOUR-PASSWORD]@aws-0-xx.pooler.supabase.com:5432/postgres"
export SUPABASE_URL="https://xxxx.supabase.co"
export SUPABASE_SERVICE_ROLE_KEY="你的 service_role key"
npm run dev        # 监听 4000 端口，启动时自动建表

# 如果想完全离线开发、不碰 Supabase：自己起一个本地 Postgres，并额外加一条
# export PGSSL=disable（本地 Postgres 默认不开 SSL，不加这条会连接失败）。

# 前端（新开终端）
cd frontend
npm install
npm run dev         # 监听 5173，已配置好 /api 到 4000 的开发代理
```

浏览器打开 `http://localhost:5173`。

### 方式 B：docker compose 一条命令整体试跑（本地 Postgres，不碰 Supabase）

```bash
cp .env.example .env
docker compose up --build
# 浏览器打开 http://localhost:8080
```

这个模式用的是本地容器里的 Postgres，数据库部分完全可用；如果 `.env` 里没填 `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY`，上传照片会收到清晰的"未配置"错误提示（不会导致应用崩溃），填上这两个值就能测试完整的照片上传流程了。

### 多设备 / 多浏览器联调

- 两个不同浏览器（如 Chrome 隐身窗口 + 普通窗口）分别登录账号 A、B，用同一个邀请码加入同一家庭，刷新即可看到对方的增删。
- 手机和电脑在同一局域网时，用电脑的局域网 IP 访问本地开发地址，同样可验证同步（这一步也可以直接跳过，用部署好的 GitHub Pages 地址测，更接近真实使用场景）。

---

## 五、技术选型与理由

| 模块 | 选择 | 理由 |
|---|---|---|
| 前端 | React + Vite + TypeScript，HashRouter | 轻量、HMR 快；用 HashRouter（路由形如 `#/logs`）是因为 GitHub Pages 不支持服务端把深链接重写回 `index.html`，哈希路由完全不需要服务端配合 |
| 后端 | Node.js + Fastify + TypeScript | 启动快、插件生态全（CORS/JWT/multipart 都是官方插件） |
| 数据库 | Postgres（托管在 Supabase 免费层） | 真正长期免费、不过期、不需要信用卡；SQL 迁移脚本内置在 `src/db.ts`，启动时自动检查并执行未应用的迁移 |
| 照片存储 | Supabase Storage（公开 bucket） | Render 免费层磁盘不持久化（每次重新部署/重启都会清空），不能用来存照片，必须用独立的对象存储 |
| 托管 | GitHub Pages（前端）+ Render（后端） | 两者都有真正免费、不需要信用卡的档位；用 GitHub Actions 让"push 到 main 自动发布前端"全自动化，后端则用 Render 自带的 GitHub 集成自动重新部署 |

### 为什么不直接把数据存在 GitHub 仓库里？

技术上可行（比如把数据存成仓库里的 JSON，用 GitHub API 读写），但需要把一个有写权限的 GitHub token 嵌进前端代码里，任何打开浏览器开发者工具的人都能看到并拿走这个 token，而且多人同时写入容易冲突、没有事务保证。对于家庭隐私数据来说风险偏高，所以选择了"真正的数据库 + 服务端鉴权"这条路，仍然保持免费、无需信用卡。

---

## 六、目录结构

```
baby-growth-app/
├── .github/workflows/deploy-pages.yml   # push 到 main 自动构建前端并发布到 GitHub Pages
├── backend/              # Fastify + TypeScript + Postgres(pg)
│   ├── src/
│   │   ├── db.ts          # Postgres 连接 + 内置迁移系统
│   │   ├── auth.ts        # JWT 鉴权 / 家庭成员校验中间件
│   │   ├── storage.ts     # 上传图片到 Supabase Storage
│   │   ├── index.ts       # 服务入口
│   │   └── routes/         # auth / families / baby / logs / diaries / media / timeline / backup
│   └── Dockerfile         # 仅用于 docker compose 本地试跑；Render 部署直接用 Node 运行时，不走这个文件
├── frontend/             # React + Vite + TypeScript + PWA
│   ├── public/
│   │   ├── manifest.webmanifest
│   │   ├── sw.js           # 手写 Service Worker（网络优先、离线兜底）
│   │   └── icons/           # PWA 图标
│   ├── src/
│   │   ├── pages/           # Login / Register / FamilySetup / Home(时间轴) / Logs / Diary / Settings / Backup / More / Placeholder
│   │   ├── api/client.ts    # fetch 封装，支持 VITE_API_BASE 跨域指向 Render 后端
│   │   └── ...
│   └── nginx.conf         # 仅用于 docker compose 本地试跑
├── docker-compose.yml    # 本地一键试跑（本地 Postgres，不等于生产部署）
├── .env.example
└── README.md
```

---

## 七、数据库迁移、备份与恢复

- 迁移脚本内置在 `backend/src/db.ts`，服务每次启动（本地 `npm run dev`、Render 部署）都会自动检查并执行尚未应用的迁移，记录在 `_migrations` 表里，不会重复建表或丢数据。新增字段/表：在 `migrations` 数组里追加一条 `{ name: "0002_xxx", sql: "..." }` 即可。
- 单独手动跑一次迁移（不启动 HTTP 服务）：`cd backend && DATABASE_URL=... npm run migrate`。
- **导出**：登录后「更多 → 数据备份与恢复 → 导出 JSON 备份」。
- **导入**：同一页面选择之前导出的 JSON 文件上传，数据会追加导入到当前家庭（id 会重新生成，不会冲突）；注意导入的照片 URL 仍指向原 Supabase 项目的 Storage，只有恢复到同一个 Supabase 项目时缩略图才能正常显示。
- Supabase 项目本身也有数据库层面的每日自动备份（免费层是否保留以 Supabase 当前政策为准），JSON 导出是应用层面的、跨项目都能用的保险手段。

---

## 八、已知限制 / 后续可做

- **Render 免费层冷启动**：15 分钟无请求后休眠，下次请求要等约 30–60 秒唤醒。如果你愿意，之后可以配一个每 10 分钟 ping 一次 `/api/health` 的免费监控服务（如 UptimeRobot）来让它基本保持常驻，不强制要求。
- **Supabase 免费项目 7 天无活动会自动暂停**：若全家出远门超过一周没打开 app，再打开时可能需要去 Supabase 控制台点一下 "Resume project"（数据不会丢，只是需要手动唤醒）。
- **一人一家庭**的简化模型，和此前版本一致；多家庭切换需要额外的 UI。
- 多设备同步仍是"刷新可见"，不是 WebSocket 实时推送。
- **每日 18:00 推送提醒**（见第五步）依赖 iOS/Android 浏览器的 Web Push 支持：iPhone 需要先"添加到主屏幕"、从主屏幕图标打开才能收到推送（Safari 网页标签页里不支持）；触发时间由 GitHub Actions 的定时任务决定，可能有几分钟误差；长期不用的设备收到的推送会在发送失败后自动清理订阅记录。
- 没有自动化测试，依赖手工验收步骤（见第九节）。

---

## 九、验收步骤

1. 打开 Render 后端地址 + `/api/health`，确认 `{"ok":true}`。
2. 打开 GitHub Pages 地址，注册账号、创建家庭、填写宝宝信息。
3. 换一个浏览器（或手机）注册第二个账号，用邀请码加入同一家庭；A 新增一条记录，B 刷新可见；A 删除，B 刷新也消失。
4. 在「日记」页上传一张照片发布，确认图片能正常显示（这一步验证的是 Supabase Storage 配置是否正确：bucket 建了、设成了 Public、service_role key 填对了）。
5. 手机浏览器打开地址，确认 375px 宽度下无横向滚动，并尝试"添加到主屏幕"安装成 PWA，断网后重新打开确认壳子仍能打开。
6. 「更多 → 数据备份」导出 JSON，确认下载成功。
