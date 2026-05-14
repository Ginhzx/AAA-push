// ==================== App State ====================
const state = {
  currentPage: 'watchlist',
  previousPage: null,
  watchlist: [],
  searchResults: [],
  currentStock: null,
  currentNews: null,
  watchedCodes: new Set(),
  loading: false,
};

// ==================== DOM Refs ====================
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

const header = $('#header');
const headerTitle = $('#header-title');
const btnBack = $('#btn-back');
const btnRefresh = $('#btn-refresh');
const mainContent = $('#main-content');
const bottomNav = $('#bottom-nav');

// ==================== API ====================
const API = {
  async get(url) {
    const resp = await fetch(url);
    return resp.json();
  },
  async post(url, body) {
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return resp.json();
  },
  async del(url) {
    const resp = await fetch(url, { method: 'DELETE' });
    return resp.json();
  },
};

// ==================== Toast ====================
let toastTimer;
function toast(msg) {
  const el = $('#toast');
  if (!el) {
    const t = document.createElement('div');
    t.id = 'toast';
    t.textContent = msg;
    t.classList.add('show');
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 2000);
    return;
  }
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2000);
}

// ==================== Confirm Dialog ====================
function confirmDialog(msg) {
  return new Promise((resolve) => {
    let overlay = $('#confirm-overlay');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'confirm-overlay';
      overlay.innerHTML = `
        <div id="confirm-dialog">
          <p id="confirm-msg"></p>
          <div class="btn-row">
            <button class="btn-cancel" id="confirm-no">取消</button>
            <button class="btn-danger" id="confirm-yes">删除</button>
          </div>
        </div>`;
      document.body.appendChild(overlay);
    }

    $('#confirm-msg').textContent = msg;
    overlay.classList.add('show');

    const cleanup = (result) => {
      overlay.classList.remove('show');
      overlay.removeEventListener('click', onBg);
      $('#confirm-yes').removeEventListener('click', onYes);
      $('#confirm-no').removeEventListener('click', onNo);
      resolve(result);
    };

    const onYes = () => cleanup(true);
    const onNo = () => cleanup(false);
    const onBg = (e) => { if (e.target === overlay) cleanup(false); };

    $('#confirm-yes').addEventListener('click', onYes);
    $('#confirm-no').addEventListener('click', onNo);
    overlay.addEventListener('click', onBg);
  });
}

// ==================== Navigation ====================
function navigate(page, params = {}) {
  // If navigating to news-list or news-detail, don't change bottom nav
  if (page === 'news-list' || page === 'news-detail') {
    state.previousPage = state.currentPage;
  }

  state.currentPage = page;

  // Update header
  const titles = {
    watchlist: '我的关注',
    search: '搜索股票',
    settings: '设置',
    'news-list': (state.currentStock && state.currentStock.name) || '资讯列表',
    'news-detail': '资讯详情',
  };

  headerTitle.textContent = titles[page] || '';
  btnBack.classList.toggle('hidden', page === 'watchlist' || page === 'search' || page === 'settings');

  // Update bottom nav
  $$('.nav-btn').forEach(b => {
    b.classList.toggle('active', ['watchlist', 'search', 'settings'].includes(page) && b.dataset.page === page);
  });

  // Render page
  mainContent.innerHTML = '';
  switch (page) {
    case 'watchlist': renderWatchlist(); break;
    case 'search': renderSearch(); break;
    case 'settings': renderSettings(); break;
    case 'news-list': renderNewsList(params.stock); break;
    case 'news-detail': renderNewsDetail(); break;
  }
}

// ==================== Relative Time ====================
function relativeTime(dateStr) {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  const now = new Date();
  const diff = Math.floor((now - d) / 1000);

  if (diff < 60) return '刚刚';
  if (diff < 3600) return Math.floor(diff / 60) + '分钟前';
  if (diff < 86400) return Math.floor(diff / 3600) + '小时前';
  if (diff < 604800) return Math.floor(diff / 86400) + '天前';
  return d.toLocaleDateString('zh-CN');
}

function formatTime(dateStr) {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  return d.toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
}

// ==================== Watchlist ====================
async function renderWatchlist() {
  mainContent.innerHTML = '<div class="loading"><span class="spinner"></span>加载中</div>';

  try {
    const data = await API.get('/api/watchlist');
    state.watchlist = Array.isArray(data) ? data : [];
    state.watchedCodes = new Set(state.watchlist.map(s => s.code));
  } catch (e) {
    state.watchlist = [];
    toast('加载失败，请下拉刷新');
  }

  if (state.watchlist.length === 0) {
    mainContent.innerHTML = `<div class="page active" id="page-watchlist">
      <div class="empty-state">
        <div class="empty-icon">&#128200;</div>
        <p>还没有关注股票<br>去「搜索」页面添加吧</p>
      </div>
      <p class="delete-hint">长按股票可删除</p>
    </div>`;
    return;
  }

  let html = '<div class="page active" id="page-watchlist">';

  state.watchlist.forEach(stock => {
    const codeDisp = stock.code;
    const statusClass = stock.status === 'ST' ? 'status-st' : stock.status === '*ST' ? 'status-xst' : stock.status === '退市' ? 'status-delisted' : '';

    html += `
    <div class="card stock-card" data-code="${stock.code}" data-name="${stock.name}">
      <div class="stock-info">
        <div class="stock-name">${escHtml(stock.name)}
          ${stock.status !== '正常' ? `<span class="stock-status-badge ${statusClass}">${escHtml(stock.status)}</span>` : ''}
        </div>
        <div class="stock-meta">
          <span class="stock-code">${codeDisp}</span>
          <span>${stock.market_label || ''}</span>
          ${stock.news_count > 0 ? `<span class="news-count">${stock.news_count}条资讯</span>` : ''}
        </div>
      </div>
      <span class="stock-arrow">&rsaquo;</span>
    </div>`;
  });

  html += '<p class="delete-hint">长按股票可删除</p></div>';
  mainContent.innerHTML = html;

  // Click → news list
  $$('.stock-card').forEach(card => {
    card.addEventListener('click', () => {
      const code = card.dataset.code;
      const name = card.dataset.name;
      state.currentStock = { code, name };
      navigate('news-list', { stock: { code, name } });
    });

    // Long press → delete
    let pressTimer;
    card.addEventListener('touchstart', (e) => {
      pressTimer = setTimeout(async () => {
        pressTimer = null;
        const code = card.dataset.code;
        const name = card.dataset.name;
        const ok = await confirmDialog(`确定要删除「${name}」吗？`);
        if (ok) {
          await API.del(`/api/watchlist/${code}`);
          toast(`已删除 ${name}`);
          renderWatchlist();
        }
      }, 600);
    });
    card.addEventListener('touchend', () => { if (pressTimer) clearTimeout(pressTimer); });
    card.addEventListener('touchmove', () => { if (pressTimer) clearTimeout(pressTimer); });

    // Mouse fallback
    card.addEventListener('mousedown', (e) => {
      pressTimer = setTimeout(async () => {
        pressTimer = null;
        const code = card.dataset.code;
        const name = card.dataset.name;
        const ok = await confirmDialog(`确定要删除「${name}」吗？`);
        if (ok) {
          await API.del(`/api/watchlist/${code}`);
          toast(`已删除 ${name}`);
          renderWatchlist();
        }
      }, 800);
    });
    card.addEventListener('mouseup', () => { if (pressTimer) clearTimeout(pressTimer); });
    card.addEventListener('mouseleave', () => { if (pressTimer) clearTimeout(pressTimer); });
  });
}

// ==================== Search ====================
function renderSearch() {
  mainContent.innerHTML = `
    <div class="page active" id="page-search">
      <div class="search-wrap">
        <input type="text" class="search-input" id="search-input" placeholder="输入股票代码或名称搜索" autocomplete="off">
      </div>
      <div id="search-results"></div>
      <div id="search-empty" class="empty-state" style="display:none">
        <div class="empty-icon">&#128269;</div>
        <p>输入关键词开始搜索</p>
      </div>
    </div>`;

  const input = $('#search-input');
  const results = $('#search-results');
  const empty = $('#search-empty');

  // Sync watched set
  $$('.nav-btn').forEach(b => {
    if (b.dataset.page === 'watchlist') {
      API.get('/api/watchlist').then(data => {
        state.watchedCodes = new Set((Array.isArray(data) ? data : []).map(s => s.code));
      });
    }
  });

  let searchTimer;
  input.addEventListener('input', () => {
    clearTimeout(searchTimer);
    const q = input.value.trim();

    if (!q) {
      results.innerHTML = '';
      empty.style.display = 'block';
      return;
    }

    searchTimer = setTimeout(async () => {
      try {
        const data = await API.get(`/api/search?q=${encodeURIComponent(q)}`);
        state.searchResults = Array.isArray(data) ? data : [];
        renderSearchResults(results, empty);
      } catch {
        results.innerHTML = '<p style="text-align:center;color:#999;padding:16px">搜索失败</p>';
      }
    }, 300);
  });

  // Focus input
  setTimeout(() => input.focus(), 100);
}

function renderSearchResults(container, empty) {
  if (state.searchResults.length === 0) {
    container.innerHTML = '<p style="text-align:center;color:#999;padding:16px">无匹配结果</p>';
    empty.style.display = 'none';
    return;
  }

  empty.style.display = 'none';
  let html = '';
  state.searchResults.forEach(stock => {
    const isWatched = state.watchedCodes.has(stock.code);
    html += `
    <div class="search-result-item">
      <div class="search-result-info">
        <div class="stock-name">${escHtml(stock.name)}
          ${stock.status !== '正常' ? `<span class="stock-status-badge ${stock.status === 'ST' ? 'status-st' : stock.status === '*ST' ? 'status-xst' : 'status-delisted'}">${escHtml(stock.status)}</span>` : ''}
        </div>
        <div class="stock-meta">
          <span class="stock-code">${stock.code}</span>
          <span>${stock.market}市</span>
        </div>
      </div>
      <button class="add-btn ${isWatched ? 'added' : ''}" data-code="${stock.code}" ${isWatched ? 'disabled' : ''}>
        ${isWatched ? '已关注' : '+ 关注'}
      </button>
    </div>`;
  });
  container.innerHTML = html;

  // Add buttons
  container.querySelectorAll('.add-btn:not(.added)').forEach(btn => {
    btn.addEventListener('click', async () => {
      const code = btn.dataset.code;
      btn.disabled = true;
      btn.textContent = '...';

      try {
        const result = await API.post('/api/watchlist', { code });
        if (result.success) {
          btn.textContent = '已关注';
          btn.classList.add('added');
          state.watchedCodes.add(code);
          toast(`已关注 ${result.stock.name}`);
        } else {
          btn.disabled = false;
          btn.textContent = '+ 关注';
          toast(result.error || '添加失败');
        }
      } catch {
        btn.disabled = false;
        btn.textContent = '+ 关注';
        toast('网络错误');
      }
    });
  });
}

// ==================== News List ====================
async function renderNewsList(stock) {
  if (stock) state.currentStock = stock;
  const { code, name } = state.currentStock;

  headerTitle.textContent = name || '资讯列表';
  mainContent.innerHTML = '<div class="loading"><span class="spinner"></span>加载中</div>';

  try {
    const data = await API.get(`/api/news?code=${code}`);
    const news = data.list || [];

    if (news.length === 0) {
      mainContent.innerHTML = `<div class="page active">
        <div class="empty-state">
          <div class="empty-icon">&#128240;</div>
          <p>暂无 ${name || code} 的资讯<br>系统每10分钟自动抓取一次</p>
        </div>
      </div>`;
      return;
    }

    let html = '<div class="page active">';
    news.forEach(n => {
      html += `
      <div class="news-item" data-id="${n.id}">
        <span class="sentiment-badge sentiment-${n.sentiment || '中性'}">${n.sentiment || '中性'}</span>
        <div class="news-body">
          <div class="news-title">${escHtml(n.title)}</div>
          <div class="news-meta">
            <span>${escHtml(n.source)}</span>
            <span>${relativeTime(n.published_at)}</span>
          </div>
        </div>
      </div>`;
    });
    html += '</div>';
    mainContent.innerHTML = html;

    // Click → detail
    $$('.news-item').forEach(item => {
      item.addEventListener('click', () => {
        const id = item.dataset.id;
        state.currentNews = { id };
        navigate('news-detail');
      });
    });
  } catch {
    mainContent.innerHTML = '<div class="empty-state"><p>加载失败</p></div>';
  }
}

// ==================== News Detail ====================
async function renderNewsDetail() {
  mainContent.innerHTML = '<div class="loading"><span class="spinner"></span>加载中</div>';

  try {
    const news = await API.get(`/api/news/${state.currentNews.id}`);

    mainContent.innerHTML = `
    <div class="page active" style="background:#fff;border-radius:var(--radius);padding:16px">
      <h2 class="detail-title">${escHtml(news.title)}</h2>
      <div class="detail-meta">
        <span class="sentiment-badge sentiment-${news.sentiment || '中性'}">${news.sentiment || '中性'}</span>
        <span>${escHtml(news.source)}</span>
        <span>${formatTime(news.published_at)}</span>
      </div>
      <div class="detail-content">${escHtml(news.content || news.summary || '暂无详细内容')}</div>
      ${news.url ? `<a href="${escHtml(news.url)}" target="_blank" class="detail-link">查看原文 &rarr;</a>` : ''}
      <div style="margin-top:20px;text-align:center">
        <span style="color:#999;font-size:12px">AI分析结果仅供参考，不构成投资建议</span>
      </div>
    </div>`;
  } catch {
    mainContent.innerHTML = '<div class="empty-state"><p>加载失败</p></div>';
  }
}

// ==================== Settings ====================
async function renderSettings() {
  let settings = {};
  try {
    settings = await API.get('/api/settings');
  } catch {}

  mainContent.innerHTML = `<div class="page active" id="page-settings">
    <div class="settings-section">
      <h3>微信推送配置</h3>
      <p style="font-size:12px;color:#999;margin-bottom:12px">
        使用 WxPusher 免费推送服务。前往 <a href="https://wxpusher.zjiecode.com" target="_blank">wxpusher.zjiecode.com</a> 注册获取 AppToken 和 UID。
      </p>
      <div class="form-group">
        <label>WxPusher AppToken</label>
        <input class="form-input" id="set-wxpusher-token" value="${escHtml(settings.wxpusher_apptoken || '')}" placeholder="AT_xxxxx">
      </div>
      <div class="form-group">
        <label>WxPusher UID</label>
        <input class="form-input" id="set-wxpusher-uid" value="${escHtml(settings.wxpusher_uid || '')}" placeholder="UID_xxxxx">
      </div>
      <button class="btn-primary" id="btn-save-push">保存推送配置</button>
    </div>

    <div class="settings-section">
      <h3>AI 分析配置</h3>
      <div class="form-group">
        <label>DeepSeek API Key</label>
        <input class="form-input" id="set-deepseek-key" value="${escHtml(settings.deepseek_api_key || '')}" placeholder="sk-xxxxx">
      </div>
      <button class="btn-primary" id="btn-save-ai">保存 AI 配置</button>
    </div>

    <div class="settings-section">
      <h3>数据管理</h3>
      <button class="btn-secondary" id="btn-sync">同步股票数据库</button>
      <button class="btn-secondary" id="btn-fetch">手动抓取最新资讯</button>
    </div>

    <p class="status-msg" id="status-msg"></p>
  </div>`;

  // Save push config
  $('#btn-save-push').addEventListener('click', async () => {
    const token = $('#set-wxpusher-token').value.trim();
    const uid = $('#set-wxpusher-uid').value.trim();

    try {
      await API.post('/api/settings', { key: 'wxpusher_apptoken', value: token });
      await API.post('/api/settings', { key: 'wxpusher_uid', value: uid });
      showStatus('推送配置已保存');
    } catch { showStatus('保存失败'); }
  });

  // Save AI config
  $('#btn-save-ai').addEventListener('click', async () => {
    const key = $('#set-deepseek-key').value.trim();
    try {
      await API.post('/api/settings', { key: 'deepseek_api_key', value: key });
      showStatus('AI 配置已保存');
    } catch { showStatus('保存失败'); }
  });

  // Sync stock DB
  $('#btn-sync').addEventListener('click', async () => {
    const btn = $('#btn-sync');
    btn.disabled = true;
    btn.textContent = '同步中...';
    try {
      const r = await API.post('/api/sync');
      showStatus(r.message || '同步已启动');
    } catch { showStatus('同步失败'); }
    btn.disabled = false;
    btn.textContent = '同步股票数据库';
  });

  // Manual fetch
  $('#btn-fetch').addEventListener('click', async () => {
    const btn = $('#btn-fetch');
    btn.disabled = true;
    btn.textContent = '抓取中...';
    try {
      const r = await API.post('/api/fetch');
      showStatus(r.message || '抓取已启动');
    } catch { showStatus('抓取失败'); }
    btn.disabled = false;
    btn.textContent = '手动抓取最新资讯';
  });

  function showStatus(msg) {
    const el = $('#status-msg');
    if (el) {
      el.textContent = msg;
      setTimeout(() => { if (el) el.textContent = ''; }, 3000);
    }
  }
}

// ==================== Utils ====================
function escHtml(str) {
  if (!str) return '';
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// ==================== Event Binding ====================
btnBack.addEventListener('click', () => {
  if (state.currentPage === 'news-list' || state.currentPage === 'news-detail') {
    if (state.currentPage === 'news-detail' && state.currentStock) {
      navigate('news-list', { stock: state.currentStock });
    } else {
      navigate(state.previousPage || 'watchlist');
    }
  }
});

btnRefresh.addEventListener('click', () => {
  if (state.currentPage === 'watchlist') renderWatchlist();
  else if (state.currentPage === 'news-list' && state.currentStock) renderNewsList();
  else if (state.currentPage === 'search') renderSearch();
  else if (state.currentPage === 'settings') renderSettings();
});

$$('.nav-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const page = btn.dataset.page;
    if (page) navigate(page);
  });
});

// ==================== Init ====================
navigate('watchlist');
