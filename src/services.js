// ==================== 股票库每日同步 ====================
const EASTMONEY_MARKETS = [
  { fs: 'm:0+t:6,m:0+t:80', market: 'sz' },    // 深市主板 + 创业板
  { fs: 'm:1+t:2,m:1+t:23', market: 'sh' },     // 沪市主板 + 科创板
  { fs: 'm:0+t:81', market: 'bj' },             // 北交所
];

export async function syncAllStocks(env) {
  console.log('[Sync] 开始同步A股股票库...');
  let total = 0;

  for (const { fs, market } of EASTMONEY_MARKETS) {
    let page = 1;
    let hasMore = true;

    while (hasMore) {
      const url = `http://push2.eastmoney.com/api/qt/clist/get?pn=${page}&pz=${500}&po=1&np=1&fltt=2&invt=2&fid=f12&fs=${encodeURIComponent(fs)}&fields=f12,f14`;

      try {
        const resp = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
        const data = await resp.json();

        if (!data.data || !data.data.diff || data.data.diff.length === 0) {
          hasMore = false;
          break;
        }

        const stmts = [];
        for (const item of data.data.diff) {
          const code = item.f12;
          const name = item.f14;
          if (!code || !name) continue;
          const status = detectStatus(name);
          stmts.push(env.DB.prepare(
            'INSERT OR REPLACE INTO stocks (code, name, market, status, updated_at) VALUES (?, ?, ?, ?, ?)'
          ).bind(code, name, market, status, new Date().toISOString()));
        }

        // 批量执行
        await env.DB.batch(stmts);
        const count = stmts.length;
        total += count;
        console.log(`[Sync] ${market} 第${page}页 写入${count}条`);

        page++;
        if (page * 500 >= (data.data.total || 0)) hasMore = false;
      } catch (e) {
        console.error(`[Sync] 失败 ${market} p${page}:`, e.message);
        hasMore = false;
      }
    }
  }

  console.log(`[Sync] 完成，共写入 ${total} 条股票`);
}

function detectStatus(name) {
  if (name.startsWith('*ST')) return '*ST';
  if (name.includes('ST')) return 'ST';
  if (name.includes('退')) return '退市';
  return '正常';
}

// ==================== 资讯抓取 ====================
const TRUSTED_DOMAINS = [
  'cninfo.com.cn', 'eastmoney.com', '10jqka.com.cn',
  'cs.com.cn', 'cnstock.com', 'stcn.com',
  'sse.com.cn', 'szse.cn', 'cls.cn',
  'yicai.com', '21jingji.com', 'nbd.com.cn',
];

async function fetchFromTavily(apiKey, stockName, existingUrls) {
  const domainFilter = TRUSTED_DOMAINS.map(d => `site:${d}`).join(' OR ');

  try {
    const resp = await fetch('https://api.tavily.com/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        api_key: apiKey,
        query: `${stockName} (公告 OR 重大事项 OR 财报 OR 业绩 OR 分红)`,
        search_depth: 'basic',
        max_results: 10,
        include_domains: TRUSTED_DOMAINS,
        days: 3,
      }),
    });

    if (!resp.ok) {
      console.error(`[Tavily] HTTP ${resp.status}`);
      return [];
    }

    const data = await resp.json();
    return (data.results || [])
      .filter(r => r.url && !existingUrls.has(r.url))
      .map(r => ({
        title: cleanTitle(r.title || ''),
        content: r.content || '',
        url: r.url,
        source: extractDomain(r.url),
        published_at: r.published_date || new Date().toISOString(),
      }));
  } catch (e) {
    console.error(`[Tavily] 搜索失败 ${stockName}:`, e.message);
    return [];
  }
}

function cleanTitle(title) {
  return title.replace(/[^一-鿿\w\s，。；：？！""''《》（）\-—+%=&|,.;:?!()\[\]@#$%^&*]/g, '').trim().substring(0, 200);
}

function extractDomain(url) {
  try {
    const host = new URL(url).hostname.replace(/^(www|m|wap)\./, '');
    const map = {
      'cninfo.com.cn': '巨潮资讯',
      'eastmoney.com': '东方财富',
      '10jqka.com.cn': '同花顺',
      'cs.com.cn': '中国证券报',
      'cnstock.com': '上海证券报',
      'stcn.com': '证券时报',
      'sse.com.cn': '上交所',
      'szse.cn': '深交所',
      'cls.cn': '财联社',
      'yicai.com': '第一财经',
      '21jingji.com': '21世纪经济报道',
      'nbd.com.cn': '每日经济新闻',
    };
    return map[host] || host;
  } catch { return '未知来源'; }
}

export async function fetchNewsForAll(env) {
  // 检查关注列表
  const wl = await env.DB.prepare('SELECT w.code, s.name FROM watchlist w JOIN stocks s ON w.code = s.code').all();
  if (!wl.results || wl.results.length === 0) return;

  const tavilyKey = env.TAVILY_API_KEY;

  for (const stock of wl.results) {
    console.log(`[Fetch] ${stock.name}(${stock.code})...`);

    // 获取已有URL用于去重
    const existing = await env.DB.prepare(
      "SELECT url FROM news WHERE stock_code = ? AND created_at > datetime('now', '-2 days')"
    ).bind(stock.code).all();
    const existingUrls = new Set((existing.results || []).map(r => r.url));

    // Tavily搜索
    const articles = await fetchFromTavily(tavilyKey, stock.name, existingUrls);

    if (articles.length === 0) continue;

    // 批量写入
    const stmts = [];
    for (const a of articles) {
      const id = crypto.randomUUID();
      stmts.push(env.DB.prepare(
        `INSERT OR IGNORE INTO news (id, stock_code, stock_name, title, summary, content, source, url, sentiment, published_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, '中性', ?)`
      ).bind(id, stock.code, stock.name, a.title, a.content.substring(0, 300), a.content, a.source, a.url, a.published_at));
    }
    if (stmts.length > 0) {
      await env.DB.batch(stmts);
      console.log(`[Fetch] ${stock.name} 新增 ${stmts.length} 条`);
    }
  }
}

// ==================== AI 利好利空分析 ====================
export async function analyzeUnlabeledNews(env) {
  const DEEPSEEK_KEY = env.DEEPSEEK_API_KEY;
  if (!DEEPSEEK_KEY) return;

  const unlabeled = await env.DB.prepare(
    "SELECT id, title, content FROM news WHERE sentiment = '中性' AND content != '' LIMIT 20"
  ).all();

  if (!unlabeled.results || unlabeled.results.length === 0) return;

  for (const news of unlabeled.results) {
    try {
      const sentiment = await callDeepSeek(DEEPSEEK_KEY, news.title, news.content);
      await env.DB.prepare('UPDATE news SET sentiment = ? WHERE id = ?').bind(sentiment, news.id).run();
      console.log(`[AI] ${sentiment} | ${news.title.substring(0, 30)}`);
    } catch (e) {
      console.error(`[AI] 失败:`, e.message);
    }
    await sleep(500);
  }
}

async function callDeepSeek(apiKey, title, content) {
  const prompt = `分析以下A股资讯，判断对股价是利好还是利空，只回复一个词（利好、利空、中性）。

标题：${title}
内容：${(content || '').substring(0, 500)}

规则：
- 利好：业绩增长、中标、政策扶持、分红、回购等
- 利空：业绩下滑、处罚、诉讼、减持、ST风险等
- 中性：无关紧要或影响不明`;

  const resp = await fetch('https://api.deepseek.com/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: 'deepseek-chat',
      messages: [{ role: 'user', content: prompt }],
      max_tokens: 10,
      temperature: 0.1,
    }),
  });

  if (!resp.ok) {
    const text = await resp.text();
    throw new Error(`DeepSeek ${resp.status}: ${text}`);
  }

  const data = await resp.json();
  const result = data.choices[0].message.content.trim();
  if (result.includes('利好')) return '利好';
  if (result.includes('利空')) return '利空';
  return '中性';
}

// ==================== 微信推送（WxPusher）====================
export async function pushUnpushedNews(env) {
  const appToken = env.WXPUSHER_APPTOKEN;
  if (!appToken) return;

  const uidRow = await env.DB.prepare("SELECT value FROM settings WHERE key = 'wxpusher_uid'").first();
  if (!uidRow) return;
  const uid = uidRow.value;

  const unpushed = await env.DB.prepare(
    "SELECT id, stock_name, title, sentiment, url FROM news WHERE pushed = 0 ORDER BY published_at DESC LIMIT 10"
  ).all();

  if (!unpushed.results || unpushed.results.length === 0) return;

  for (const news of unpushed.results) {
    try {
      const emoji = news.sentiment === '利好' ? '🔴' : news.sentiment === '利空' ? '🟢' : '⚪';
      const resp = await fetch('https://wxpusher.zjiecode.com/api/send/message', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          appToken,
          content: `${emoji} [${news.sentiment}] <b>${news.stock_name}</b><br>${news.title}<br><a href="${news.url}">查看原文</a>`,
          contentType: 2,
          uids: [uid],
        }),
      });

      const result = await resp.json();
      if (result.code === 1000) {
        await env.DB.prepare('UPDATE news SET pushed = 1 WHERE id = ?').bind(news.id).run();
        console.log(`[Push] 已推: ${news.title.substring(0, 30)}`);
      } else {
        console.error(`[Push] 失败: ${result.msg}`);
      }
    } catch (e) {
      console.error(`[Push] 异常:`, e.message);
    }
    await sleep(1000);
  }
}

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}
