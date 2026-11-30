// ── 基础信息 ─────────────────────────────────────────────
async function loadBondInfo(bondCode) {
  if (!bondCode) return;
  // 先记录目标代码用于丢弃乱序响应；只有成功后才更新已加载代码，
  // 这样同一只债请求失败后仍可重试。
  pendingBondInfoCode = bondCode;
  document.getElementById("infoContent").innerHTML = '<div class="info-loading">正在加载基础信息...</div>';
  document.getElementById("infoUpdateTime").textContent = "";
  try {
    const res = await fetch(`/api/bond_info?bond_code=${encodeURIComponent(bondCode)}`);
    const json = await res.json();
    // 连续切换债券时响应可能乱序返回，晚到的旧响应不能覆盖当前这只债
    if (pendingBondInfoCode !== bondCode) return;
    if (!json.success) {
      document.getElementById("infoContent").innerHTML = `<div class="info-error">⚠ ${json.message}</div>`;
      if (pendingBondInfoCode === bondCode) {
        pendingBondInfoCode = '';
        lastLoadedBondCode = '';
      }
      return;
    }
    lastLoadedBondCode = bondCode;
    renderBondInfo(json.data);
    loadBottomAnalysis(bondCode);
    // 显示 Tab 区，重置加载状态
    document.getElementById('detailTabsSection').style.display = '';
    // 保存正股代码到 data attribute 供 Tab 切换时使用
    document.getElementById('detailTabsSection').dataset.stockCode = json.data["正股代码"] || "";
    document.getElementById('detailTabsSection').dataset.stockPrice = json.data["正股价"] || "";
    _couponLoaded = false;
    _adjLoaded = false;
    _stockLoaded = false;
    _newsLoaded = false;
    _noteLoaded = false;
    _xiaokashuLoaded = false;
    _bottomAnalysisLoaded = false;
    // 若当前有激活的 tab，重新加载对应数据
    if (_activeTab === 'coupon') loadCouponInfo(bondCode);
    else if (_activeTab === 'adj') loadAdjLogs(bondCode);
    else if (_activeTab === 'stock') {
      const sc = json.data["正股代码"] || "";
      if (sc) loadStockFinancials(sc);
    }
    else if (_activeTab === 'news') {
      const sc = json.data["正股代码"] || "";
      if (sc) loadStockNews(sc);
    }
    else if (_activeTab === 'xiaokashu') loadXiaokashuReview(bondCode);
    else if (_activeTab === 'note') loadNote(bondCode);
    const now = new Date();
    document.getElementById("infoUpdateTime").textContent =
      `更新于 ${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;
    // 用上市/退市日期自动填充日期框
    const listingDate = json.data["上市日期"] || "";
    const delistDate = json.data["退市日期"] || "";
    if (listingDate) {
      document.getElementById("start_date").value = listingDate.replace(/(\d{4})(\d{2})(\d{2})/, "$1-$2-$3");
    }
    document.getElementById("end_date").value = delistDate
      ? delistDate.replace(/(\d{4})(\d{2})(\d{2})/, "$1-$2-$3")
      : fmtDate(new Date());
  } catch (e) {
    if (pendingBondInfoCode === bondCode) {
      pendingBondInfoCode = '';
      lastLoadedBondCode = '';
    }
    document.getElementById("infoContent").innerHTML = `<div class="info-error">⚠ 加载失败：${e.message}</div>`;
  }
}

function renderBondInfo(d) {
  const premium = parseFloat(d["转股溢价率"] || 0);
  const premiumClass = premium >= 0 ? "premium-pos" : "premium-neg";
  const premiumText = (premium >= 0 ? "+" : "") + premium.toFixed(2) + "%";
  const fmtDate8 = s => s ? s.replace(/(\d{4})(\d{2})(\d{2})/, "$1-$2-$3") : "-";
  const expireDate = (d["付息信息"] || {})["到期日"] || "";
  const rating = d["信用评级"] || "";

  // ① Header：名称 + 代码 + 评级 badge
  const headerHtml = `
    <div class="bdi-header">
      <span class="bdi-name">${d["债券简称"] || "-"}</span>
      <span class="bdi-code">${d["债券代码"] || ""}</span>
      ${rating ? `<span class="bdi-rating">${rating}</span>` : ""}
    </div>`;

  // ② KPI 横排：4 个核心指标大字号显示
  const kpis = [
    { label: "债券现价", val: parseFloat(d["债现价"] || 0).toFixed(3), unit: "元", cls: "price" },
    { label: "转股溢价率", val: premiumText, unit: "", cls: premiumClass },
    { label: "转股价值", val: parseFloat(d["转股价值"] || 0).toFixed(3), unit: "元", cls: "" },
    { label: "剩余规模", val: d["剩余规模"] != null ? parseFloat(d["剩余规模"]).toFixed(2) : "-", unit: "亿", cls: "" },
  ];
  const kpiHtml = `
    <div class="bdi-kpi-row">
      ${kpis.map(k => `
        <div class="bdi-kpi">
          <div class="bdi-kpi-val ${k.cls}">${k.val}<span class="bdi-kpi-unit">${k.unit}</span></div>
          <div class="bdi-kpi-label">${k.label}</div>
        </div>`).join("")}
    </div>`;

  // ③ 三列详情分组：正股 / 转股 / 时间
  const cols = [
    {
      title: "正股",
      items: [
        ["代码", `${d["正股代码"] || "-"}<span class="bdi-sub">${d["正股简称"] || ""}</span>`],
        ["正股价", `<span style="color:#2e7d32;font-weight:700">${parseFloat(d["正股价"] || 0).toFixed(3)}</span> 元`],
      ],
    },
    {
      title: "转股",
      items: [
        ["转股价", parseFloat(d["转股价"] || 0).toFixed(3) + " 元"],
        ["溢价率", `<span class="${premiumClass}">${premiumText}</span>`],
      ],
    },
    {
      title: "时间",
      items: [
        ["上市", fmtDate8(d["上市日期"])],
        ["到期", fmtDate8(expireDate) + `<span class="bdi-sub"> 剩${d["剩余年限"] != null ? d["剩余年限"] + "年" : "-"}</span>`],
        ["退市", d["退市日期"] ? fmtDate8(d["退市日期"]) : "在市中"],
      ],
    },
  ];
  const detailHtml = `
    <div class="bdi-detail-row">
      ${cols.map(col => `
        <div class="bdi-detail-col">
          <div class="bdi-detail-title">${col.title}</div>
          ${col.items.map(([l, v]) => `
            <div class="bdi-detail-item">
              <span class="bdi-detail-label">${l}</span>
              <span class="bdi-detail-value">${v}</span>
            </div>`).join("")}
        </div>`).join("")}
    </div>`;

  document.getElementById("infoContent").innerHTML =
    headerHtml + kpiHtml + detailHtml + renderTargetPriceCalc(d) + '<div id="bottomAnalysisMount"></div>';
  // 这里只记下基础信息，面板由 loadBottomAnalysis 带着已保存的底部数据渲染一次，
  // 避免先用空数据渲染、再被异步结果覆盖（两次渲染会丢掉中间的用户输入）。
  _bottomBondInfo = d;
}

// ── 详情 Tab 切换 ─────────────────────────────────────────
let _adjLoaded = false;  // 转股价调整记录是否已加载
let _adjBondCode = "";     // 已加载的债券代码
let _couponLoaded = false;  // 付息信息是否已加载
let _couponBondCode = "";   // 已加载付息信息的债券代码
let _stockLoaded = false;  // 正股财务是否已加载
let _stockCode = "";     // 已加载财务的正股代码
let _newsLoaded = false;  // 公告/热点是否已加载
let _newsStockCode = "";    // 已加载新闻的正股代码
let _noteLoaded = false;  // 笔记是否已加载
let _noteBondCode = "";     // 已加载笔记的债券代码
let _xiaokashuLoaded = false;
let _xiaokashuBondCode = "";
let _xiaokashuDefinition = null;
let _xiaokashuItems = {};
let _bottomAnalysisLoaded = false;
let _bottomBondCode = "";
let _bottomBondInfo = null;
let _bottomSavedAnalysis = {};
let _activeTab = "";     // 当前激活的 tab

function switchDetailTab(tab) {
  document.getElementById('tabBtnCoupon').classList.toggle('active', tab === 'coupon');
  document.getElementById('tabBtnAdj').classList.toggle('active', tab === 'adj');
  document.getElementById('tabBtnStock').classList.toggle('active', tab === 'stock');
  document.getElementById('tabBtnNews').classList.toggle('active', tab === 'news');
  document.getElementById('tabBtnXiaokashu').classList.toggle('active', tab === 'xiaokashu');
  document.getElementById('tabBtnNote').classList.toggle('active', tab === 'note');
  document.getElementById('panelCoupon').classList.toggle('active', tab === 'coupon');
  document.getElementById('panelAdj').classList.toggle('active', tab === 'adj');
  document.getElementById('panelStock').classList.toggle('active', tab === 'stock');
  document.getElementById('panelNews').classList.toggle('active', tab === 'news');
  document.getElementById('panelXiaokashu').classList.toggle('active', tab === 'xiaokashu');
  document.getElementById('panelNote').classList.toggle('active', tab === 'note');
  _activeTab = tab;
  const bondCode = document.getElementById('bond_code').value.trim();
  if (tab === 'coupon' && (!_couponLoaded || _couponBondCode !== bondCode)) {
    loadCouponInfo(bondCode);
  }
  if (tab === 'adj' && (!_adjLoaded || _adjBondCode !== bondCode)) {
    loadAdjLogs(bondCode);
  }
  if (tab === 'stock') {
    // 正股代码从 data attribute 中取（由 loadBondInfo 写入）
    const sc = document.getElementById('detailTabsSection').dataset.stockCode || "";
    if (sc && (!_stockLoaded || _stockCode !== sc)) {
      loadStockFinancials(sc);
    }
  }
  if (tab === 'news') {
    const sc = document.getElementById('detailTabsSection').dataset.stockCode || "";
    if (sc && (!_newsLoaded || _newsStockCode !== sc)) {
      loadStockNews(sc);
    }
  }
  if (tab === 'xiaokashu' && (!_xiaokashuLoaded || _xiaokashuBondCode !== bondCode)) {
    loadXiaokashuReview(bondCode);
  }
  if (tab === 'note' && (!_noteLoaded || _noteBondCode !== bondCode)) {
    loadNote(bondCode);
  }
}

// ── 小卡叔核查 SOP ────────────────────────────────────────────────

function _xksEscape(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function _xksSelectOptions(options, selected) {
  return Object.entries(options).map(([value, label]) =>
    `<option value="${_xksEscape(value)}"${value === selected ? ' selected' : ''}>${_xksEscape(label)}</option>`
  ).join('');
}

async function loadXiaokashuReview(bondCode) {
  if (!bondCode) return;
  _xiaokashuBondCode = bondCode;
  _xiaokashuLoaded = false;
  const loading = document.getElementById('xiaokashuLoading');
  const body = document.getElementById('xiaokashuBody');
  loading.style.display = 'block';
  loading.textContent = '正在加载小卡叔核查 SOP...';
  body.innerHTML = '';
  try {
    const res = await fetch(`/api/xiaokashu_review?bond_code=${encodeURIComponent(bondCode)}`);
    const json = await res.json();
    if (_xiaokashuBondCode !== bondCode) return;   // 已经切到别的债，丢弃这次响应
    if (!json.success) {
      loading.textContent = `⚠ ${json.message || '加载失败'}`;
      return;
    }
    _xiaokashuDefinition = json.definition;
    const autoFill = json.auto_fill || {};
    const savedItems = (json.review && json.review.items) || {};
    _xiaokashuItems = { ...autoFill, ...savedItems };
    // 保存时会把所有条目（含仅系统带入的）一起入库，若让旧快照无条件覆盖，
    // 债现价/到期收益率/剩余年限这类实时字段保存一次后就再也不刷新了。
    // 因此凡是保存记录仍标着「自动带入」来源的条目，一律用本次最新带入值，
    // 只保留人工写过的备注和状态理由。
    Object.keys(autoFill).forEach(id => {
      const saved = savedItems[id];
      if (!saved || !String(saved.source || '').includes('自动带入')) return;
      _xiaokashuItems[id] = {
        ...autoFill[id],
        note: saved.note || '',
        reason: saved.reason || '',
      };
    });
    const bottomCalculation = json.bottom_analysis && json.bottom_analysis.calculation;
    const bottomItems = bottomCalculation
      ? (bottomCalculation.rational_bottom_scenarios || []).map(item => {
          const distance = item.pretax_distance != null ? `，距当前价 ${Number(item.pretax_distance).toFixed(2)}` : '';
          return `${item.label} ${Number(item.pretax_rational_bottom_price).toFixed(2)}元${distance}`;
        }).concat([
          bottomCalculation.sentimental && bottomCalculation.sentimental.low != null && bottomCalculation.sentimental.high != null
            ? `感性区间 ${Number(bottomCalculation.sentimental.low).toFixed(2)}—${Number(bottomCalculation.sentimental.high).toFixed(2)}元`
            : '',
          bottomCalculation.market && bottomCalculation.market.low_price != null
            ? `市场最低 ${Number(bottomCalculation.market.low_price).toFixed(2)}元（${bottomCalculation.market.low_date || '-'}）`
            : '',
        ]).filter(Boolean).join('；')
      : '尚未生成三个底部计算结果';
    _xiaokashuItems.bottom_price_reference = {
      value: bottomItems,
      as_of: _bottomToday(),
      source: '三个底部计算面板（系统带入，待核验）',
      status: 'provided',
      assessment: 'unknown',
      note: '',
      reason: '',
    };
    loading.style.display = 'none';
    renderXiaokashuReview(json.review);
    _xiaokashuLoaded = true;
  } catch (e) {
    loading.textContent = `⚠ 加载失败：${e.message}`;
  }
}

function renderXiaokashuReview(review) {
  const def = _xiaokashuDefinition;
  if (!def) return;
  const sectionHtml = def.sections.map((section, sectionIndex) => {
    const items = section.items.map(item => {
      const value = _xiaokashuItems[item.id] || {
        value: '', as_of: '', source: '', status: 'missing', assessment: 'unknown', note: '', reason: ''
      };
      const inputType = item.type === 'date' ? 'date' : (item.type === 'number' ? 'number' : 'text');
      const hardBadge = item.hard_gate ? '<span class="xks-hard-badge">硬伤项</span>' : '';
      const autoOnlyBadge = item.auto_only ? '<span class="xks-auto-badge">系统字段·可手填，不阻塞</span>' : '';
      const autoBadge = value.status === 'provided' && String(value.source || '').includes('自动带入')
        ? '<span class="xks-auto-badge">系统带入·待核验</span>' : '';
      const assessmentControl = item.auto_only ? '' : `<label>风险判断
              <select class="xks-assessment" onchange="onXiaokashuItemChange()">${_xksSelectOptions(def.assessments, value.assessment || 'unknown')}</select>
            </label>`;
      return `
        <div class="xks-item${item.hard_gate ? ' hard-gate' : ''}" data-xks-item="${_xksEscape(item.id)}">
          <div class="xks-item-heading">
            <div><strong>${_xksEscape(item.label)}</strong>${item.required ? '<span class="xks-required">必查</span>' : ''}${hardBadge}${autoOnlyBadge}${autoBadge}</div>
            <span class="xks-item-help">${_xksEscape(item.help || '')}<br><strong>小卡叔要求：</strong>${_xksEscape(item.rule || '按上述证据核查；无固定数值门槛时填写判断依据。')}</span>
          </div>
          <div class="xks-item-grid">
            <label>资料状态
              <select class="xks-status" onchange="onXiaokashuItemChange()">${_xksSelectOptions(def.statuses, value.status || 'missing')}</select>
            </label>
            ${assessmentControl}
            <label class="xks-value-field">核查值
              <input class="xks-value" type="${inputType}" step="any" value="${_xksEscape(value.value)}" placeholder="${item.auto_only ? '系统无数据时可手动填写' : ''}" oninput="onXiaokashuItemChange()" />
            </label>
            <label>数据时间/报告期
              <input class="xks-as-of" type="text" value="${_xksEscape(value.as_of)}" placeholder="日期、精确行情时间或报告期" oninput="onXiaokashuItemChange()" />
            </label>
            <label class="xks-source-field">来源
              <input class="xks-source" type="text" value="${_xksEscape(value.source)}" placeholder="公告、财报、行情或材料位置" oninput="onXiaokashuItemChange()" />
            </label>
            <label class="xks-note-field">备注
              <textarea class="xks-note" rows="2" placeholder="计算口径、证据摘录或待办" oninput="onXiaokashuItemChange()">${_xksEscape(value.note)}</textarea>
            </label>
            <label class="xks-reason-field">状态理由
              <input class="xks-reason" type="text" value="${_xksEscape(value.reason)}" placeholder="尚未公告/不适用时必填" oninput="onXiaokashuItemChange()" />
            </label>
          </div>
        </div>`;
    }).join('');
    return `
      <details class="xks-section" ${sectionIndex < 2 ? 'open' : ''}>
        <summary><span>${_xksEscape(section.title)}</span><span class="xks-section-progress" data-xks-section-progress="${_xksEscape(section.id)}"></span></summary>
        <div class="xks-section-description">${_xksEscape(section.description || '')}</div>
        <div class="xks-section-items">${items}</div>
      </details>`;
  }).join('');

  const updatedAt = review && review.updated_at ? `上次保存：${_xksEscape(review.updated_at)}` : '尚未保存人工核查记录';
  document.getElementById('xiaokashuBody').innerHTML = `
    <div class="xks-sop">
      <div class="xks-summary-card">
        <div>
          <div class="xks-summary-title">小卡叔核查 SOP <span class="xks-version">${_xksEscape(def.version)}</span></div>
          <div class="xks-disclaimer">系统数据只作待核验线索；完成清单不代表可以买入、信用安全或收益有保证。</div>
        </div>
        <div class="xks-summary-side">
          <span id="xksSummaryBadge" class="xks-summary-badge incomplete">未完成</span>
          <span id="xksProgressText"></span>
          <span class="xks-updated-at">${updatedAt}</span>
        </div>
      </div>
      ${sectionHtml}
      <div class="xks-actions">
        <button class="quick-filter-btn reset-btn" onclick="resetXiaokashuReview()">重置核查</button>
        <button class="quick-filter-btn xks-save-btn" onclick="saveXiaokashuReview()">保存核查</button>
      </div>
    </div>`;
  onXiaokashuItemChange();
}

function collectXiaokashuItems() {
  const items = {};
  document.querySelectorAll('[data-xks-item]').forEach(el => {
    const id = el.dataset.xksItem;
    const type = (_xiaokashuDefinition.sections.flatMap(s => s.items).find(i => i.id === id) || {}).type;
    let value = el.querySelector('.xks-value').value;
    if (type === 'number' && value !== '') value = Number(value);
    items[id] = {
      value,
      status: el.querySelector('.xks-status').value,
      assessment: el.querySelector('.xks-assessment')?.value || 'unknown',
      as_of: el.querySelector('.xks-as-of').value,
      source: el.querySelector('.xks-source').value.trim(),
      note: el.querySelector('.xks-note').value.trim(),
      reason: el.querySelector('.xks-reason').value.trim(),
    };
  });
  return items;
}

function calculateXiaokashuSummary(items) {
  const allItems = _xiaokashuDefinition.sections.flatMap(section =>
    section.items.map(item => ({ ...item, sectionId: section.id }))
  );
  const required = allItems.filter(item => item.required);
  const completedStatuses = new Set(['provided', 'verified', 'not_announced', 'not_applicable']);
  const resolvedStatuses = new Set(['verified', 'not_announced', 'not_applicable']);
  const hardRisks = allItems.filter(item => item.hard_gate && items[item.id]?.status === 'verified' && items[item.id]?.assessment === 'hard_risk');
  const incomplete = required.filter(item => !completedStatuses.has(items[item.id]?.status));
  const pending = required.filter(item => items[item.id]?.status === 'provided');
  const warnings = allItems.filter(item => ['soft_risk', 'hard_risk'].includes(items[item.id]?.assessment));
  let status = 'complete';
  let label = '已完成核查';
  if (hardRisks.length) { status = 'hard_risk'; label = '发现硬伤'; }
  else if (incomplete.length) { status = 'incomplete'; label = '未完成'; }
  else if (pending.length || warnings.length) { status = 'manual_review'; label = '待人工判断'; }
  return {
    status, label,
    completed: required.filter(item => completedStatuses.has(items[item.id]?.status)).length,
    verified: required.filter(item => resolvedStatuses.has(items[item.id]?.status)).length,
    total: required.length,
    sections: _xiaokashuDefinition.sections.map(section => {
      const sectionRequired = section.items.filter(item => item.required);
      return {
        id: section.id,
        completed: sectionRequired.filter(item => completedStatuses.has(items[item.id]?.status)).length,
        total: sectionRequired.length,
      };
    }),
  };
}

function onXiaokashuItemChange() {
  if (!_xiaokashuDefinition || !document.getElementById('xksSummaryBadge')) return;
  _xiaokashuItems = collectXiaokashuItems();
  const summary = calculateXiaokashuSummary(_xiaokashuItems);
  const badge = document.getElementById('xksSummaryBadge');
  badge.textContent = summary.label;
  badge.className = `xks-summary-badge ${summary.status}`;
  document.getElementById('xksProgressText').textContent = `必查 ${summary.completed}/${summary.total}，已核验 ${summary.verified}`;
  summary.sections.forEach(section => {
    const el = document.querySelector(`[data-xks-section-progress="${section.id}"]`);
    if (el) el.textContent = `${section.completed}/${section.total}`;
  });
  document.querySelectorAll('[data-xks-item]').forEach(el => {
    const status = el.querySelector('.xks-status').value;
    el.classList.toggle('is-hard-risk', el.querySelector('.xks-assessment')?.value === 'hard_risk');
    el.querySelector('.xks-reason-field').classList.toggle('is-required', ['not_announced', 'not_applicable'].includes(status));
  });
}

async function saveXiaokashuReview() {
  const bondCode = document.getElementById('bond_code').value.trim();
  if (!bondCode || !_xiaokashuDefinition) return;
  const items = collectXiaokashuItems();
  try {
    const res = await fetch('/api/xiaokashu_review', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bond_code: bondCode, version: _xiaokashuDefinition.version, items }),
    });
    const json = await res.json();
    if (!json.success) {
      alert('保存失败：' + (json.message || '数据校验失败'));
      return;
    }
    _xiaokashuItems = json.review.items || {};
    renderXiaokashuReview(json.review);
    alert('小卡叔核查记录已保存');
  } catch (e) {
    alert('保存失败：' + e.message);
  }
}

async function resetXiaokashuReview() {
  const bondCode = document.getElementById('bond_code').value.trim();
  if (!bondCode || !confirm('确定重置这只转债的人工核查记录？系统可用数据会重新作为待核验线索带入。')) return;
  try {
    const res = await fetch(`/api/xiaokashu_review?bond_code=${encodeURIComponent(bondCode)}`, { method: 'DELETE' });
    const json = await res.json();
    if (!json.success) {
      alert('重置失败：' + (json.message || ''));
      return;
    }
    await loadXiaokashuReview(bondCode);
  } catch (e) {
    alert('重置失败：' + e.message);
  }
}

async function loadCouponInfo(bondCode) {
  if (!bondCode) return;
  _couponBondCode = bondCode;
  _couponLoaded = false;
  document.getElementById('couponLoading').style.display = 'block';
  document.getElementById('couponLoading').textContent = '正在加载付息信息...';
  document.getElementById('couponBody').innerHTML = '';
  try {
    const res = await fetch(`/api/bond_info?bond_code=${encodeURIComponent(bondCode)}`);
    const json = await res.json();
    if (!json.success) {
      document.getElementById('couponLoading').textContent = `⚠ ${json.message}`;
      return;
    }
    document.getElementById('couponLoading').style.display = 'none';
    renderCouponInfo(json.data['付息信息'] || {});
    _couponLoaded = true;
  } catch (e) {
    document.getElementById('couponLoading').textContent = `⚠ 加载失败：${e.message}`;
  }
}

async function loadAdjLogs(bondCode) {
  if (!bondCode) return;
  _adjBondCode = bondCode;
  _adjLoaded = false;
  document.getElementById('adjLoading').style.display = 'block';
  document.getElementById('adjLoading').textContent = '正在加载转股价调整记录...';
  document.getElementById('adjBody').innerHTML = '';
  try {
    const res = await fetch(`/api/bond_adj_logs?bond_code=${encodeURIComponent(bondCode)}`);
    const json = await res.json();
    if (!json.success) {
      document.getElementById('adjLoading').textContent = `⚠ ${json.message}`;
      return;
    }
    document.getElementById('adjLoading').style.display = 'none';
    renderAdjLogs(json.data);
    _adjLoaded = true;
  } catch (e) {
    document.getElementById('adjLoading').textContent = `⚠ 加载失败：${e.message}`;
  }
}

function renderAdjLogs(records) {
  const body = document.getElementById('adjBody');
  if (!records || !records.length) {
    body.innerHTML = '<div class="adj-empty">📭 暂无转股价调整记录</div>';
    return;
  }
  const cols = Object.keys(records[0]);
  const thead = `<tr>${cols.map(c => `<th>${c}</th>`).join('')}</tr>`;
  const tbody = records.map(row => {
    const tds = cols.map(c => {
      let v = row[c];
      if (v == null) v = '-';
      return `<td>${v}</td>`;
    }).join('');
    return `<tr>${tds}</tr>`;
  }).join('');
  body.innerHTML = `
    <div class="adj-table-wrap">
      <table class="adj-table">
        <thead>${thead}</thead>
        <tbody>${tbody}</tbody>
      </table>
    </div>`;
}

function renderCouponInfo(ci) {
  if (!ci || !ci['付息日列表'] || !ci['付息日列表'].length) {
    document.getElementById('couponBody').innerHTML = '<div style="color:#aaa;font-size:.83rem;padding:8px 0">暂无付息信息</div>';
    return;
  }

  const fmtD = s => s ? s.replace(/(\d{4})(\d{2})(\d{2})/, '$1-$2-$3') : '-';
  const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');

  const payDates = ci['付息日列表'];
  const rates = ci['票息率列表'] || [];
  const lastIdx = payDates.length - 1;
  const redeemPrice = ci['赎回价'] || '-';

  const rateDesc = ci['利率说明'] || '';
  const metaHtml = `
    <div class="coupon-meta">
      <div class="coupon-meta-item"><span class="coupon-meta-label">起息日</span><span class="coupon-meta-value">${fmtD(ci['起息日'])}</span></div>
      <div class="coupon-meta-item"><span class="coupon-meta-label">到期日</span><span class="coupon-meta-value">${fmtD(ci['到期日'])}</span></div>
      <div class="coupon-meta-item"><span class="coupon-meta-label">到期赎回价</span><span class="coupon-meta-value" style="color:#e53935">${redeemPrice} 元</span></div>
      <div class="coupon-meta-item"><span class="coupon-meta-label">付息期数</span><span class="coupon-meta-value">${payDates.length} 期</span></div>
      ${rateDesc ? `<div class="coupon-meta-item coupon-meta-wide"><span class="coupon-meta-label">利率说明</span><span class="coupon-meta-value coupon-rate-desc">${rateDesc}</span></div>` : ''}
    </div>`;

  let nextFound = false;
  const rows = payDates.map((d, i) => {
    const rate = rates[i] != null ? rates[i].toFixed(2) + '%' : '-';
    const coupon = rates[i] != null ? rates[i].toFixed(2) + ' 元' : '-';
    const isLast = i === lastIdx;
    const isPast = d < today;
    let rowCls = '';
    if (isLast) rowCls = 'last-row';
    else if (isPast) rowCls = 'past-row';
    else if (!nextFound && d !== today) { nextFound = true; rowCls = 'next-row'; }
    const cashflow = isLast
      ? `<span style="color:#e53935;font-weight:600">${redeemPrice} 元（含利息）</span>`
      : coupon;
    const status = isPast ? '已付' : (d === today ? '今日' : '待付');
    const statusStyle = isPast ? 'color:#bbb' : (d === today ? 'color:#2e7d32;font-weight:600' : 'color:#3949ab');
    return `<tr class="${rowCls}">
      <td>${i + 1}</td>
      <td>${fmtD(d)}</td>
      <td>${rate}</td>
      <td>${cashflow}</td>
      <td style="${statusStyle}">${status}</td>
    </tr>`;
  }).join('');

  document.getElementById('couponBody').innerHTML = metaHtml + `
    <div class="coupon-table-wrap">
      <table class="coupon-table">
        <thead><tr><th>期次</th><th>付息日</th><th>票息率</th><th>每百元现金流</th><th>状态</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;
  _couponLoaded = true;
}

// ── 正股财务 ─────────────────────────────────────────────────────

// 年度/季度切换状态（模块级，不与债券绑定）
let _sfMode = 'annual';  // 'annual' | 'quarterly'

async function loadStockFinancials(stockCode) {
  if (!stockCode) return;
  _stockCode = stockCode;
  _stockLoaded = false;
  const loadEl = document.getElementById('sfLoading');
  const bodyEl = document.getElementById('sfBody');
  loadEl.style.display = 'block';
  loadEl.textContent = '正在加载正股财务数据...';
  bodyEl.innerHTML = '';
  try {
    const res = await fetch(`/api/stock_financials?stock_code=${encodeURIComponent(stockCode)}`);
    const json = await res.json();
    if (!json.success) {
      loadEl.textContent = `⚠ ${json.message}`;
      return;
    }
    loadEl.style.display = 'none';
    renderStockFinancials(json.data, stockCode);
    _stockLoaded = true;
  } catch (e) {
    loadEl.textContent = `⚠ 加载失败：${e.message}`;
  }
}

function renderStockFinancials(data, stockCode) {
  const profile = data.profile || {};
  const annual = data.annual || [];
  const quarterly = data.quarterly || [];

  // THS 财务摘要接口无货币资金字段，覆盖率分析不显示
  const coverageHtml = '';

  // ② 公司档案横排
  const soeType = profile.soe_type || '';
  const soeCls = soeType.includes('国') ? 'sf-badge-soe' : (soeType ? 'sf-badge-private' : 'sf-badge-unknown');
  const soeHtml = soeType ? `<span class="sf-badge ${soeCls}">${soeType}</span>` : '';
  // PB = 正股价 ÷ 最新每股净资产
  const stockPrice = parseFloat(document.getElementById('detailTabsSection').dataset.stockPrice || '0');
  const bvps0 = annual.length && annual[0].bvps != null ? annual[0].bvps : null;
  const pb = (stockPrice > 0 && bvps0 != null && bvps0 !== 0) ? stockPrice / bvps0 : null;
  const pbHtml = pb != null ? `<span class="sf-badge sf-badge-pb${pb < 1 ? ' pb-low' : pb >= 3 ? ' pb-high' : ''}">PB ${pb.toFixed(2)}</span>` : '';

  // 缺钱风险评分（基于最新年度数据，综合现金比率 + 经营现金流 + 资产负债率）
  let _stressScore = 0;
  let _stressDetail = [];
  if (annual.length > 0) {
    const latest = annual[0];
    // 现金比率
    if (latest.monetary_funds != null && latest.current_liab != null && latest.current_liab > 0) {
      const cr = latest.monetary_funds / latest.current_liab;
      if (cr < 0.2) { _stressScore += 2; _stressDetail.push('现金比率<0.2'); }
      else if (cr < 0.5) { _stressScore += 1; _stressDetail.push('现金比率<0.5'); }
    }
    // 经营现金流净额
    if (latest.op_cashflow_total != null) {
      if (latest.op_cashflow_total < 0) { _stressScore += 2; _stressDetail.push('经营现金流为负'); }
      else if (latest.op_cashflow_total < 1) { _stressScore += 1; _stressDetail.push('经营现金流偏低'); }
    }
    // 资产负债率
    if (latest.debt_ratio != null) {
      if (latest.debt_ratio >= 85) { _stressScore += 2; _stressDetail.push('负债率≥85%'); }
      else if (latest.debt_ratio >= 70) { _stressScore += 1; _stressDetail.push('负债率≥70%'); }
    }
    // 利息覆盖率（经营利润÷财务费用）—— 利息费用为负时表示支出，取绝对值
    if (latest.gross_profit != null && latest.interest_exp != null && Math.abs(latest.interest_exp) > 0) {
      const icr = latest.gross_profit / Math.abs(latest.interest_exp);
      if (icr < 2) { _stressScore += 2; _stressDetail.push(`利息覆盖率${icr.toFixed(1)}x`); }
      else if (icr < 4) { _stressScore += 1; _stressDetail.push(`利息覆盖率${icr.toFixed(1)}x`); }
    }
  }
  let stressHtml = '';
  if (_stressScore > 0) {
    const stressLevel = _stressScore >= 4 ? 'high' : _stressScore >= 2 ? 'mid' : 'low';
    const stressLabel = _stressScore >= 4 ? '融资压力：高' : _stressScore >= 2 ? '融资压力：中' : '融资压力：低';
    const stressTip = _stressDetail.join('、');
    stressHtml = `<span class="sf-badge sf-badge-stress sf-badge-stress-${stressLevel}" title="${stressTip}">⚠ ${stressLabel}</span>`;
  }

  // PE(TTM) badge
  const pe0 = annual.length && annual[0].pe_ttm != null ? annual[0].pe_ttm : null;
  const peHtml = pe0 != null ? `<span class="sf-badge sf-badge-pe${pe0 < 15 ? ' pe-low' : pe0 >= 40 ? ' pe-high' : ''}">PE(TTM) ${pe0.toFixed(1)}</span>` : '';

  // 每股分红 badge
  const dps0 = annual.length && annual[0].dps != null ? annual[0].dps : null;
  const dpsHtml = dps0 != null && dps0 > 0 ? `<span class="sf-badge sf-badge-dps">分红 ${dps0.toFixed(3)}元/股</span>` : '';
  const profileHtml = `
    <div class="sf-profile">
      ${profile.name ? `<span class="sf-badge sf-badge-name">${profile.name}</span>` : ''}
      ${stockCode ? `<span class="sf-badge sf-badge-code">${stockCode}</span>` : ''}
      ${profile.region ? `<span class="sf-badge sf-badge-region">📍 ${profile.region}</span>` : ''}
      ${profile.industry ? `<span class="sf-badge sf-badge-industry">🏭 ${profile.industry}</span>` : ''}
      ${soeHtml}
      ${profile.list_date ? `<span class="sf-badge sf-badge-date">上市 ${profile.list_date}</span>` : ''}
      ${pbHtml}
      ${peHtml}
      ${dpsHtml}
      ${stressHtml}
    </div>`;

  // ③ 年度/季度切换
  const toggleHtml = `
    <div class="sf-toggle-row">
      <button class="sf-toggle-btn${_sfMode === 'annual' ? ' active' : ''}" onclick="sfSwitchMode('annual')">年度</button>
      <button class="sf-toggle-btn${_sfMode === 'quarterly' ? ' active' : ''}" onclick="sfSwitchMode('quarterly')">单季度</button>
    </div>`;

  // ④ 财务表（渲染后更新）
  document.getElementById('sfBody').innerHTML =
    coverageHtml + profileHtml + toggleHtml +
    `<div id="sfTableWrap">${buildSfTable(_sfMode === 'annual' ? annual : quarterly, _sfMode)}</div>`;
}

function sfSwitchMode(mode) {
  _sfMode = mode;
  document.querySelectorAll('.sf-toggle-btn').forEach(b => {
    b.classList.toggle('active', b.textContent.trim() === (mode === 'annual' ? '年度' : '单季度'));
  });
  // 重新获取已缓存的数据并重渲染表格
  const loadEl = document.getElementById('sfLoading');
  const wrap = document.getElementById('sfTableWrap');
  if (!wrap) return;
  // 触发重新请求（数据已缓存，很快）
  const sc = document.getElementById('detailTabsSection').dataset.stockCode || "";
  if (!sc) return;
  fetch(`/api/stock_financials?stock_code=${encodeURIComponent(sc)}`)
    .then(r => r.json())
    .then(json => {
      if (!json.success) return;
      const rows = mode === 'annual' ? (json.data.annual || []) : (json.data.quarterly || []);
      wrap.innerHTML = buildSfTable(rows, mode);
    })
    .catch(() => { });
}

function fmtBillion(v) {
  if (v == null) return '-';
  // 同花顺财务摘要中数值单位为"万"，需要÷10000转为亿
  // 实际单位根据数据量级判断：若 v > 1e8 则是元，÷1e8；若 v > 1e4 则是万元，÷1e4；否则可能就是亿
  if (Math.abs(v) >= 1e4) return (v / 1e4).toFixed(2);   // 万元→亿
  return v.toFixed(2);  // 已是亿
}

function fmtPct(v) {
  if (v == null) return '-';
  return v.toFixed(2) + '%';
}

function buildSfTable(rows, mode) {
  if (!rows || !rows.length) {
    return '<div class="sf-empty">暂无财务数据</div>';
  }

  // 同比步长：年度对比前1条，季度对比前4条
  const yoyStep = mode === 'annual' ? 1 : 4;

  // 行定义
  const metrics = [
    { key: 'revenue', label: '营业收入', fmt: v => fmtBillion(v) + ' 亿', cls: '' },
    { key: 'net_profit', label: '净利润', fmt: v => fmtBillion(v) + ' 亿', cls: row => row.net_profit != null && row.net_profit < 0 ? 'sf-neg' : 'sf-pos' },
    {
      key: '_margin', label: '净利润率', fmt: (v, row) => {
        if (row.revenue && row.net_profit != null && row.revenue !== 0) {
          const m = (row.net_profit / row.revenue) * 100;
          return `<span class="${m < 0 ? 'sf-neg' : ''}">${m.toFixed(2)}%</span>`;
        }
        return '-';
      }, isHtml: true
    },
    { key: 'roe', label: 'ROE', fmt: v => fmtPct(v), cls: v => v != null && v < 0 ? 'sf-neg' : '' },
    { key: 'debt_ratio', label: '资产负债率', fmt: v => fmtPct(v), cls: v => v != null ? (v >= 85 ? 'sf-danger' : v >= 70 ? 'sf-warn' : '') : '' },
    // THS摘要无现金流总额，显示每股经营现金流（元）
    { key: 'op_cashflow', label: '每股经营现金流', fmt: v => v != null ? (v >= 0 ? '+' : '') + v.toFixed(2) + ' 元' : '-', cls: v => v != null ? (v < 0 ? 'sf-neg' : 'sf-pos') : '' },
    // 以下三行来自新浪资产负债表（单位：亿，已在后端换算）
    { key: 'monetary_funds', label: '货币资金', fmt: v => v != null ? fmtBillion(v) + ' 亿' : '-', cls: '' },
    { key: 'current_liab', label: '流动负债', fmt: v => v != null ? fmtBillion(v) + ' 亿' : '-', cls: 'sf-liab-current' },
    { key: 'noncurrent_liab', label: '非流动负债', fmt: v => v != null ? fmtBillion(v) + ' 亿' : '-', cls: 'sf-liab-noncurrent' },
    // 新增：资产负债表详细字段
    { key: 'accounts_receivable', label: '应收账款', fmt: v => v != null ? fmtBillion(v) + ' 亿' : '-', cls: '' },
    { key: 'other_receivable', label: '其他应收款', fmt: v => v != null ? fmtBillion(v) + ' 亿' : '-', cls: '' },
    { key: 'total_assets', label: '总资产', fmt: v => v != null ? fmtBillion(v) + ' 亿' : '-', cls: '' },
    { key: 'short_term_debt', label: '短期借款', fmt: v => v != null ? fmtBillion(v) + ' 亿' : '-', cls: '' },
    { key: 'long_term_debt', label: '长期借款', fmt: v => v != null ? fmtBillion(v) + ' 亿' : '-', cls: '' },
    { key: 'bonds_payable', label: '应付债券', fmt: v => v != null ? fmtBillion(v) + ' 亿' : '-', cls: '' },
    // 营收同比增长率（前端计算，annual: rows[i] vs rows[i+1]，quarterly: rows[i] vs rows[i+4]）
    {
      key: '_revenue_yoy', label: '营收同比',
      fmt: (v, row, idx) => {
        const prev = rows[idx + yoyStep];
        if (prev == null || prev.revenue == null || prev.revenue === 0 || row.revenue == null) return '-';
        const yoy = (row.revenue - prev.revenue) / Math.abs(prev.revenue) * 100;
        return `<span class="${yoy < 0 ? 'sf-neg' : 'sf-pos'}">${yoy >= 0 ? '+' : ''}${yoy.toFixed(2)}%</span>`;
      }, isHtml: true, needsIdx: true
    },
    // 净利润同比增长率
    {
      key: '_profit_yoy', label: '净利润同比',
      fmt: (v, row, idx) => {
        const prev = rows[idx + yoyStep];
        if (prev == null || prev.net_profit == null || prev.net_profit === 0 || row.net_profit == null) return '-';
        const yoy = (row.net_profit - prev.net_profit) / Math.abs(prev.net_profit) * 100;
        return `<span class="${yoy < 0 ? 'sf-neg' : 'sf-pos'}">${yoy >= 0 ? '+' : ''}${yoy.toFixed(2)}%</span>`;
      }, isHtml: true, needsIdx: true
    },
    // 经营活动现金流净额（来自新浪现金流量表，单位亿）
    {
      key: 'op_cashflow_total', label: '经营现金流净额',
      fmt: v => v != null ? fmtBillion(v) + ' 亿' : '-',
      cls: v => v != null ? (v < 0 ? 'sf-neg' : 'sf-pos') : ''
    },
    // 现金比率 = 货币资金 ÷ 流动负债（前端计算）
    {
      key: '_cash_ratio', label: '现金比率',
      fmt: (v, row) => {
        if (row.monetary_funds == null || row.current_liab == null || row.current_liab === 0) return '-';
        const r = row.monetary_funds / row.current_liab;
        return `<span class="${r < 0.2 ? 'sf-danger' : r < 0.5 ? 'sf-warn' : ''}">${r.toFixed(2)}</span>`;
      }, isHtml: true
    },
    // 有息负债率 = (短期借款+长期借款+应付债券+一年内到期非流动负债) ÷ 总资产 × 100%
    {
      key: '_interest_bearing_debt_ratio', label: '有息负债率',
      fmt: (v, row) => {
        const interest_debt = (row.short_term_debt || 0) + (row.long_term_debt || 0) +
          (row.bonds_payable || 0) + (row.current_portion_long_debt || 0);
        if (row.total_assets == null || row.total_assets === 0 || interest_debt === 0) return '-';
        const r = (interest_debt / row.total_assets) * 100;
        return `<span class="${r >= 50 ? 'sf-danger' : r >= 30 ? 'sf-warn' : ''}">${r.toFixed(2)}%</span>`;
      }, isHtml: true
    },
    // 应收款占比 = (应收账款+其他应收款) ÷ 总资产 × 100%
    {
      key: '_receivables_ratio', label: '应收款占总资产',
      fmt: (v, row) => {
        const receivables = (row.accounts_receivable || 0) + (row.other_receivable || 0);
        if (row.total_assets == null || row.total_assets === 0 || receivables === 0) return '-';
        const r = (receivables / row.total_assets) * 100;
        return `<span class="${r >= 30 ? 'sf-danger' : r >= 15 ? 'sf-warn' : ''}">${r.toFixed(2)}%</span>`;
      }, isHtml: true
    },
    // 货币资金占流动负债比率（现金比率的百分比形式）
    {
      key: '_monetary_to_current_liab', label: '货币资金/流动负债',
      fmt: (v, row) => {
        if (row.monetary_funds == null || row.current_liab == null || row.current_liab === 0) return '-';
        const r = (row.monetary_funds / row.current_liab) * 100;
        return `<span class="${r < 20 ? 'sf-danger' : r < 50 ? 'sf-warn' : 'sf-pos'}">${r.toFixed(2)}%</span>`;
      }, isHtml: true
    },
    // 每股净资产（THS 摘要字段，元/股）
    {
      key: 'bvps', label: '每股净资产',
      fmt: v => v != null ? v.toFixed(2) + ' 元' : '-',
      cls: v => v != null && v < 0 ? 'sf-danger' : ''
    },
    // ── 新增 6 项 ──────────────────────────────────────────────────────────────
    // 毛利润（sina 利润表，营业收入-营业成本，亿）
    {
      key: 'gross_profit', label: '毛利润',
      fmt: v => v != null ? fmtBillion(v) + ' 亿' : '-',
      cls: v => v != null && v < 0 ? 'sf-neg' : ''
    },
    // 毛利率（前端计算：gross_profit ÷ revenue，都是亿但量级一致可直接除）
    {
      key: '_gross_margin', label: '毛利率',
      fmt: (v, row) => {
        if (row.gross_profit == null || row.revenue == null || row.revenue === 0) return '-';
        // revenue 来自 THS，可能是万元；gross_profit 来自 sina，是亿；统一用亿来算
        const rev_bn = Math.abs(row.revenue) >= 1e4 ? row.revenue / 1e4 : row.revenue;
        const m = (row.gross_profit / rev_bn) * 100;
        return `<span class="${m < 0 ? 'sf-neg' : m >= 50 ? 'sf-pos' : ''}">${m.toFixed(2)}%</span>`;
      }, isHtml: true
    },
    // 扣非净利润（sina 利润表，亿）
    {
      key: 'net_profit_ex', label: '扣非净利润',
      fmt: v => v != null ? fmtBillion(v) + ' 亿' : '-',
      cls: v => v != null && v < 0 ? 'sf-neg' : (v != null ? 'sf-pos' : '')
    },
    // 利润含金量 = 经营现金流净额 ÷ 净利润（前端计算，无单位）
    {
      key: '_cashflow_quality', label: '利润含金量',
      fmt: (v, row) => {
        if (row.op_cashflow_total == null || row.net_profit == null || row.net_profit === 0) return '-';
        const np_bn = Math.abs(row.net_profit) >= 1e4 ? row.net_profit / 1e4 : row.net_profit;
        const q = row.op_cashflow_total / np_bn;
        const cls = q < 0 ? 'sf-danger' : q < 0.5 ? 'sf-warn' : 'sf-pos';
        return `<span class="${cls}">${q.toFixed(2)}x</span>`;
      }, isHtml: true
    },
    // 流动比率 = 流动资产 ÷ 流动负债（前端计算）
    {
      key: '_current_ratio', label: '流动比率',
      fmt: (v, row) => {
        if (row.current_assets == null || row.current_liab == null || row.current_liab === 0) return '-';
        const cr = row.current_assets / row.current_liab;
        return `<span class="${cr < 1 ? 'sf-danger' : cr < 1.5 ? 'sf-warn' : 'sf-pos'}">${cr.toFixed(2)}x</span>`;
      }, isHtml: true
    },
    // 利息覆盖率 = 毛利润 ÷ |财务费用|（前端计算）
    {
      key: '_icr', label: '利息覆盖率',
      fmt: (v, row) => {
        if (row.gross_profit == null || row.interest_exp == null || Math.abs(row.interest_exp) === 0) return '-';
        const icr = row.gross_profit / Math.abs(row.interest_exp);
        return `<span class="${icr < 2 ? 'sf-danger' : icr < 4 ? 'sf-warn' : 'sf-pos'}">${icr.toFixed(1)}x</span>`;
      }, isHtml: true
    },
    // 自由现金流 = 经营现金流净额 - 资本支出（暂无capex字段，用经营现金流代替；后续可扩展）
    // 每股分红（THS 摘要字段 or 分红历史，元/股，仅第一列有值）
    {
      key: 'dps', label: '每股分红',
      fmt: v => v != null && v > 0 ? v.toFixed(3) + ' 元/股' : '-',
      cls: v => v != null && v > 0 ? 'sf-pos' : ''
    },
  ];

  const headerCells = rows.map(r => `<th>${r.period || '-'}</th>`).join('');
  const bodyRows = metrics.map(m => {
    const cells = rows.map((row, idx) => {
      let val, cls = '';
      // 前端计算行（key以_开头）：直接调用 fmt(null, row, idx)
      if (m.key.startsWith('_')) {
        val = m.fmt(null, row, idx);
        return `<td class="sf-num">${val}</td>`;
      }
      if (m.needsIdx) {
        val = m.fmt(null, row, idx);
        return `<td class="sf-num">${val}</td>`;
      }
      val = row[m.key];
      const formatted = m.fmt(val, row);
      if (typeof m.cls === 'function') cls = m.cls(val, row) || '';
      else cls = m.cls || '';
      return `<td class="sf-num ${cls}">${formatted}</td>`;
    }).join('');
    return `<tr><td class="sf-metric-label">${m.label}</td>${cells}</tr>`;
  }).join('');

  return `
    <div class="sf-table-wrap">
      <table class="sf-table">
        <thead><tr><th></th>${headerCells}</tr></thead>
        <tbody>${bodyRows}</tbody>
      </table>
      <div class="sf-table-note">数据来源：同花顺财务摘要 + 新浪资产负债表/利润表/现金流量表 + AKShare实时行情；收入/利润/现金流/负债单位为亿元 | <span style="color:#f57c00">■ 流动负债</span>（1年内到期）<span style="color:#8e24aa;margin-left:8px">■ 非流动负债</span>（1年以上）</div>
    </div>`;
}

// ── 公告/热点 ─────────────────────────────────────────────────────

async function loadStockNews(stockCode) {
  if (!stockCode) return;
  _newsStockCode = stockCode;
  _newsLoaded = false;
  const loadEl = document.getElementById('newsLoading');
  const bodyEl = document.getElementById('newsBody');
  loadEl.style.display = 'block';
  loadEl.textContent = '正在加载公告/热点...';
  bodyEl.innerHTML = '';
  try {
    const res = await fetch(`/api/stock_news?stock_code=${encodeURIComponent(stockCode)}`);
    const json = await res.json();
    if (!json.success) {
      loadEl.textContent = `⚠ ${json.message}`;
      return;
    }
    loadEl.style.display = 'none';
    renderStockNews(json.data || []);
    _newsLoaded = true;
  } catch (e) {
    loadEl.textContent = `⚠ 加载失败：${e.message}`;
  }
}

function renderStockNews(items) {
  const bodyEl = document.getElementById('newsBody');
  if (!items.length) {
    bodyEl.innerHTML = '<div class="news-empty">暂无公告/新闻数据</div>';
    return;
  }
  const rows = items.map(item => {
    const typeCls = item.type === 'notice' ? 'news-tag-notice' : 'news-tag-news';
    const typeLabel = item.type === 'notice' ? '公告' : '新闻';
    const dateStr = (item.date || '').slice(0, 16);  // 最多显示 YYYY-MM-DD HH:MM
    const titleHtml = item.url
      ? `<a class="news-title-link" href="${item.url}" target="_blank" rel="noopener">${item.title}</a>`
      : `<span class="news-title-text">${item.title}</span>`;
    return `<div class="news-item">
      <span class="news-tag ${typeCls}">${typeLabel}</span>
      <div class="news-title">${titleHtml}</div>
      <div class="news-meta">
        <span class="news-source">${item.source || ''}</span>
        <span class="news-date">${dateStr}</span>
      </div>
    </div>`;
  }).join('');
  bodyEl.innerHTML = `<div class="news-list">${rows}</div>
    <div class="news-footer">数据来源：东方财富资讯 / 公告系统 | 仅供参考，不构成投资建议</div>`;
}

// ── 目标买入价计算器 ───────────────────────────────────────────
let _targetCashflows = [];
let _targetTimes = [];
let _targetCurPrice = 0;

const TARGET_PRESETS = [
  { label: "保本", ytm: 0 },
  { label: "+1%", ytm: 1 },
  { label: "+2%", ytm: 2 },
  { label: "-1%", ytm: -1 },
  { label: "-2%", ytm: -2 },
];

// 计算目标买入价（纯前端，无需请求接口）
function calcTargetPrice(ytmPct) {
  if (!_targetCashflows.length) return null;
  const r = ytmPct / 100;
  if (Math.abs(r + 1) < 1e-9) return null;
  const price = _targetCashflows.reduce((sum, cf, i) => sum + cf / Math.pow(1 + r, _targetTimes[i]), 0);
  return Math.round(price * 100) / 100;
}

// 统一更新结果展示
function _updateTargetResult(ytmPct) {
  const resultEl = document.getElementById("targetPriceResult");
  const gapEl = document.getElementById("targetPriceGap");
  if (!resultEl) return;
  if (ytmPct === null || isNaN(ytmPct)) {
    resultEl.textContent = "—";
    gapEl.textContent = ""; gapEl.className = "target-price-gap";
    return;
  }
  const p = calcTargetPrice(ytmPct);
  if (p == null) { resultEl.textContent = "无法计算"; gapEl.textContent = ""; return; }
  resultEl.textContent = p.toFixed(2) + " 元";
  const gap = p - _targetCurPrice;
  const isGood = gap > 0;
  gapEl.textContent = (gap >= 0 ? "▲ +" : "▼ ") + gap.toFixed(2) + " 元  " + (isGood ? "✓ 当前价低于目标价" : "当前价高于目标价");
  gapEl.className = "target-price-gap " + (isGood ? "gap-good" : "gap-over");
}

// 点击预设按钮
function onPresetClick(ytm, el) {
  document.querySelectorAll(".target-preset-btn").forEach(b => b.classList.remove("active"));
  el.classList.add("active");
  document.getElementById("targetYtmInput").value = ytm;
  _updateTargetResult(ytm);
}

// 用户自由输入
function onTargetYtmInput() {
  document.querySelectorAll(".target-preset-btn").forEach(b => b.classList.remove("active"));
  const val = parseFloat(document.getElementById("targetYtmInput").value);
  _updateTargetResult(isNaN(val) ? null : val);
}

// 渲染目标价计算器区块，附加到 infoContent 之后
function renderTargetPriceCalc(d) {
  if (d["退市日期"]) return "";   // 已退市不显示
  const cashflows = d["cashflows"] || [];
  const times = d["times"] || [];
  if (!cashflows.length) return "";  // 无未来现金流

  _targetCashflows = cashflows;
  _targetTimes = times;
  _targetCurPrice = parseFloat(d["债现价"] || 0);

  const presetBtns = TARGET_PRESETS.map(p =>
    `<button class="target-preset-btn" onclick="onPresetClick(${p.ytm}, this)">${p.label}</button>`
  ).join("");

  return `<div class="target-calc-section">
    <div class="target-calc-header">
      <span class="target-calc-title">📍 目标买入价</span>
      <span class="target-calc-hint">当前价 <strong>${_targetCurPrice.toFixed(3)}</strong> 元</span>
    </div>
    <div class="target-preset-row">${presetBtns}</div>
    <div class="target-calc-body">
      <label class="target-calc-label">自定义收益率</label>
      <div class="target-calc-input-row">
        <input id="targetYtmInput" class="target-ytm-input" type="number" step="0.1"
               placeholder="如 1.5" oninput="onTargetYtmInput()" />
        <span class="target-ytm-unit">%</span>
      </div>
      <div class="target-calc-result-row">
        <span class="target-calc-result-label">对应买入价</span>
        <span id="targetPriceResult" class="target-calc-result">—</span>
      </div>
      <div id="targetPriceGap" class="target-price-gap"></div>
    </div>
    <div class="target-calc-note">基于剩余现金流折现反推，仅供参考</div>
  </div>`;
}

// ── 三个底部计算 ──────────────────────────────────────────────
const DEFAULT_BOTTOM_POLICY = 'dynamic_market_curve';
const DEFAULT_BOTTOM_STRESS_BPS = 50;
const DEFAULT_BOTTOM_EXTREME_BPS = 100;
function _bottomIsoDate8(value) {
  const text = String(value || '');
  return /^\d{8}$/.test(text) ? `${text.slice(0, 4)}-${text.slice(4, 6)}-${text.slice(6, 8)}` : text;
}

function _bottomToday() {
  return new Date().toISOString().slice(0, 10);
}

function _defaultBottomCashflows(d) {
  const ci = d['付息信息'] || {};
  const dates = ci['付息日列表'] || [];
  const rates = ci['票息率列表'] || [];
  const redeem = ci['赎回价'];
  const today = _bottomToday();
  const lastIndex = dates.length - 1;
  return dates.map((rawDate, index) => {
    const iso = _bottomIsoDate8(rawDate);
    const last = index === lastIndex;
    // 已过日期不计入底部测算；但末期赎回必须保留，否则后端会以「缺少 redemption 终值」整体拒掉
    if (!iso || (iso <= today && !last)) return null;
    return {
      date: iso,
      amount: last ? (redeem ?? '') : (rates[index] != null ? Number(rates[index]) : ''),
      kind: last ? 'redemption' : 'coupon',
      includes_final_coupon: last,
      tax: 0,
      fee: 0,
    };
  }).filter(Boolean);
}

function _bottomMarketFromHistory() {
  if (!Array.isArray(allData) || !allData.length) return {};
  // allData 是「上一次点查询」的历史行情。在输入框换成另一只债再查询时，
  // 新债的基础信息会先渲染，此时 allData 还是旧债的数据，直接拿来当市场底部
  // 会把别的债的最低价写进这只债的记录里。
  if (allDataBondCode && _bottomBondCode && allDataBondCode !== _bottomBondCode) return {};
  const rows = allData.filter(row => Number.isFinite(Number(row['最低价'] ?? row['收盘价'])));
  if (!rows.length) return {};
  const lowRow = rows.reduce((best, row) => {
    const value = Number(row['最低价'] ?? row['收盘价']);
    return !best || value < best.value ? { row, value } : best;
  }, null);
  return {
    window_start: _bottomIsoDate8(rows[0]['日期']),
    window_end: _bottomIsoDate8(rows[rows.length - 1]['日期']),
    low_price: lowRow ? lowRow.value : '',
    low_date: lowRow ? _bottomIsoDate8(lowRow.row['日期']) : '',
    source: '当前已查询历史行情',
    note: '仅代表当前查询区间的实际最低成交价，不预测未来最低价。',
  };
}

function _bottomScenarioRows(scenarios) {
  const rows = scenarios && scenarios.length ? scenarios : [];
  if (!rows.length) return '<tr><td colspan="4" class="bottom-muted">动态模式：填写曲线基准后自动生成基准、压力、极端三档；旧版模式：点击下方「添加情景」手工填写至少两档。</td></tr>';
  return rows.map((scenario, index) => `
    <tr>
      <td><input class="bottom-scenario-label" data-index="${index}" value="${_xksEscape(scenario.label || '')}" placeholder="如合理情景" /></td>
      <td><input class="bottom-scenario-yield" data-index="${index}" type="number" step="0.1" value="${_xksEscape(scenario.yield_pct ?? '')}" placeholder="必填" /></td>
      <td>${scenario.spread_bps != null ? `+${Number(scenario.spread_bps)} bp` : '—'}</td>
      <td><button type="button" class="bottom-remove-flow" onclick="this.closest('tr').remove()">删除</button></td>
    </tr>`).join('');
}

function _bottomCashflowRows(cashflows) {
  return (cashflows || []).map((flow, index) => `
    <tr>
      <td><input class="bottom-flow-date" type="date" value="${_xksEscape(flow.date || '')}" /></td>
      <td><input class="bottom-flow-amount" type="number" step="0.0001" value="${_xksEscape(flow.amount ?? '')}" /></td>
      <td><select class="bottom-flow-kind">
        <option value="coupon"${flow.kind === 'coupon' ? ' selected' : ''}>票息</option>
        <option value="redemption"${flow.kind === 'redemption' ? ' selected' : ''}>赎回</option>
        <option value="other"${flow.kind === 'other' ? ' selected' : ''}>其他</option>
      </select></td>
      <td><input class="bottom-flow-final" type="checkbox"${flow.includes_final_coupon ? ' checked' : ''} /></td>
      <td><input class="bottom-flow-tax" type="number" step="0.0001" value="${_xksEscape(flow.tax ?? 0)}" placeholder="默认0，可修改" /></td>
      <td><input class="bottom-flow-fee" type="number" step="0.0001" value="${_xksEscape(flow.fee ?? 0)}" placeholder="默认0，可修改" /></td>
      <td><button type="button" class="bottom-remove-flow" onclick="this.closest('tr').remove()">删除</button></td>
    </tr>`).join('');
}

function renderBottomResult(calculation) {
  if (!calculation) return '<div class="bottom-empty-result">请先填写可靠的动态曲线基准，保存后生成基准、压力、极端三个理性底部。</div>';
  const _distance = (dist, pct) => dist != null && pct != null
    ? `距底 ${Number(dist).toFixed(2)}，回撤 ${Number(pct).toFixed(2)}%`
    : '无当前价格';
  const rows = (calculation.rational_bottom_scenarios || []).map(item => `
    <tr>
      <td>${_xksEscape(item.label)}<br><small>目标 ${Number(item.target_yield_pct).toFixed(2)}%${item.spread_bps != null ? `（+${Number(item.spread_bps)}bp）` : ''}</small></td>
      <td>${Number(item.pretax_rational_bottom_price).toFixed(2)}<br><small>${_distance(item.pretax_distance, item.pretax_downside_pct)}</small></td>
      <td>${item.after_tax_fee_rational_bottom_price != null ? `${Number(item.after_tax_fee_rational_bottom_price).toFixed(2)}<br><small>${_distance(item.after_tax_fee_distance, item.after_tax_fee_downside_pct)}</small>${item.net_note ? `<br><small class="bottom-muted">${_xksEscape(item.net_note)}</small>` : ''}` : '<span class="bottom-muted">税费资料不完整</span>'}</td>
    </tr>`).join('');
  const sentimental = calculation.sentimental || {};
  const market = calculation.market || {};
  return `<div class="bottom-result-block">
    <table class="bottom-result-table"><thead><tr><th>理性情景</th><th>税前理性底部</th><th>税后费用后底部</th></tr></thead><tbody>${rows}</tbody></table>
    <div class="bottom-observation-grid">
      <div><strong>感性底部</strong><span>${sentimental.low != null && sentimental.high != null ? `${Number(sentimental.low).toFixed(2)}—${Number(sentimental.high).toFixed(2)} 元（${_xksEscape(sentimental.position || '待比较')}）` : '未形成可量化区间'}</span></div>
    <div><strong>市场底部</strong><span>${market.low_price != null ? `${Number(market.low_price).toFixed(2)} 元（${_xksEscape(market.low_date || '-')}）` : _xksEscape(market.status || '尚未加载历史行情')}</span></div>
    </div>
    <div class="bottom-boundary">${_xksEscape(calculation.boundary || '底部计算不证明现金流一定兑现，也不构成买入建议。')}</div>
  </div>`;
}

function renderBottomAnalysisCalc(d, saved) {
  const mount = document.getElementById('bottomAnalysisMount');
  if (!mount) return;
  d = d || {};
  _bottomBondInfo = d;
  const savedAnalysis = saved && Object.keys(saved).length ? saved : {};
  _bottomSavedAnalysis = savedAnalysis;
  const market = savedAnalysis.market && Object.keys(savedAnalysis.market).length
    ? savedAnalysis.market : _bottomMarketFromHistory();
  const cashflows = savedAnalysis.cash_flows || _defaultBottomCashflows(d);
  const scenarios = savedAnalysis.target_yield_scenarios || [];
  const policy = savedAnalysis.target_yield_policy || (scenarios.length ? 'legacy_explicit' : DEFAULT_BOTTOM_POLICY);
  const benchmark = savedAnalysis.rate_benchmark || {};
  const stressBps = savedAnalysis.stress_spread_bps ?? DEFAULT_BOTTOM_STRESS_BPS;
  const extremeBps = savedAnalysis.extreme_spread_bps ?? DEFAULT_BOTTOM_EXTREME_BPS;
  const sentimental = savedAnalysis.sentimental || {};
  const calculation = savedAnalysis.calculation;
  mount.innerHTML = `<div class="bottom-calc-section">
    <div class="bottom-calc-header"><span class="bottom-calc-title">📐 三个底部</span><span>当前价 ${d['债现价'] != null ? Number(d['债现价']).toFixed(3) : '-'} 元</span></div>
    <div class="bottom-calc-note">理性底部可量化；感性底部和市场底部只记录有依据的观察，不预测最低价。</div>
    <div class="bottom-input-grid">
      <label>结算日<input id="bottomSettlement" type="date" value="${_xksEscape(savedAnalysis.settlement_date || _bottomToday())}" /></label>
      <label>买入费用<input id="bottomPurchaseFee" type="number" step="0.0001" value="${_xksEscape(savedAnalysis.purchase_fee ?? 0)}" placeholder="默认0，可修改" /></label>
      <label>收益率模式<select id="bottomYieldPolicy" onchange="toggleBottomYieldPolicy()"><option value="dynamic_market_curve"${policy === 'dynamic_market_curve' ? ' selected' : ''}>动态市场曲线</option><option value="legacy_explicit"${policy === 'legacy_explicit' ? ' selected' : ''}>旧版手动情景（兼容）</option></select></label>
      <label class="bottom-basis-field">目标收益率依据<textarea id="bottomYieldBasis" rows="2" placeholder="动态曲线、数据日期、来源和利差依据">${_xksEscape(savedAnalysis.target_yield_basis || '')}</textarea></label>
    </div>
    <div id="bottomDynamicFields" class="bottom-dynamic-fields" oninput="previewBottomScenarios()">
      <div class="bottom-subtitle">动态收益率基准（需要人工核对来源）</div>
      <div class="bottom-input-grid">
        <label>曲线类别<select id="bottomRateCategory"><option value="treasury"${benchmark.category === 'treasury' ? ' selected' : ''}>同期限国债</option><option value="investment_grade_credit"${benchmark.category === 'investment_grade_credit' ? ' selected' : ''}>投资级信用债代理</option><option value="high_risk_credit"${benchmark.category === 'high_risk_credit' ? ' selected' : ''}>高风险信用债代理</option></select></label>
        <label>曲线名称<input id="bottomCurveName" value="${_xksEscape(benchmark.curve_name || '')}" placeholder="如中债国债收益率曲线" /></label>
        <label>基准收益率（%）<input id="bottomRatePct" type="number" step="0.001" value="${_xksEscape(benchmark.rate_pct ?? '')}" placeholder="必填，不使用固定历史值" /></label>
        <label>剩余期限（年）<input id="bottomRateYears" type="number" step="0.001" value="${_xksEscape(benchmark.remaining_years ?? '')}" /></label>
        <label>数据日期<input id="bottomRateAsOf" type="date" value="${_xksEscape(benchmark.as_of || '')}" /></label>
        <label>数据来源<input id="bottomRateSource" value="${_xksEscape(benchmark.source || '')}" placeholder="公告或曲线来源" /></label>
        <label>插值方式<input id="bottomRateInterpolation" value="${_xksEscape(benchmark.interpolation_method || '')}" placeholder="direct / linear" /></label>
        <label>下限期限（年）<input id="bottomRateLowerTenor" type="number" step="0.001" value="${_xksEscape(benchmark.lower_tenor_years ?? '')}" /></label>
        <label>上限期限（年）<input id="bottomRateUpperTenor" type="number" step="0.001" value="${_xksEscape(benchmark.upper_tenor_years ?? '')}" /></label>
        <label class="bottom-basis-field">主体分类依据<textarea id="bottomClassificationReason" rows="2" placeholder="国资/经营稳健/普通民企/风险信号等依据">${_xksEscape(benchmark.classification_reason || '')}</textarea></label>
        <label>压力利差（bp）<input id="bottomStressBps" type="number" step="1" min="0" value="${_xksEscape(stressBps)}" /></label>
        <label>极端利差（bp）<input id="bottomExtremeBps" type="number" step="1" min="0" value="${_xksEscape(extremeBps)}" /></label>
      </div>
      <div class="bottom-dynamic-note">系统将生成基准、压力（默认+50bp）和极端（默认+100bp）三档；利差是风险推演参数，不是市场事实。曲线缺失时不回退到历史固定收益率。</div>
    </div>
    <div class="bottom-subtitle">理性底部：至少两个目标收益率情景</div>
    <div class="bottom-history-anchor">动态模式会根据曲线基准自动生成三档；历史3%/3.5%/4%只作为历史参照，不作为当前默认值。</div>
    <table class="bottom-scenario-table"><thead><tr><th>情景名称</th><th>目标收益率（%）</th><th>风险推演利差</th><th></th></tr></thead><tbody id="bottomScenarioBody">${_bottomScenarioRows(scenarios)}</tbody></table>
    <button type="button" id="bottomAddScenarioBtn" class="bottom-add-flow" onclick="addBottomScenarioRow()">＋ 添加情景</button>
    <div class="bottom-subtitle">逐笔现金流（已根据付息信息自动填入；税额和费用默认0，可人工修正）</div>
    <div class="bottom-flow-wrap"><table class="bottom-flow-table"><thead><tr><th>日期</th><th>金额</th><th>类型</th><th>含末期利息</th><th>税额</th><th>费用</th><th></th></tr></thead><tbody id="bottomCashflowBody">${_bottomCashflowRows(cashflows)}</tbody></table></div>
    <button type="button" class="bottom-add-flow" onclick="addBottomCashflowRow()">＋ 添加现金流</button>
    <div class="bottom-subtitle">感性底部：人工记录经验区间</div>
    <div class="bottom-input-grid bottom-sentimental-grid">
      <label>区间下限<input id="bottomSentimentalLow" type="number" step="0.01" value="${_xksEscape(sentimental.low ?? '')}" /></label>
      <label>区间上限<input id="bottomSentimentalHigh" type="number" step="0.01" value="${_xksEscape(sentimental.high ?? '')}" /></label>
      <label class="bottom-basis-field">依据<textarea id="bottomSentimentalBasis" rows="2" placeholder="历史成交密集区、弹性、题材、同类表现">${_xksEscape(sentimental.basis || '')}</textarea></label>
      <label class="bottom-basis-field">失效条件<textarea id="bottomSentimentalInvalidation" rows="2">${_xksEscape(sentimental.invalidation || '')}</textarea></label>
    </div>
    <div class="bottom-subtitle">市场底部：当前查询区间的实际成交观察</div>
    <div class="bottom-market-observation"><span id="bottomMarketWindow">区间：${_xksEscape(market.window_start || '-')} 至 ${_xksEscape(market.window_end || '-')}</span><span id="bottomMarketLow">最低价：${market.low_price != null ? Number(market.low_price).toFixed(2) + ' 元（' + _xksEscape(market.low_date || '-') + '）' : '尚未加载历史行情'}</span><span id="bottomMarketNote">${_xksEscape(market.note || '请先查询历史行情')}</span></div>
    <div class="bottom-result-title">计算结果</div>
    <div id="bottomResultBody">${renderBottomResult(calculation)}</div>
    <div class="bottom-actions"><button type="button" class="quick-filter-btn reset-btn" onclick="resetBottomAnalysis()">重置底部</button><button type="button" class="quick-filter-btn bottom-save-btn" onclick="saveBottomAnalysis()">保存并计算</button></div>
  </div>`;
  toggleBottomYieldPolicy();
}

function toggleBottomYieldPolicy() {
  const policy = document.getElementById('bottomYieldPolicy')?.value;
  const fields = document.getElementById('bottomDynamicFields');
  const isDynamic = policy === 'dynamic_market_curve';
  if (fields) fields.style.display = isDynamic ? '' : 'none';
  // 动态模式的三档由曲线基准生成，手工加行会被后端覆盖；旧版模式必须给出添加入口，
  // 否则情景表为空，提交必被「至少需要两个目标收益率情景」拒掉。
  const addBtn = document.getElementById('bottomAddScenarioBtn');
  if (addBtn) addBtn.style.display = isDynamic ? 'none' : '';
  if (isDynamic) {
    previewBottomScenarios();
    return;
  }
  // 切回旧版模式时清掉动态预览留下的三档，不能当成人工填写的情景提交
  const body = document.getElementById('bottomScenarioBody');
  if (body) body.innerHTML = _bottomScenarioRows(_bottomSavedAnalysis.target_yield_scenarios || []);
}

function previewBottomScenarios() {
  if (document.getElementById('bottomYieldPolicy')?.value !== 'dynamic_market_curve') return;
  const rateRaw = document.getElementById('bottomRatePct')?.value;
  const rate = Number(rateRaw);
  const stress = Number(document.getElementById('bottomStressBps')?.value || 50);
  const extreme = Number(document.getElementById('bottomExtremeBps')?.value || 100);
  const body = document.getElementById('bottomScenarioBody');
  if (!body || rateRaw === '' || rateRaw == null || !Number.isFinite(rate)) {
    if (body) body.innerHTML = _bottomScenarioRows([]);
    return;
  }
  body.innerHTML = _bottomScenarioRows([
    { label: '基准', yield_pct: rate, spread_bps: 0 },
    { label: '压力', yield_pct: rate + stress / 100, spread_bps: stress },
    { label: '极端', yield_pct: rate + extreme / 100, spread_bps: extreme },
  ]);
}

function addBottomCashflowRow() {
  const body = document.getElementById('bottomCashflowBody');
  if (!body) return;
  const holder = document.createElement('tbody');
  holder.innerHTML = _bottomCashflowRows([{ date: '', amount: '', kind: 'coupon', includes_final_coupon: false, tax: 0, fee: 0 }]);
  body.appendChild(holder.firstElementChild);
}

function addBottomScenarioRow() {
  const body = document.getElementById('bottomScenarioBody');
  if (!body) return;
  // 占位提示行没有 .bottom-scenario-label，先清掉再追加
  if (!body.querySelector('.bottom-scenario-label')) body.innerHTML = '';
  const holder = document.createElement('tbody');
  holder.innerHTML = _bottomScenarioRows([{ label: '', yield_pct: '' }]);
  body.appendChild(holder.firstElementChild);
}

function _collectBottomAnalysis() {
  // 按行取值：标签和收益率两个 NodeList 分别取下标时，占位行或删行会让两者错位
  const scenarios = Array.from(document.querySelectorAll('#bottomScenarioBody tr')).map(row => {
    const labelEl = row.querySelector('.bottom-scenario-label');
    const yieldEl = row.querySelector('.bottom-scenario-yield');
    if (!labelEl || !yieldEl) return null;
    return {
      label: labelEl.value.trim(),
      yield_pct: yieldEl.value === '' ? null : Number(yieldEl.value),
    };
  }).filter(Boolean);
  const cashFlows = Array.from(document.querySelectorAll('#bottomCashflowBody tr')).map(row => {
    const tax = row.querySelector('.bottom-flow-tax').value;
    const fee = row.querySelector('.bottom-flow-fee').value;
    const flow = {
      date: row.querySelector('.bottom-flow-date').value,
      amount: row.querySelector('.bottom-flow-amount').value === '' ? null : Number(row.querySelector('.bottom-flow-amount').value),
      kind: row.querySelector('.bottom-flow-kind').value,
      includes_final_coupon: row.querySelector('.bottom-flow-final').checked,
    };
    if (tax !== '') flow.tax = Number(tax);
    if (fee !== '') flow.fee = Number(fee);
    return flow;
  });
  const market = _bottomMarketFromHistory();
  const policy = document.getElementById('bottomYieldPolicy')?.value || 'dynamic_market_curve';
  const numberOrNull = id => {
    const value = document.getElementById(id)?.value;
    return value === '' || value == null ? null : Number(value);
  };
  const benchmark = {
    category: document.getElementById('bottomRateCategory')?.value || '',
    curve_name: document.getElementById('bottomCurveName')?.value.trim() || '',
    rate_pct: numberOrNull('bottomRatePct'),
    remaining_years: numberOrNull('bottomRateYears'),
    as_of: document.getElementById('bottomRateAsOf')?.value || '',
    source: document.getElementById('bottomRateSource')?.value.trim() || '',
    interpolation_method: document.getElementById('bottomRateInterpolation')?.value.trim() || '',
    lower_tenor_years: numberOrNull('bottomRateLowerTenor'),
    upper_tenor_years: numberOrNull('bottomRateUpperTenor'),
    classification_reason: document.getElementById('bottomClassificationReason')?.value.trim() || '',
    status: 'provided',
  };
  return {
    settlement_date: document.getElementById('bottomSettlement').value,
    bond_price: _bottomBondInfo && _bottomBondInfo['债现价'] != null ? Number(_bottomBondInfo['债现价']) : null,
    purchase_fee: document.getElementById('bottomPurchaseFee').value === '' ? null : Number(document.getElementById('bottomPurchaseFee').value),
    target_yield_policy: policy === 'dynamic_market_curve' ? 'dynamic_market_curve' : null,
    rate_benchmark: benchmark,
    stress_spread_bps: numberOrNull('bottomStressBps') ?? 50,
    extreme_spread_bps: numberOrNull('bottomExtremeBps') ?? 100,
    target_yield_basis: document.getElementById('bottomYieldBasis').value.trim(),
    target_yield_scenarios: policy === 'dynamic_market_curve' ? null : scenarios,
    cash_flows: cashFlows,
    sentimental: {
      low: document.getElementById('bottomSentimentalLow').value === '' ? null : Number(document.getElementById('bottomSentimentalLow').value),
      high: document.getElementById('bottomSentimentalHigh').value === '' ? null : Number(document.getElementById('bottomSentimentalHigh').value),
      basis: document.getElementById('bottomSentimentalBasis').value.trim(),
      invalidation: document.getElementById('bottomSentimentalInvalidation').value.trim(),
    },
    market,
  };
}

function refreshBottomMarketObservation() {
  const market = _bottomMarketFromHistory();
  const windowEl = document.getElementById('bottomMarketWindow');
  const lowEl = document.getElementById('bottomMarketLow');
  const noteEl = document.getElementById('bottomMarketNote');
  if (!windowEl || !lowEl || !noteEl) return;
  windowEl.textContent = `区间：${market.window_start || '-'} 至 ${market.window_end || '-'}`;
  lowEl.textContent = market.low_price != null
    ? `最低价：${Number(market.low_price).toFixed(2)} 元（${market.low_date || '-'}）`
    : '最低价：尚未加载历史行情';
  noteEl.textContent = market.note || '请先查询历史行情';
}

async function loadBottomAnalysis(bondCode) {
  _bottomBondCode = bondCode;
  try {
    const res = await fetch(`/api/xiaokashu_review?bond_code=${encodeURIComponent(bondCode)}`);
    const json = await res.json();
    if (_bottomBondCode !== bondCode) return;   // 已经切到别的债，丢弃这次响应
    renderBottomAnalysisCalc(_bottomBondInfo || {}, (json.success && json.bottom_analysis) || {});
    _bottomAnalysisLoaded = true;
  } catch (e) {
    console.warn('[bottom-analysis] 加载失败', e);
    // 取不到已保存数据也要把面板渲染出来，否则整块功能不可见
    if (_bottomBondCode === bondCode) renderBottomAnalysisCalc(_bottomBondInfo || {}, {});
  }
}

async function saveBottomAnalysis() {
  const bondCode = document.getElementById('bond_code').value.trim();
  try {
    const res = await fetch('/api/xiaokashu_review/bottom', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bond_code: bondCode, version: 'v1', bottom_analysis: _collectBottomAnalysis() }),
    });
    const json = await res.json();
    if (!json.success) {
      alert('底部计算失败：' + (json.message || '资料校验失败'));
      return;
    }
    renderBottomAnalysisCalc(_bottomBondInfo || {}, json.bottom_analysis || {});
    _xiaokashuLoaded = false;
    alert('三个底部数据已保存并计算');
  } catch (e) {
    alert('底部计算失败：' + e.message);
  }
}

async function resetBottomAnalysis() {
  const bondCode = document.getElementById('bond_code').value.trim();
  if (!confirm('确定清除这只转债的三个底部记录？不会清除小卡叔 SOP 核查项。')) return;
  try {
    const res = await fetch(`/api/xiaokashu_review/bottom?bond_code=${encodeURIComponent(bondCode)}`, { method: 'DELETE' });
    const json = await res.json();
    if (!json.success) {
      alert('重置失败：' + (json.message || ''));
      return;
    }
    renderBottomAnalysisCalc(_bottomBondInfo || {}, {});
    _xiaokashuLoaded = false;
  } catch (e) {
    alert('重置失败：' + e.message);
  }
}

// ── 笔记 ───────────────────────────────────────────────────────────

async function loadNote(bondCode) {
  _noteBondCode = bondCode;
  _noteLoaded = false;
  const textarea = document.getElementById('noteContent');
  textarea.value = '正在加载...';
  try {
    const res = await fetch(`/api/note?bond_code=${encodeURIComponent(bondCode)}`);
    const json = await res.json();
    if (json.success && json.data) {
      textarea.value = json.data.content || '';
    } else {
      textarea.value = '';
    }
    _noteLoaded = true;
  } catch (e) {
    textarea.value = '';
  }
}

async function saveNote() {
  const bondCode = document.getElementById('bond_code').value.trim();
  const content = document.getElementById('noteContent').value;
  if (!bondCode) return;
  try {
    const res = await fetch('/api/note', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bond_code: bondCode, content: content }),
    });
    const json = await res.json();
    if (json.success) {
      alert('笔记已保存');
    } else {
      alert('保存失败：' + (json.message || ''));
    }
  } catch (e) {
    alert('保存失败：' + e.message);
  }
}

async function deleteNote() {
  const bondCode = document.getElementById('bond_code').value.trim();
  if (!bondCode) return;
  if (!confirm('确定删除这条笔记？')) return;
  try {
    const res = await fetch(`/api/note?bond_code=${encodeURIComponent(bondCode)}`, { method: 'DELETE' });
    const json = await res.json();
    if (json.success) {
      document.getElementById('noteContent').value = '';
    }
  } catch (e) {
    alert('删除失败：' + e.message);
  }
}
