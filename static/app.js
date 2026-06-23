// ===== state =====
let currentTab = "dashboard";
let currentMonth = new Date().toISOString().slice(0, 7);
let editingTxId = null;
let categories = { expense: [], income: [] };
let pieChart = null;
let trendChart = null;
let currentFilter = "all";

const NEEDS_CATEGORIES = ["住房", "餐饮", "交通", "通讯", "医疗", "添置家用", "租房押金"];

// ===== init =====
document.addEventListener("DOMContentLoaded", () => {
  document.getElementById("global-month").value = currentMonth;
  document.getElementById("tx-date").value = new Date().toISOString().slice(0, 10);

  setTxType("expense");
  fetchCategories();
  switchTab("dashboard");

  // nav
  document.querySelectorAll(".nav-tab").forEach(btn => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });
  document.getElementById("global-month").addEventListener("change", (e) => {
    currentMonth = e.target.value;
    refreshCurrentTab();
  });

  // ledger form
  document.getElementById("btn-exp").addEventListener("click", () => setTxType("expense"));
  document.getElementById("btn-inc").addEventListener("click", () => setTxType("income"));
  document.getElementById("tx-form").addEventListener("submit", handleTxSubmit);
  document.getElementById("btn-cancel").addEventListener("click", resetTxForm);
  document.getElementById("btn-save-template").addEventListener("click", saveAsTemplate);
  document.getElementById("filter-type").addEventListener("change", loadLedger);
  document.getElementById("filter-category").addEventListener("change", loadLedger);
  document.getElementById("filter-recurring").addEventListener("change", loadLedger);
  document.getElementById("filter-keyword").addEventListener("input", debounce(loadLedger, 300));

  // budget
  document.getElementById("btn-copy-budget").addEventListener("click", copyBudget);

  // goals
  document.getElementById("goal-form").addEventListener("submit", handleGoalSubmit);

  // dashboard filter
  document.querySelectorAll(".filter-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      currentFilter = btn.dataset.filter;
      document.querySelectorAll(".filter-btn").forEach(b => b.classList.toggle("active", b === btn));
      loadDashboard();
    });
  });
});

// ===== navigation =====
function switchTab(tab) {
  currentTab = tab;
  document.querySelectorAll(".nav-tab").forEach(b => b.classList.toggle("active", b.dataset.tab === tab));
  document.querySelectorAll(".tab-content").forEach(s => s.classList.toggle("active", s.id === `tab-${tab}`));
  refreshCurrentTab();
}

function refreshCurrentTab() {
  switch (currentTab) {
    case "dashboard": loadDashboard(); break;
    case "ledger": loadLedger(); loadTemplates(); break;
    case "budget": loadBudget(); break;
    case "advice": loadAdvice(); break;
  }
}

// ===== API helpers =====
let apiFailCount = 0;
async function api(url, opts = {}) {
  try {
    const res = await fetch(url, { headers: { "Content-Type": "application/json" }, ...opts });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    apiFailCount = 0;
    return res.json();
  } catch (e) {
    apiFailCount++;
    if (apiFailCount <= 3) toast("网络请求失败，请确认服务器已启动");
    throw e;
  }
}

function toast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.add("show");
  setTimeout(() => el.classList.remove("show"), 2000);
}

// submit guard
let submitting = false;
function withSubmitGuard(fn) {
  return async (...args) => {
    if (submitting) return;
    submitting = true;
    try { await fn(...args); } finally { submitting = false; }
  };
}

// ===== categories =====
async function fetchCategories() {
  const data = await api("/api/categories");
  categories = data;
  populateCategorySelects();
}

function populateCategorySelects() {
  // tx-category 根据当前收入/支出按钮切换
  const txSel = document.getElementById("tx-category");
  if (txSel) {
    const type = document.querySelector(".type-btn.active-expense") ? "expense" : "income";
    const cats = type === "expense" ? categories.expense : categories.income;
    txSel.innerHTML = cats.map(c => `<option value="${c}">${c}</option>`).join("");
  }
  // filter-category 始终显示支出分类（筛选列表总是按支出分类过滤）
  const filterSel = document.getElementById("filter-category");
  if (filterSel) {
    let html = '<option value="">全部分类</option>';
    categories.expense.forEach(c => { html += `<option value="${c}">${c}</option>`; });
    filterSel.innerHTML = html;
  }
}

function setTxType(type) {
  document.getElementById("btn-exp").className = `type-btn ${type === "expense" ? "active-expense" : ""}`;
  document.getElementById("btn-inc").className = `type-btn ${type === "income" ? "active-income" : ""}`;
  document.getElementById("recurring-label").style.display = type === "income" ? "none" : "";
  populateCategorySelects();
}

// ===== Dashboard =====
async function loadDashboard() {
  const s = await api(`/api/summary?month=${currentMonth}`);
  const ts = await api(`/api/total-savings?month=${currentMonth}`);
  const mom = await api(`/api/month-over-month?month=${currentMonth}`);

  function momArrow(curr, prev) {
    if (prev === 0) return curr > 0 ? '<span class="mom-arrow up">NEW</span>' : '';
    const pct = ((curr - prev) / prev * 100);
    if (pct > 0) return `<span class="mom-arrow up">+${pct.toFixed(1)}%</span>`;
    if (pct < 0) return `<span class="mom-arrow down">${pct.toFixed(1)}%</span>`;
    return '';
  }

  document.getElementById("d-income").innerHTML = `¥${s.income.toLocaleString()}${momArrow(s.income, mom.prev.income)}`;
  document.getElementById("d-expense").innerHTML = `¥${s.expense.toLocaleString()}${momArrow(s.expense, mom.prev.expense)}`;
  document.getElementById("d-expense-sub").innerHTML = `
    <span class="sub-link" onclick="event.stopPropagation();navigateToLedger('', '1')">经常 ¥${s.recurring_expense.toLocaleString()}</span>
    ${s.nonrecurring_expense > 0 ? `<span class="sub-link" onclick="event.stopPropagation();navigateToLedger('', '0')"> | 一次性 ¥${s.nonrecurring_expense.toLocaleString()}</span>` : ''}
  `;
  document.getElementById("d-balance").textContent = `¥${s.balance.toLocaleString()}`;
  document.getElementById("d-balance-sub").innerHTML = `储蓄率 ${s.savings_rate}%`;
  document.getElementById("d-prev").textContent = `¥${ts.prev_month_balance.toLocaleString()}`;
  document.getElementById("d-total").textContent = `¥${ts.total_savings.toLocaleString()}`;

  // insight bar
  const topCat = s.expense_by_category.length > 0 ? s.expense_by_category[0] : null;
  const needsTotal = s.expense_by_category.filter(e => NEEDS_CATEGORIES.includes(e.category)).reduce((s, e) => s + e.total, 0);
  const wantsPct = s.expense > 0 ? ((s.expense - needsTotal) / s.expense * 100).toFixed(0) : 0;
  let insightHtml = '';
  if (s.expense === 0) {
    insightHtml = '本月暂无支出记录，开始记账吧';
  } else if (topCat) {
    const topPct = (topCat.total / s.expense * 100).toFixed(0);
    insightHtml = `最大支出：<span class="insight-highlight" style="cursor:pointer" onclick="navigateToLedger('${topCat.category}')">${topCat.category} ¥${topCat.total.toLocaleString()}（占 ${topPct}%）</span>`;
    if (s.nonrecurring_expense > 0) {
      insightHtml += ` &nbsp;|&nbsp; 一次性支出占比 <span class="insight-highlight">${(s.nonrecurring_expense / s.expense * 100).toFixed(0)}%</span>`;
    }
    if (mom.changes.expense > 0) {
      insightHtml += ` &nbsp;|&nbsp; 支出比上月 <span class="insight-highlight" style="color:var(--expense)">+${mom.changes.expense}%</span>`;
    } else if (mom.changes.expense < 0) {
      insightHtml += ` &nbsp;|&nbsp; 支出比上月 <span class="insight-highlight" style="color:var(--success)">${mom.changes.expense}%</span>`;
    }
  }
  document.getElementById("insight-bar").innerHTML = insightHtml;

  // MoM badge for category section
  const momBadge = document.getElementById("cat-mom-badge");
  if (mom.changes.expense > 0) {
    momBadge.className = "mom-badge up";
    momBadge.textContent = "比上月 +" + mom.changes.expense + "%";
  } else if (mom.changes.expense < 0) {
    momBadge.className = "mom-badge down";
    momBadge.textContent = "比上月 " + mom.changes.expense + "%";
  } else {
    momBadge.textContent = "";
  }

  // filter categories
  let filteredCategories = s.expense_by_category;
  if (currentFilter === "needs") {
    filteredCategories = s.expense_by_category.filter(e => NEEDS_CATEGORIES.includes(e.category));
  } else if (currentFilter === "wants") {
    filteredCategories = s.expense_by_category.filter(e => !NEEDS_CATEGORIES.includes(e.category));
  }

  // category breakdown
  const catMap = {};
  s.expense_by_category.forEach(e => { catMap[e.category] = e.total; });
  const allCats = [...new Set(Object.keys(catMap).sort())];
  const filteredTotal = filteredCategories.reduce((sum, e) => sum + e.total, 0);
  const colors = ["#6c8cff","#ff5c6c","#34d399","#fbbf24","#a78bfa","#f472b6","#38bdf8","#fb923c","#a3e635","#94a3b8","#fdba74","#c084fc"];
  const catColors = {};
  allCats.forEach((c, i) => { catColors[c] = colors[i % colors.length]; });

  document.getElementById("category-breakdown").innerHTML = allCats.map(cat => {
    const amt = catMap[cat] || 0;
    const inFilter = currentFilter === "all" || (currentFilter === "needs" && NEEDS_CATEGORIES.includes(cat)) || (currentFilter === "wants" && !NEEDS_CATEGORIES.includes(cat));
    const pct = s.expense > 0 ? (amt / s.expense * 100).toFixed(1) : 0;
    return `<div class="cat-item" style="opacity:${inFilter ? '1' : '0.35'};cursor:pointer" onclick="navigateToLedger('${cat}')">
      <span><span class="cat-dot" style="background:${catColors[cat]}"></span>${cat}${!NEEDS_CATEGORIES.includes(cat) ? ' <span style="font-size:11px;color:var(--text-secondary)">非必要</span>' : ''}</span>
      <span class="cat-amount">¥${amt.toLocaleString()} <span style="font-size:12px;color:var(--text-secondary)">${pct}%</span></span>
    </div>`;
  }).join("") || '<p style="color:var(--text-secondary);font-size:13px">暂无数据</p>';

  // pie chart
  const ctx = document.getElementById("pieChart").getContext("2d");
  if (pieChart) pieChart.destroy();
  const labels = filteredCategories.map(e => e.category);
  const values = filteredCategories.map(e => e.total);
  pieChart = new Chart(ctx, {
    type: "doughnut",
    data: {
      labels,
      datasets: [{
        data: values.length ? values : [1],
        backgroundColor: filteredCategories.map(e => catColors[e.category]),
        borderColor: "#1a1d27",
        borderWidth: 2,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: true,
      onClick: (e, elements) => {
        if (elements.length > 0) {
          const idx = elements[0].index;
          const cat = labels[idx];
          if (cat) navigateToLedger(cat);
        }
      },
      plugins: {
        legend: {
          position: "right",
          labels: { color: "#8b8fa3", font: { size: 12 }, padding: 12 },
        },
      },
    },
  });

  // net worth trend
  const trend = await api("/api/net-worth-trend");
  const tctx = document.getElementById("trendChart").getContext("2d");
  if (trendChart) trendChart.destroy();
  trendChart = new Chart(tctx, {
    type: "line",
    data: {
      labels: trend.map(t => t.month),
      datasets: [{
        label: "净资产",
        data: trend.map(t => t.net_worth),
        borderColor: "#34d399",
        backgroundColor: "rgba(52,211,153,0.1)",
        fill: true,
        tension: 0.3,
        pointRadius: 4,
        pointBackgroundColor: "#34d399",
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: true,
      plugins: { legend: { display: false } },
      scales: {
        x: { ticks: { color: "#8b8fa3" }, grid: { color: "#2a2d3a" } },
        y: { ticks: { color: "#8b8fa3", callback: v => "¥" + v.toLocaleString() }, grid: { color: "#2a2d3a" } },
      },
    },
  });

  // recent transactions
  const txs = await api(`/api/transactions?month=${currentMonth}`);
  const recent = txs.slice(0, 10);
  const tbody = document.getElementById("recent-txs");
  tbody.innerHTML = recent.map(t => `
    <tr>
      <td>${t.date}</td>
      <td>${t.category}${t.type === "expense" && t.recurring === 0 ? ' <span class="tag-onetime">一次性</span>' : ''}</td>
      <td class="${t.type === 'expense' ? 'amount-expense' : 'amount-income'}">
        ${t.type === 'expense' ? '-' : '+'}¥${t.amount.toLocaleString()}
      </td>
      <td>${escapeHtml(t.note)}</td>
    </tr>
  `).join("") || '<tr><td colspan="4" style="color:var(--text-secondary)">暂无记录</td></tr>';
}

// ===== Ledger =====
async function loadLedger() {
  const type = document.getElementById("filter-type").value;
  const category = document.getElementById("filter-category").value;
  const keyword = document.getElementById("filter-keyword").value.trim();
  const recurring = document.getElementById("filter-recurring").value;
  const params = new URLSearchParams();
  if (currentMonth) params.set("month", currentMonth);
  if (type) params.set("type", type);
  if (category) params.set("category", category);
  if (keyword) params.set("keyword", keyword);
  if (recurring !== "") params.set("recurring", recurring);
  let txs;
  try {
    txs = await api(`/api/transactions?${params.toString()}`);
  } catch (e) {
    txs = [];
  }

  const incomeSum = txs.filter(t => t.type === "income").reduce((s, t) => s + t.amount, 0);
  const expenseSum = txs.filter(t => t.type === "expense").reduce((s, t) => s + t.amount, 0);
  document.getElementById("ledger-income").textContent = `收入 ¥${incomeSum.toLocaleString()}`;
  document.getElementById("ledger-expense").textContent = `支出 ¥${expenseSum.toLocaleString()}`;

  // category summary header
  const catSummary = document.getElementById("ledger-cat-summary");
  if (category && txs.length > 0) {
    const catIncome = txs.filter(t => t.type === "income").reduce((s, t) => s + t.amount, 0);
    const catExpense = txs.filter(t => t.type === "expense").reduce((s, t) => s + t.amount, 0);
    catSummary.style.display = "";
    catSummary.innerHTML = `<strong>${category}</strong> — 共 ${txs.length} 条
      ${catIncome > 0 ? ` <span class="cat-sum-income">收入 ¥${catIncome.toLocaleString()}</span>` : ""}
      ${catExpense > 0 ? ` <span class="cat-sum-expense">支出 ¥${catExpense.toLocaleString()}</span>` : ""}
      ${catIncome > 0 && catExpense > 0 ? ` <span> | 净额 ¥${(catIncome - catExpense).toLocaleString()}</span>` : ""}
    `;
  } else if (category && txs.length === 0) {
    catSummary.style.display = "";
    catSummary.innerHTML = `<strong>${category}</strong> — 暂无记录`;
  } else {
    catSummary.style.display = "none";
  }

  const tbody = document.getElementById("ledger-txs");
  if (!txs.length) {
    const hint = category ? `"${category}" 分类暂无记录` : "暂无记录，开始记一笔吧";
    tbody.innerHTML = `<tr><td colspan="6" style="color:var(--text-secondary);padding:24px;text-align:center">${hint}</td></tr>`;
  } else {
    tbody.innerHTML = txs.map(t => `
      <tr>
        <td>${t.date}</td>
        <td>${t.type === "expense" ? "支出" : "收入"}</td>
        <td>${t.category}${t.type === "expense" && t.recurring === 0 ? ' <span class="tag-onetime">一次性</span>' : ''}</td>
        <td class="${t.type === 'expense' ? 'amount-expense' : 'amount-income'}">¥${t.amount.toLocaleString()}</td>
        <td>${escapeHtml(t.note)}</td>
        <td>
          <button class="btn-sm" onclick="editTx(${t.id})">编辑</button>
          <button class="btn-sm danger" onclick="deleteTx(${t.id})">删除</button>
        </td>
      </tr>
    `).join("");
  }
}

async function handleTxSubmit(e) {
  e.preventDefault();
  const type = document.querySelector(".type-btn.active-expense") ? "expense" : "income";
  const amountStr = document.getElementById("tx-amount").value.trim();
  const category = document.getElementById("tx-category").value;
  const date = document.getElementById("tx-date").value;
  const note = document.getElementById("tx-note").value.trim();

  if (!amountStr) return toast("请输入金额");
  const amount = parseFloat(amountStr);
  if (isNaN(amount) || amount <= 0) return toast("金额必须大于 0");
  if (amount > 99999999) return toast("金额超出范围");
  if (!category) return toast("请选择分类");
  if (!date) return toast("请选择日期");

  const recurring = type === "expense" ? (document.getElementById("tx-recurring").checked ? 1 : 0) : 1;
  const body = { type, amount, category, note, date, recurring };

  try {
    if (editingTxId) {
      await api(`/api/transactions/${editingTxId}`, { method: "PUT", body: JSON.stringify(body) });
      toast("已更新");
    } else {
      await api("/api/transactions", { method: "POST", body: JSON.stringify(body) });
      toast("已添加");
    }
    resetTxForm();
    loadLedger();
  } catch (e) {
    // error already toasted by api()
  }
}

function editTx(id) {
  // fetch all and find
  api(`/api/transactions`).then(txs => {
    const t = txs.find(tx => tx.id === id);
    if (!t) return;
    editingTxId = id;
    document.getElementById("tx-id").value = id;
    document.getElementById("tx-amount").value = t.amount;
    document.getElementById("tx-date").value = t.date;
    document.getElementById("tx-note").value = t.note;
    document.getElementById("tx-recurring").checked = t.recurring === 1;
    setTxType(t.type);
    setTimeout(() => { document.getElementById("tx-category").value = t.category; }, 0);
    document.getElementById("form-title").textContent = "编辑记录";
    document.getElementById("btn-cancel").style.display = "";
    document.querySelector(".ledger-form-box").scrollIntoView();
  });
}

function resetTxForm() {
  editingTxId = null;
  document.getElementById("tx-id").value = "";
  document.getElementById("tx-form").reset();
  document.getElementById("tx-date").value = new Date().toISOString().slice(0, 10);
  document.getElementById("tx-recurring").checked = true;
  document.getElementById("form-title").textContent = "添加记录";
  document.getElementById("btn-cancel").style.display = "none";
  setTxType("expense");
}

async function deleteTx(id) {
  if (!confirm("确定删除这条记录吗？")) return;
  try {
    await api(`/api/transactions/${id}`, { method: "DELETE" });
    toast("已删除");
    loadLedger();
  } catch (e) { /* already toasted */ }
}

// ===== Budget =====
async function loadBudget() {
  try { var budgets = await api(`/api/budgets?month=${currentMonth}`); } catch (e) { return; }
  try { var summary = await api(`/api/summary?month=${currentMonth}`); } catch (e) { return; }
  try { var cats = await api("/api/categories"); } catch (e) { return; }

  const spentMap = {};
  summary.expense_by_category.forEach(e => { spentMap[e.category] = e.total; });

  const budgetMap = {};
  budgets.forEach(b => { budgetMap[b.category] = b.amount; });

  // Show all expense categories + any with spending or budget
  const allCats = [...new Set([...cats.expense, ...Object.keys(spentMap), ...Object.keys(budgetMap)])].sort();

  // Summary bar
  const totalBudget = Object.values(budgetMap).reduce((s, v) => s + v, 0);
  const totalSpent = summary.expense;
  const remaining = totalBudget - totalSpent;
  const summaryBar = document.getElementById("budget-summary-bar");
  if (totalBudget > 0) {
    summaryBar.innerHTML = `
      <div class="budget-summary-item"><div class="bs-val">¥${totalBudget.toLocaleString()}</div><div class="bs-label">总预算</div></div>
      <div class="budget-summary-item"><div class="bs-val">¥${totalSpent.toLocaleString()}</div><div class="bs-label">已支出</div></div>
      <div class="budget-summary-item"><div class="bs-val ${remaining >= 0 ? 'good' : 'over'}">¥${remaining.toLocaleString()}</div><div class="bs-label">${remaining >= 0 ? '剩余' : '超支'}</div></div>
      <div class="budget-summary-item"><div class="bs-val">${Object.values(budgetMap).filter(v => v > 0).length}</div><div class="bs-label">已设预算分类</div></div>
    `;
  } else {
    summaryBar.innerHTML = '<div class="budget-summary-item" style="flex:1;text-align:left"><div class="bs-label">尚未设置预算，点击分类右侧的「设置」开始规划</div></div>';
  }

  // Build rows sorted by status
  const rows = allCats.map(cat => {
    const spent = spentMap[cat] || 0;
    const budget = budgetMap[cat] || 0;
    let status = "ok";
    if (budget > 0 && spent > budget) status = "over";
    else if (budget > 0 && spent / budget > 0.8) status = "warn";
    return { cat, spent, budget, status };
  });
  rows.sort((a, b) => {
    const order = { over: 0, warn: 1, ok: 2 };
    return (order[a.status] - order[b.status]) || a.cat.localeCompare(b.cat);
  });

  const today = new Date().getDate();
  const d = new Date(currentMonth + "-01");
  const daysInMonth = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();

  const container = document.getElementById("budget-list");
  container.innerHTML = rows.map(({ cat, spent, budget, status }) => {
    const pct = budget > 0 ? Math.min((spent / budget) * 100, 100) : 0;
    const cls = status === "over" ? "over" : status === "warn" ? "warn" : "ok";
    const remain = budget - spent;
    const dailyBudget = budget > 0 ? (budget / daysInMonth) : 0;
    const expectedByNow = dailyBudget * today;
    const aheadOfPace = budget > 0 && spent > expectedByNow;

    let remainHtml = "";
    if (budget > 0 && status === "over") {
      remainHtml = `<div style="color:var(--expense)">超支 ¥${Math.abs(remain).toLocaleString()}</div>`;
    } else if (budget > 0) {
      remainHtml = `<div style="color:var(--success)">剩余 ¥${remain.toLocaleString()}</div>`;
      if (aheadOfPace && status === "warn") {
        remainHtml += `<div style="color:var(--warning);font-size:11px">支出快于时间进度</div>`;
      }
    }

    return `
      <div class="budget-row status-${status}">
        <span class="budget-cat">${cat}</span>
        <div>
          <div class="budget-bar-bg"><div class="budget-bar-fill ${cls}" style="width:${pct}%"></div></div>
        </div>
        <div class="budget-info">
          <div class="bi-spent">已花 ¥${spent.toLocaleString()}</div>
          ${budget > 0 ? `<div class="bi-budget">预算 ¥${budget.toLocaleString()} (${Math.round(pct)}%)</div>` + remainHtml : '<div class="bi-budget" style="color:var(--text-secondary)">未设预算</div>'}
        </div>
        <div class="budget-edit-wrap">
          <button class="budget-edit-btn" onclick="showBudgetInput(this, '${cat.replace(/'/g, "\\'")}', ${budget})">${budget > 0 ? '修改' : '设置'}</button>
        </div>
      </div>
    `;
  }).join("");
}

function showBudgetInput(btn, cat, current) {
  const wrap = btn.parentElement;
  btn.style.display = "none";
  const div = document.createElement("span");
  div.className = "budget-edit-inline";
  div.style.display = "inline-flex";
  div.style.gap = "6px";
  div.innerHTML = `<input type="number" value="${current || ''}" placeholder="预算金额" step="0.01" min="0" />`;
  const saveBtn = document.createElement("button");
  saveBtn.className = "btn-primary";
  saveBtn.textContent = "保存";
  saveBtn.onclick = async () => {
    const val = parseFloat(div.querySelector("input").value);
    if (isNaN(val) || val < 0) { toast("请输入有效金额"); return; }
    try {
      await api("/api/budgets", { method: "POST", body: JSON.stringify({ month: currentMonth, category: cat, amount: val }) });
      toast("预算已保存");
      loadBudget();
    } catch (e) { /* already toasted */ }
  };
  div.appendChild(saveBtn);
  const cancelBtn = document.createElement("button");
  cancelBtn.className = "btn-secondary";
  cancelBtn.textContent = "取消";
  cancelBtn.style.fontSize = "12px";
  cancelBtn.style.padding = "4px 8px";
  cancelBtn.onclick = () => loadBudget();
  div.appendChild(cancelBtn);
  wrap.appendChild(div);
}

async function copyBudget() {
  const d = new Date(currentMonth + "-01");
  d.setMonth(d.getMonth() - 1);
  const prevMonth = d.toISOString().slice(0, 7);
  try {
    await api("/api/budgets/copy", {
      method: "POST",
      body: JSON.stringify({ from_month: prevMonth, to_month: currentMonth }),
    });
    toast(`已从 ${prevMonth} 复制预算`);
    loadBudget();
  } catch (e) { /* already toasted */ }
}

// ===== Advice =====
async function loadAdvice() {
  try { var data = await api(`/api/advice?month=${currentMonth}`); } catch (e) { return; }
  const r = data.rule_503020;

  // Health score
  const scoreEl = document.getElementById("health-score");
  scoreEl.textContent = data.health_score;
  scoreEl.className = "health-score " + (data.health_score >= 70 ? "good" : data.health_score >= 40 ? "ok" : "bad");
  let msgHtml = '';
  if (data.health_score >= 70) {
    msgHtml = '财务状况良好。你正在有效控制支出并积极储蓄。';
  } else if (data.health_score >= 40) {
    msgHtml = '财务状况一般。建议关注非必要支出，尝试将储蓄率提升到 20%。';
  } else {
    msgHtml = '财务状况需要关注。建议立即审视开支，优先建立紧急备用金。';
  }
  if (data.savings_rate > 0) msgHtml += `<br>当月储蓄率 <strong>${data.savings_rate}%</strong>`;
  const gs = data.goals_summary;
  if (gs && gs.total_goal_savings > 0) {
    const goalTargetSum = gs.goals.reduce((s, g) => s + g.target_amount, 0);
    const goalPct = goalTargetSum > 0 ? Math.round(gs.total_goal_savings / goalTargetSum * 100) : 0;
    msgHtml += `<br>储蓄目标总进度 <strong>¥${gs.total_goal_savings.toLocaleString()}</strong> / ¥${goalTargetSum.toLocaleString()} (${goalPct}%)`;
  }
  document.getElementById("health-msg").innerHTML = msgHtml;

  // 50/30/20 — bars scaled to target (100% = exactly at target)
  const income = r.needs_actual + r.wants_actual + r.savings_actual;
  function renderTriple(id, actual, target, goodWhenBelow) {
    const bar = document.getElementById("bar-" + id);
    const nums = document.getElementById("num-" + id);
    const diag = document.getElementById("diag-" + id);
    // bar width relative to target, capped at 150% for display
    const pctOfTarget = target > 0 ? Math.min((actual / target) * 100, 150) : 0;
    bar.style.width = pctOfTarget + "%";
    const isOver = goodWhenBelow ? actual > target : actual < target;
    bar.classList.toggle("over", isOver);
    if (target > 0) {
      nums.innerHTML = `实际 <strong>¥${actual.toLocaleString()}</strong> / 目标 ¥${target.toLocaleString()} <span style="font-size:12px;color:${isOver ? 'var(--expense)' : 'var(--success)'}">(${(actual/target*100).toFixed(0)}%)</span>`;
      diag.innerHTML = isOver
        ? (goodWhenBelow ? '超出目标，建议控制' : '低于目标，需增加储蓄')
        : (goodWhenBelow ? '控制在目标范围内' : '已达到储蓄目标');
      diag.style.color = isOver ? "var(--expense)" : "var(--success)";
    } else {
      nums.innerHTML = `实际 <strong>¥${actual.toLocaleString()}</strong>`;
      diag.innerHTML = income > 0 ? "本月没有收入参考" : "";
    }
  }
  renderTriple("needs", r.needs_actual, r.needs_target, true);
  renderTriple("wants", r.wants_actual, r.wants_target, true);
  renderTriple("savings", r.savings_actual, r.savings_target, false);
  // 联动储蓄目标：当月储蓄低但目标存款有积累时展示
  const gsSavings = data.goals_summary;
  if (gsSavings && gsSavings.total_goal_savings > 0 && r.savings_actual <= 0) {
    document.getElementById("diag-savings").innerHTML += `<br><span style="font-size:11px;color:var(--text-secondary)">（目标存款已累计 ¥${gsSavings.total_goal_savings.toLocaleString()}）</span>`;
  }

  // Load goals first (emergency fund card needs goal's current_amount)
  const efGoalName = "紧急备用金 (12个月)";
  let goals = await api("/api/goals");
  const efGoal = goals.find(g => g.name === efGoalName);
  if (efGoal) {
    if (Math.abs(efGoal.target_amount - data.emergency_fund_12m) > 100) {
      await api(`/api/goals/${efGoal.id}`, { method: "PUT", body: JSON.stringify({ target_amount: data.emergency_fund_12m }) });
    }
  } else {
    await api("/api/goals", { method: "POST", body: JSON.stringify({ name: efGoalName, target_amount: data.emergency_fund_12m }) });
  }
  goals = await api("/api/goals");
  const efGoalFinal = goals.find(g => g.name === efGoalName);

  // Emergency fund — use goal's current_amount from backend
  const efTarget = data.emergency_fund_12m;
  const efCurrent = data.ef_current;
  document.getElementById("avg-expense").textContent = `¥${data.monthly_avg_expense.toLocaleString()}`;
  document.getElementById("emergency-fund").textContent = `¥${efTarget.toLocaleString()}`;
  document.getElementById("ef-current-savings").textContent = `¥${efCurrent.toLocaleString()}`;
  const monthsCovered = data.monthly_avg_expense > 0 ? (efCurrent / data.monthly_avg_expense).toFixed(1) : 0;
  document.getElementById("ef-months-covered").textContent = monthsCovered;
  const efPct = efTarget > 0 ? Math.min((efCurrent / efTarget) * 100, 100) : 0;
  document.getElementById("ef-bar").style.width = efPct + "%";
  document.getElementById("ef-bar-label").textContent = Math.round(efPct) + "%";

  // Savings rate trend chart
  const trend = data.savings_trend;
  const sctx = document.getElementById("savingsRateChart").getContext("2d");
  if (window._srChart) window._srChart.destroy();
  window._srChart = new Chart(sctx, {
    type: "line",
    data: {
      labels: trend.map(t => t.month),
      datasets: [{
        data: trend.map(t => t.savings_rate),
        borderColor: "#34d399",
        backgroundColor: "rgba(52,211,153,0.1)",
        fill: true,
        tension: 0.3,
        pointRadius: 4,
        pointBackgroundColor: "#34d399",
      }],
    },
    options: {
      responsive: true,
      plugins: { legend: { display: false } },
      scales: {
        x: { ticks: { color: "#8b8fa3" }, grid: { color: "#2a2d3a" } },
        y: { ticks: { color: "#8b8fa3", callback: v => v + "%" }, grid: { color: "#2a2d3a" } },
      },
    },
  });

  // Render goals list (emergency fund at top)
  goals.sort((a, b) => {
    if (a.name === efGoalName) return -1;
    if (b.name === efGoalName) return 1;
    return a.id - b.id;
  });
  renderGoals(goals, efGoalName);
}

function renderGoals(goals, efGoalName) {
  const container = document.getElementById("goal-list");
  if (!goals.length) {
    container.innerHTML = '<p style="color:var(--text-secondary)">暂无储蓄目标</p>';
    return;
  }
  container.innerHTML = goals.map(g => {
    const isEf = g.name === (efGoalName || "紧急备用金 (12个月)");
    const pct = g.target_amount > 0 ? Math.min((g.current_amount / g.target_amount) * 100, 100) : 0;
    return `
      <div class="goal-item${isEf ? ' goal-priority' : ''}">
        <div class="goal-info">
          <div class="goal-name">${isEf ? '🔴 ' : ''}${escapeHtml(g.name)}${isEf ? ' <span style="font-size:11px;background:var(--danger);color:#fff;padding:2px 6px;border-radius:4px">第一优先</span>' : ''}</div>
          <div class="goal-progress">¥${g.current_amount.toLocaleString()} / ¥${g.target_amount.toLocaleString()} (${Math.round(pct)}%)</div>
          <div class="goal-bar"><div class="goal-bar-fill" style="width:${pct}%"></div></div>
        </div>
        <input type="number" class="goal-input" placeholder="更新金额" step="0.01" onchange="updateGoal(${g.id}, this.value)" />
        <button class="btn-sm danger" onclick="deleteGoal(${g.id})" ${isEf ? 'style="visibility:hidden"' : ''}>删除</button>
      </div>
    `;
  }).join("");
}

async function handleGoalSubmit(e) {
  e.preventDefault();
  const name = document.getElementById("goal-name").value.trim();
  const target = parseFloat(document.getElementById("goal-target").value);
  if (!name || !target || target <= 0) return toast("请填写有效的目标名称和金额");
  await api("/api/goals", { method: "POST", body: JSON.stringify({ name, target_amount: target }) });
  document.getElementById("goal-form").reset();
  toast("目标已添加");
  loadAdvice();
}

async function updateGoal(id, val) {
  const amount = parseFloat(val);
  if (isNaN(amount) || amount < 0) return;
  await api(`/api/goals/${id}`, { method: "PUT", body: JSON.stringify({ current_amount: amount }) });
  toast("已更新");
  loadAdvice();
}

async function deleteGoal(id) {
  if (!confirm("删除这个目标吗？")) return;
  await api(`/api/goals/${id}`, { method: "DELETE" });
  toast("已删除");
  loadAdvice();
}

// ===== templates =====
async function loadTemplates() {
  const tmpls = await api("/api/templates");
  const container = document.getElementById("template-list");
  if (!tmpls.length) {
    container.innerHTML = '<span style="color:var(--text-secondary);font-size:12px">暂无模板，添加记录时点击"存为模板"</span>';
    return;
  }
  container.innerHTML = tmpls.map(t => `
    <span class="tmpl-chip" onclick="applyTemplate(${t.id})" title="${escapeHtml(t.note)}">
      ${escapeHtml(t.label)} ${t.type==='expense'?'-':'+'}¥${t.amount}
      <span class="tmpl-del" onclick="event.stopPropagation();deleteTemplate(${t.id})">×</span>
    </span>
  `).join("");
}

async function saveAsTemplate() {
  const type = document.querySelector(".type-btn.active-expense") ? "expense" : "income";
  const amount = parseFloat(document.getElementById("tx-amount").value);
  const category = document.getElementById("tx-category").value;
  const note = document.getElementById("tx-note").value;
  if (!amount || !category) return toast("请先填写金额和分类");
  const label = prompt("给模板起个名：", category + (note ? "-" + note : ""));
  if (!label) return;
  await api("/api/templates", { method: "POST", body: JSON.stringify({ type, amount, category, note, label }) });
  toast("模板已保存");
  loadTemplates();
}

function applyTemplate(id) {
  api("/api/templates").then(tmpls => {
    const t = tmpls.find(x => x.id === id);
    if (!t) return;
    document.getElementById("tx-amount").value = t.amount;
    document.getElementById("tx-category").value = t.category;
    document.getElementById("tx-note").value = t.note;
    setTxType(t.type);
  });
}

async function deleteTemplate(id) {
  await api(`/api/templates/${id}`, { method: "DELETE" });
  toast("模板已删除");
  loadTemplates();
}

// ===== cross-tab navigation =====
function navigateToLedger(category, recurring) {
  // 先设筛选条件，再切换 tab，避免 loadLedger 被调用两次导致乱序
  document.getElementById("filter-type").value = "";
  document.getElementById("filter-keyword").value = "";
  document.getElementById("filter-category").value = category || "";
  document.getElementById("filter-recurring").value = recurring !== undefined ? recurring : "";
  switchTab("ledger");
}

// ===== utils =====
function escapeHtml(str) {
  if (!str) return "";
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

function debounce(fn, ms) {
  let timer;
  return (...args) => { clearTimeout(timer); timer = setTimeout(() => fn(...args), ms); };
}
