-- 股票总库（每日更新）
CREATE TABLE IF NOT EXISTS stocks (
  code TEXT PRIMARY KEY,        -- 股票代码，如 "000001"
  name TEXT NOT NULL,            -- 股票名称，如 "平安银行"
  market TEXT NOT NULL,          -- 市场: sh / sz / bj
  status TEXT DEFAULT '正常',    -- 状态: 正常 / ST / *ST / 退市 / 停牌
  updated_at TEXT NOT NULL
);

-- 用户关注列表
CREATE TABLE IF NOT EXISTS watchlist (
  code TEXT PRIMARY KEY,
  added_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (code) REFERENCES stocks(code)
);

-- 资讯文章
CREATE TABLE IF NOT EXISTS news (
  id TEXT PRIMARY KEY,           -- UUID
  stock_code TEXT NOT NULL,
  stock_name TEXT NOT NULL,
  title TEXT NOT NULL,
  summary TEXT DEFAULT '',
  content TEXT DEFAULT '',
  source TEXT NOT NULL,          -- 来源
  url TEXT DEFAULT '',
  sentiment TEXT DEFAULT '中性', -- 利好 / 利空 / 中性
  published_at TEXT NOT NULL,    -- 文章发布时间
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  pushed INTEGER DEFAULT 0,      -- 是否已微信推送
  FOREIGN KEY (stock_code) REFERENCES stocks(code)
);

-- 用户设置（键值对）
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- 索引
CREATE INDEX IF NOT EXISTS idx_news_stock ON news(stock_code);
CREATE INDEX IF NOT EXISTS idx_news_published ON news(published_at DESC);
CREATE INDEX IF NOT EXISTS idx_news_sentiment ON news(sentiment);
CREATE INDEX IF NOT EXISTS idx_stocks_name ON stocks(name);
