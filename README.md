# 理财管家 / Finance Manager

个人财务管理全栈应用，帮助追踪收支、规划预算、管理储蓄目标。

A full-stack personal finance tracker — monitor income/expenses, plan budgets, and manage savings goals.

---

## 功能 / Features

- **仪表盘** — 月度收支概览、支出分类饼图、净资产走势、环比对比
- **记账** — 添加/编辑/删除收支记录，支持经常性与一次性支出标记、快捷模板
- **预算** — 按分类设置月度预算，实时进度条与超支预警
- **储蓄建议** — 50/30/20 法则分析、财务健康评分、紧急备用金追踪、储蓄目标管理

---

- **Dashboard** — Monthly overview, expense pie chart, net worth trend, month-over-month comparison
- **Ledger** — Add/edit/delete transactions, recurring vs. one-time expense tags, quick templates
- **Budget** — Category-level monthly budgets, real-time progress bars, overspend alerts
- **Advice** — 50/30/20 rule analysis, financial health score (0–100), emergency fund tracker, savings goals

## 技术栈 / Tech Stack

| 层 | 技术 |
|---|------|
| 后端 | Python 3.12 + Flask |
| 数据库 | SQLite |
| 前端 | Vanilla JS + Chart.js |
| 样式 | 纯 CSS，暗色主题 |

## 快速开始 / Quick Start

```bash
# 安装依赖
pip install flask

# 启动
python app.py
# 访问 http://127.0.0.1:5000
```

## 项目结构 / Project Structure

```
finance-manager/
├── app.py              # Flask 应用入口
├── db.py               # 数据库层（CRUD + 统计）
├── templates/
│   └── index.html      # 页面模板
├── static/
│   ├── app.js           # 前端逻辑
│   ├── style.css        # 样式（暗色主题）
│   ├── chart.umd.min.js # Chart.js
│   └── icon.ico         # 网站图标
└── start.bat            # Windows 启动脚本
```

## 许可 / License

MIT
