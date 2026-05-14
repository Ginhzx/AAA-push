# 部署指南

一步一步照做即可，预计 30 分钟完成。

---

## 一、安装 Node.js（如果已安装可跳过）

1. 浏览器打开 https://nodejs.org
2. 下载左边那个 **LTS** 版本（右边是开发版，不要下）
3. 双击安装，一路点 **Next** 直到完成（所有选项保持默认）
4. 验证安装：按 **Win + R**，输入 `cmd`，回车，输入：

```
node -v
```

如果显示类似 `v20.x.x` 的版本号，说明装好了。

---

## 二、注册 Cloudflare 账号

1. 打开 https://dash.cloudflare.com/sign-up
2. 用邮箱注册（可以用 Gmail）
3. 注册后登录，进入 Dashboard

---

## 三、创建 D1 数据库

1. 在 Cloudflare Dashboard 左侧菜单，点击 **Workers 和 Pages**
2. 点击顶部 **D1** 标签页
3. 点击 **创建数据库** 按钮
4. 数据库名称填：`stock-push-db`
5. 点击 **创建**
6. 创建完成后，页面会显示 **database_id**（一串类似 `abcd1234-xxxx-xxxx-xxxx-xxxxxxxxxxxx` 的值），**复制下来备用**

---

## 四、获取 DeepSeek API Key

1. 打开 https://platform.deepseek.com
2. 注册/登录
3. 进入个人中心 → **API Keys**
4. 点击 **创建 API Key**，随便起个名，复制保存
5. 充值 10 块钱就够用很久（分析一次约 0.001 元，一天几十条）

---

## 五、获取 WxPusher 推送配置

1. 打开 https://wxpusher.zjiecode.com
2. 扫码登录（用你的微信扫）
3. 进入 **应用管理** → **新建应用**，随便起名
4. 创建后复制 **AppToken**（以 AT_ 开头）
5. 点击 **关注应用**，扫码关注（这样系统才能给你发消息）
6. 回到 **用户管理**，复制你的 **UID**（以 UID_ 开头）

---

## 六、修改配置文件

用记事本打开项目中 `wrangler.toml` 文件，修改：

```toml
# 把这行
database_id = "YOUR_D1_DATABASE_ID"
# 改成你在第三步复制的 database_id，类似：
database_id = "abcd1234-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
```

---

## 七、安装依赖 & 本地测试

在项目目录（`C:\Users\Admin\Desktop\stock-push`）打开命令行：

1. 按 **Win + R**，输入 `cmd`，回车
2. 输入以下命令（一行一行执行）：

```
cd C:\Users\Admin\Desktop\stock-push
npm install
```

等待安装完成（约 1-2 分钟），然后创建本地数据库并初始化：

```
npx wrangler d1 execute stock-push-db --file=schema.sql --local
```

然后启动本地服务器测试：

```
npx wrangler dev
```

启动后会显示 `http://localhost:8787`，在浏览器打开这个地址就能看到你的网页了。

> 按 **Ctrl + C** 可以停止本地服务器。

---

## 八、部署到 Cloudflare

1. 在命令行执行登录（只需一次）：

```
npx wrangler login
```

浏览器会弹出 Cloudflare 授权页面，点 **Allow** 即可。

2. 创建远程数据库（执行一次）：

```
npx wrangler d1 create stock-push-db
```

把输出的 `database_id` 填到 `wrangler.toml` 里（覆盖掉之前的占位值）。

3. 初始化远程数据库：

```
npx wrangler d1 execute stock-push-db --file=schema.sql
```

4. 设置环境变量（把尖括号里的内容替换成你自己的）：

```
npx wrangler secret put WXPUSHER_APPTOKEN
# 输入你的 WxPusher AppToken，回车
npx wrangler secret put DEEPSEEK_API_KEY
# 输入你的 DeepSeek API Key，回车
npx wrangler secret put TAVILY_API_KEY
# 输入: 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
```

5. 部署：

```
npx wrangler deploy
```

部署成功后会显示一个 `.workers.dev` 结尾的网址，这就是你的网站，手机浏览器打开就能用。

---

## 九、初始化数据

部署成功后，打开你的网站 → 点底部「设置」→ 点「同步股票数据库」按钮，等几分钟同步完成。

然后把你在设置页面填好 WxPusher 和 DeepSeek 的配置，保存。

---

## 十、使用流程

1. **同步股票库**：设置 → 同步股票数据库（完成后就能搜到所有 A 股）
2. **搜索关注**：搜索页 → 输入代码或名称 → 点「+ 关注」
3. **查看资讯**：关注页 → 点击股票 → 查看资讯列表 → 点击资讯看详情
4. **接收推送**：系统每 10 分钟自动抓取新资讯，AI 分析后推送到微信

---

## 遇到问题？

把报错信息完整截图发给我即可，我帮你解决。
