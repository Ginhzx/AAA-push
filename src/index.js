import { handleApiRequest } from './api.js';
import { syncAllStocks, fetchNewsForAll, analyzeUnlabeledNews, pushUnpushedNews } from './services.js';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

export default {
  // ==================== HTTP 请求 ====================
  async fetch(request, env, ctx) {
    // 注入ctx到env，供services使用
    env.ctx = ctx;

    const url = new URL(request.url);
    const path = url.pathname;

    // CORS preflight
    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: CORS_HEADERS });
    }

    // API
    if (path.startsWith('/api/')) {
      return handleApiRequest(request, env);
    }

    // 静态文件（通过 Cloudflare Assets 自动提供）
    // 非API路径返回 index.html 作为 SPA fallback
    try {
      // Workers Assets binding
      const assetResp = await env.ASSETS.fetch(request);
      if (assetResp.ok) return assetResp;
    } catch {}

    // Fallback: 返回 index.html
    const htmlResp = await env.ASSETS.fetch(new URL('/index.html', request.url));
    return htmlResp;
  },

  // ==================== 定时任务 ====================
  async scheduled(event, env, ctx) {
    env.ctx = ctx;
    const cron = event.cron;

    console.log(`[Cron] 触发: ${cron}`);

    // 北京时间凌晨3:00 同步股票库 → UTC 19:00
    if (cron === '0 19 * * *') {
      await syncAllStocks(env);
    }

    // 每10分钟：抓取资讯 → AI分析 → 推送
    if (cron === '*/10 * * * *') {
      await fetchNewsForAll(env);
      await analyzeUnlabeledNews(env);
      await pushUnpushedNews(env);
    }
  },
};
