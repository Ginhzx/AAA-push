export async function handleApiRequest(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;

  // ===== 股票搜索 =====
  if (path === '/api/search' && method === 'GET') {
    const q = (url.searchParams.get('q') || '').trim();
    if (!q) return json({ results: [] });

    const like = `%${q}%`;
    const rows = await env.DB.prepare(
      'SELECT code, name, market, status FROM stocks WHERE code LIKE ? OR name LIKE ? ORDER BY CASE WHEN code = ? THEN 0 WHEN code LIKE ? THEN 1 ELSE 2 END LIMIT 30'
    ).bind(like, like, q, `${q}%`).all();

    return json((rows.results || []).map(r => ({
      code: r.code,
      name: r.name,
      market: r.market === 'sh' ? '沪' : r.market === 'sz' ? '深' : '京',
      status: r.status,
    })));
  }

  // ===== 关注列表 =====
  if (path === '/api/watchlist' && method === 'GET') {
    const rows = await env.DB.prepare(`
      SELECT w.code, w.added_at, s.name, s.market, s.status,
        (SELECT COUNT(*) FROM news n WHERE n.stock_code = w.code) AS news_count,
        (SELECT MAX(n.published_at) FROM news n WHERE n.stock_code = w.code) AS latest_time
      FROM watchlist w
      JOIN stocks s ON w.code = s.code
      ORDER BY w.added_at DESC
    `).all();

    const list = rows.results || [];
    // 附上每只股票最新3条资讯
    const enriched = [];
    for (const stock of list) {
      const nr = await env.DB.prepare(
        'SELECT id, title, source, sentiment, published_at FROM news WHERE stock_code = ? ORDER BY published_at DESC LIMIT 3'
      ).bind(stock.code).all();
      enriched.push({
        ...stock,
        market_label: stock.market === 'sh' ? '沪' : stock.market === 'sz' ? '深' : '京',
        latest_news: nr.results || [],
      });
    }

    return json(enriched);
  }

  // 添加关注
  if (path === '/api/watchlist' && method === 'POST') {
    let body;
    try { body = await request.json(); } catch { return json({ error: '请求格式错误' }, 400); }

    const code = (body.code || '').trim();
    if (!code) return json({ error: '请提供股票代码' }, 400);
    if (!/^\d{6}$/.test(code)) return json({ error: '股票代码格式错误，应为6位数字' }, 400);

    const stock = await env.DB.prepare('SELECT code, name FROM stocks WHERE code = ?').bind(code).first();
    if (!stock) return json({ error: '未找到该股票，请先同步股票库' }, 404);

    const cnt = await env.DB.prepare('SELECT COUNT(*) AS c FROM watchlist').first();
    if (cnt.c >= 50) return json({ error: '最多关注 50 只股票' }, 400);

    try {
      await env.DB.prepare('INSERT INTO watchlist (code) VALUES (?)').bind(code).run();
    } catch { /* 已存在，忽略 */ }

    return json({ success: true, stock });
  }

  // 删除关注
  if (path.startsWith('/api/watchlist/') && method === 'DELETE') {
    const code = path.split('/').pop();
    await env.DB.prepare('DELETE FROM watchlist WHERE code = ?').bind(code).run();
    return json({ success: true });
  }

  // ===== 资讯列表 =====
  if (path === '/api/news' && method === 'GET') {
    const code = url.searchParams.get('code') || '';
    const page = Math.max(1, parseInt(url.searchParams.get('page')) || 1);
    if (!code) return json({ error: '缺少股票代码' }, 400);

    const stock = await env.DB.prepare('SELECT name FROM stocks WHERE code = ?').bind(code).first();
    const stockName = stock ? stock.name : '';

    const rows = await env.DB.prepare(
      'SELECT id, stock_code, stock_name, title, summary, source, url, sentiment, published_at FROM news WHERE stock_code = ? ORDER BY published_at DESC LIMIT 30 OFFSET ?'
    ).bind(code, (page - 1) * 30).all();

    return json({ stock_name: stockName, list: rows.results || [] });
  }

  // 资讯详情
  if (path.startsWith('/api/news/') && method === 'GET') {
    const id = path.replace('/api/news/', '').split('?')[0];
    const row = await env.DB.prepare('SELECT * FROM news WHERE id = ?').bind(id).first();
    if (!row) return json({ error: '资讯不存在' }, 404);
    return json(row);
  }

  // ===== 设置 =====
  if (path === '/api/settings' && method === 'GET') {
    const rows = await env.DB.prepare('SELECT key, value FROM settings').all();
    const map = {};
    (rows.results || []).forEach(r => { map[r.key] = r.value; });
    return json(map);
  }

  if (path === '/api/settings' && method === 'POST') {
    let body;
    try { body = await request.json(); } catch { return json({ error: '请求格式错误' }, 400); }

    const { key, value } = body;
    if (!key) return json({ error: '缺少 key' }, 400);

    await env.DB.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').bind(key, String(value)).run();
    return json({ success: true });
  }

  // ===== 手动同步 =====
  if (path === '/api/sync' && method === 'POST') {
    const { syncAllStocks } = await import('./services.js');
    env.ctx.waitUntil(syncAllStocks(env));
    return json({ success: true, message: '股票库同步已在后台启动' });
  }

  // ===== 手动抓取 =====
  if (path === '/api/fetch' && method === 'POST') {
    const { fetchNewsForAll, analyzeUnlabeledNews, pushUnpushedNews } = await import('./services.js');
    env.ctx.waitUntil(
      fetchNewsForAll(env).then(() => analyzeUnlabeledNews(env)).then(() => pushUnpushedNews(env))
    );
    return json({ success: true, message: '资讯抓取已启动' });
  }

  return json({ error: 'Not Found' }, 404);
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json;charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    },
  });
}
