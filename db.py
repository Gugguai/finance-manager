import sqlite3
import os
from datetime import datetime

DB_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "finance.db")

EXPENSE_CATEGORIES = ["餐饮", "交通", "住房", "购物", "娱乐", "医疗", "教育", "通讯", "服饰", "添置家用", "租房押金", "其他"]
INCOME_CATEGORIES = ["工资", "奖金", "兼职", "投资", "其他"]


def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA foreign_keys=ON")
    return conn


def init_db():
    conn = get_db()
    conn.executescript("""
        CREATE TABLE IF NOT EXISTS transactions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            type TEXT NOT NULL CHECK(type IN ('income', 'expense')),
            amount REAL NOT NULL CHECK(amount > 0),
            category TEXT NOT NULL,
            note TEXT DEFAULT '',
            date TEXT NOT NULL,
            created_at TEXT NOT NULL,
            recurring INTEGER NOT NULL DEFAULT 1
        );

        CREATE TABLE IF NOT EXISTS budgets (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            month TEXT NOT NULL,
            category TEXT NOT NULL,
            amount REAL NOT NULL CHECK(amount >= 0),
            UNIQUE(month, category)
        );

        CREATE TABLE IF NOT EXISTS savings_goals (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            target_amount REAL NOT NULL CHECK(target_amount > 0),
            current_amount REAL NOT NULL DEFAULT 0
        );

        CREATE INDEX IF NOT EXISTS idx_transactions_date ON transactions(date);
        CREATE INDEX IF NOT EXISTS idx_transactions_type ON transactions(type);
        CREATE TABLE IF NOT EXISTS templates (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            type TEXT NOT NULL CHECK(type IN ('income', 'expense')),
            amount REAL NOT NULL CHECK(amount > 0),
            category TEXT NOT NULL,
            note TEXT DEFAULT '',
            label TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_budgets_month ON budgets(month);
    """)
    # migration: add recurring column if missing
    cols = conn.execute("PRAGMA table_info(transactions)").fetchall()
    col_names = [c["name"] for c in cols]
    if "recurring" not in col_names:
        conn.execute("ALTER TABLE transactions ADD COLUMN recurring INTEGER NOT NULL DEFAULT 1")
    conn.commit()
    conn.close()


# ---------- transactions ----------

def add_transaction(tx_type, amount, category, note, date, recurring=1):
    conn = get_db()
    conn.execute(
        "INSERT INTO transactions (type, amount, category, note, date, created_at, recurring) VALUES (?, ?, ?, ?, ?, ?, ?)",
        (tx_type, amount, category, note, date, datetime.now().isoformat(), recurring),
    )
    conn.commit()
    conn.close()


def get_transactions(month=None, tx_type=None, category=None, keyword=None, recurring=None):
    conn = get_db()
    query = "SELECT * FROM transactions WHERE 1=1"
    params = []
    if month:
        query += " AND strftime('%Y-%m', date) = ?"
        params.append(month)
    if tx_type:
        query += " AND type = ?"
        params.append(tx_type)
    if category:
        query += " AND category = ?"
        params.append(category)
    if keyword:
        query += " AND (note LIKE ? OR category LIKE ?)"
        kw = f"%{keyword}%"
        params.extend([kw, kw])
    if recurring is not None and recurring != "":
        query += " AND recurring = ?"
        params.append(int(recurring))
    query += " ORDER BY date DESC, id DESC"
    rows = conn.execute(query, params).fetchall()
    conn.close()
    return [dict(r) for r in rows]


def update_transaction(tx_id, **kwargs):
    allowed = {"type", "amount", "category", "note", "date", "recurring"}
    updates = {k: v for k, v in kwargs.items() if k in allowed and v is not None}
    if not updates:
        return
    set_clause = ", ".join(f"{k} = ?" for k in updates)
    values = list(updates.values()) + [tx_id]
    conn = get_db()
    conn.execute(f"UPDATE transactions SET {set_clause} WHERE id = ?", values)
    conn.commit()
    conn.close()


def delete_transaction(tx_id):
    conn = get_db()
    conn.execute("DELETE FROM transactions WHERE id = ?", (tx_id,))
    conn.commit()
    conn.close()


# ---------- budgets ----------

def get_budgets(month):
    conn = get_db()
    rows = conn.execute("SELECT * FROM budgets WHERE month = ?", (month,)).fetchall()
    conn.close()
    return [dict(r) for r in rows]


def set_budget(month, category, amount):
    conn = get_db()
    conn.execute(
        "INSERT INTO budgets (month, category, amount) VALUES (?, ?, ?) "
        "ON CONFLICT(month, category) DO UPDATE SET amount = excluded.amount",
        (month, category, amount),
    )
    conn.commit()
    conn.close()


def copy_budgets(from_month, to_month):
    conn = get_db()
    rows = conn.execute("SELECT category, amount FROM budgets WHERE month = ?", (from_month,)).fetchall()
    for r in rows:
        conn.execute(
            "INSERT INTO budgets (month, category, amount) VALUES (?, ?, ?) "
            "ON CONFLICT(month, category) DO UPDATE SET amount = excluded.amount",
            (to_month, r["category"], r["amount"]),
        )
    conn.commit()
    conn.close()


# ---------- summary ----------

def get_month_summary(month):
    conn = get_db()
    income = conn.execute(
        "SELECT COALESCE(SUM(amount), 0) FROM transactions WHERE type='income' AND strftime('%Y-%m', date) = ?",
        (month,),
    ).fetchone()[0]
    expense = conn.execute(
        "SELECT COALESCE(SUM(amount), 0) FROM transactions WHERE type='expense' AND strftime('%Y-%m', date) = ?",
        (month,),
    ).fetchone()[0]
    recurring_expense = conn.execute(
        "SELECT COALESCE(SUM(amount), 0) FROM transactions WHERE type='expense' AND strftime('%Y-%m', date) = ? AND recurring = 1",
        (month,),
    ).fetchone()[0]
    nonrecurring_expense = conn.execute(
        "SELECT COALESCE(SUM(amount), 0) FROM transactions WHERE type='expense' AND strftime('%Y-%m', date) = ? AND recurring = 0",
        (month,),
    ).fetchone()[0]
    expense_by_cat = conn.execute(
        "SELECT category, SUM(amount) as total FROM transactions "
        "WHERE type='expense' AND strftime('%Y-%m', date) = ? GROUP BY category ORDER BY total DESC",
        (month,),
    ).fetchall()
    conn.close()
    return {
        "income": round(income, 2),
        "expense": round(expense, 2),
        "recurring_expense": round(recurring_expense, 2),
        "nonrecurring_expense": round(nonrecurring_expense, 2),
        "balance": round(income - expense, 2),
        "savings_rate": round((income - expense) / income * 100, 1) if income > 0 else 0,
        "expense_by_category": [{"category": r["category"], "total": round(r["total"], 2)} for r in expense_by_cat],
    }


def get_prev_month_balance(month):
    """返回指定月份之前一个月的结余"""
    conn = get_db()
    d = month + "-01"
    # 计算 month 之前所有月份的累计收支，再减去本月之前所有月份的累计
    income_before = conn.execute(
        "SELECT COALESCE(SUM(amount), 0) FROM transactions WHERE type='income' AND date < ?",
        (d,),
    ).fetchone()[0]
    expense_before = conn.execute(
        "SELECT COALESCE(SUM(amount), 0) FROM transactions WHERE type='expense' AND date < ?",
        (d,),
    ).fetchone()[0]
    conn.close()
    return round(income_before - expense_before, 2)


def get_total_savings():
    """从记账开始到现在的累计结余"""
    conn = get_db()
    income = conn.execute(
        "SELECT COALESCE(SUM(amount), 0) FROM transactions WHERE type='income'"
    ).fetchone()[0]
    expense = conn.execute(
        "SELECT COALESCE(SUM(amount), 0) FROM transactions WHERE type='expense'"
    ).fetchone()[0]
    conn.close()
    return round(income - expense, 2)


def get_month_over_month(month):
    """本月 vs 上月对比"""
    current = get_month_summary(month)
    d = month + "-01"
    conn = get_db()
    prev_income = conn.execute(
        "SELECT COALESCE(SUM(amount), 0) FROM transactions WHERE type='income' AND strftime('%Y-%m', date) = ?",
        (prev_month(month),),
    ).fetchone()[0]
    prev_expense = conn.execute(
        "SELECT COALESCE(SUM(amount), 0) FROM transactions WHERE type='expense' AND strftime('%Y-%m', date) = ?",
        (prev_month(month),),
    ).fetchone()[0]
    conn.close()
    prev_balance = round(prev_income - prev_expense, 2)

    def pct_change(curr, prev):
        if prev == 0:
            return 100 if curr > 0 else 0
        return round((curr - prev) / prev * 100, 1)

    return {
        "current": current,
        "prev": {
            "income": round(prev_income, 2),
            "expense": round(prev_expense, 2),
            "balance": prev_balance,
        },
        "changes": {
            "income": pct_change(current["income"], prev_income),
            "expense": pct_change(current["expense"], prev_expense),
            "balance": pct_change(current["balance"], prev_balance),
        },
    }


def prev_month(month):
    y, m = map(int, month.split("-"))
    if m == 1:
        return f"{y-1}-12"
    return f"{y}-{m-1:02d}"


def get_net_worth_trend():
    """返回每个月的收入/支出/结余/累计资产"""
    conn = get_db()
    rows = conn.execute(
        "SELECT strftime('%Y-%m', date) as month, "
        "SUM(CASE WHEN type='income' THEN amount ELSE 0 END) as income, "
        "SUM(CASE WHEN type='expense' THEN amount ELSE 0 END) as expense "
        "FROM transactions GROUP BY month ORDER BY month"
    ).fetchall()
    conn.close()
    cumulative = 0
    trend = []
    for r in rows:
        balance = round(r["income"] - r["expense"], 2)
        cumulative += balance
        trend.append({
            "month": r["month"],
            "income": round(r["income"], 2),
            "expense": round(r["expense"], 2),
            "balance": balance,
            "net_worth": round(cumulative, 2),
        })
    return trend


def get_advice(month):
    summary = get_month_summary(month)
    income = summary["income"]
    expense = summary["expense"]

    # 50/30/20
    needs_target = round(income * 0.5, 2)
    wants_target = round(income * 0.3, 2)
    savings_target = round(income * 0.2, 2)

    # 实际必要支出
    conn = get_db()
    needs_actual = conn.execute(
        "SELECT COALESCE(SUM(amount), 0) FROM transactions "
        "WHERE type='expense' AND strftime('%Y-%m', date) = ? AND category IN ('住房','餐饮','交通','通讯','医疗','添置家用','租房押金')",
        (month,),
    ).fetchone()[0]
    wants_actual = round(expense - needs_actual, 2)
    actual_savings = round(income - expense, 2)

    # 紧急备用金 (12个月平均经常性支出，排除一次性支出)
    avg = conn.execute(
        "SELECT COALESCE(AVG(m), 0) FROM (SELECT SUM(amount) as m FROM transactions WHERE type='expense' AND recurring = 1 GROUP BY strftime('%Y-%m', date) ORDER BY m DESC LIMIT 6)"
    ).fetchone()[0]

    # 总储蓄（从交易计算）
    total_savings = get_total_savings()

    # 所有储蓄目标
    all_goals = conn.execute("SELECT name, current_amount, target_amount FROM savings_goals ORDER BY id").fetchall()
    goals_list = [{"name": g["name"], "current_amount": g["current_amount"], "target_amount": g["target_amount"]} for g in all_goals]

    # 紧急备用金
    ef_goal = next((g for g in all_goals if g["name"] == "紧急备用金 (12个月)"), None)
    ef_current = ef_goal["current_amount"] if ef_goal else total_savings

    # 所有目标的 current_amount 之和作为用户跟踪的总存款
    total_goal_savings = sum(g["current_amount"] for g in all_goals)

    # 非紧急备用金目标的平均完成率
    non_ef_goals = [g for g in all_goals if g["name"] != "紧急备用金 (12个月)"]
    if non_ef_goals:
        non_ef_avg_completion = sum(
            (g["current_amount"] / g["target_amount"] * 100) if g["target_amount"] > 0 else 0
            for g in non_ef_goals
        ) / len(non_ef_goals)
    else:
        non_ef_avg_completion = 0

    # 月度储蓄率历史
    savings_history = conn.execute(
        "SELECT strftime('%Y-%m', date) as month, "
        "SUM(CASE WHEN type='income' THEN amount ELSE 0 END) as inc, "
        "SUM(CASE WHEN type='expense' THEN amount ELSE 0 END) as exp "
        "FROM transactions GROUP BY month ORDER BY month"
    ).fetchall()
    savings_trend = []
    for r in savings_history:
        if r["inc"] > 0:
            rate = round((r["inc"] - r["exp"]) / r["inc"] * 100, 1)
        else:
            rate = 0
        savings_trend.append({"month": r["month"], "savings_rate": rate})

    conn.close()

    # 财务健康评分 (0-100) —— 6维：储蓄率 + 存款保障 + 紧急备用金 + 目标完成度 + 支出结构 + 趋势
    score = 0

    # 1. 当月储蓄率 (0-20 分)
    if income > 0:
        savings_rate = summary["savings_rate"]
        if savings_rate >= 30: score += 20
        elif savings_rate >= 20: score += 16
        elif savings_rate >= 10: score += 10
        elif savings_rate > 0: score += 4
        if savings_rate < -20: score -= 8
        elif savings_rate < 0: score -= 4

    # 2. 总存款保障 (0-20 分) —— 所有储蓄目标的 current_amount 之和相对月收入
    if income > 0 or avg > 0:
        ref = income if income > 0 else avg
        savings_ratio = total_goal_savings / ref if ref > 0 else 0
        if savings_ratio >= 6: score += 20
        elif savings_ratio >= 3: score += 16
        elif savings_ratio >= 1: score += 10
        elif savings_ratio > 0: score += 4
        elif savings_ratio < -1: score -= 8

    # 3. 紧急备用金覆盖率 (0-20 分)
    emergency_target = avg * 12 if avg > 0 else 0
    emergency_ratio = ef_current / emergency_target if emergency_target > 0 else 0
    ef_score = 0
    if emergency_ratio >= 1: ef_score = 20
    elif emergency_ratio >= 0.5: ef_score = 14
    elif emergency_ratio >= 0.25: ef_score = 8
    elif emergency_ratio > 0: ef_score = 3

    # 4. 储蓄目标完成度 (0-15 分) —— 非EF目标的平均完成率
    goal_score = 0
    if non_ef_goals:
        if non_ef_avg_completion >= 80: goal_score = 15
        elif non_ef_avg_completion >= 50: goal_score = 10
        elif non_ef_avg_completion >= 25: goal_score = 5
        elif non_ef_avg_completion > 0: goal_score = 2
        score += goal_score
    else:
        # 没有非EF目标时，EF维度占满35分
        ef_score = 20 if emergency_ratio >= 1 else (14 if emergency_ratio >= 0.5 else (8 if emergency_ratio >= 0.25 else (3 if emergency_ratio > 0 else 0)))
        if ef_score >= 20: ef_score += 15
        elif ef_score > 0: ef_score += 8
    score += ef_score

    # 5. 支出结构 (0-15 分)
    if income > 0:
        needs_pct = needs_actual / income * 100
        if needs_pct <= 45: score += 15
        elif needs_pct <= 55: score += 10
        elif needs_pct <= 65: score += 5
        if needs_pct > 80: score -= 10

    # 6. 储蓄趋势 (0-10 分)
    if len(savings_trend) >= 2:
        recent = savings_trend[-1]["savings_rate"]
        earlier_avg = sum(t["savings_rate"] for t in savings_trend[:-1]) / (len(savings_trend) - 1)
        if recent > earlier_avg + 5: score += 10
        elif recent > earlier_avg: score += 5
        elif recent < earlier_avg - 10: score -= 5

    score = max(0, min(100, score))

    return {
        "rule_503020": {
            "needs_target": needs_target,
            "wants_target": wants_target,
            "savings_target": savings_target,
            "needs_actual": round(needs_actual, 2),
            "wants_actual": wants_actual,
            "savings_actual": round(actual_savings, 2),
        },
        "savings_rate": summary["savings_rate"],
        "emergency_fund_12m": round(avg * 12, 2) if avg else 0,
        "monthly_avg_expense": round(avg, 2) if avg else 0,
        "total_savings": round(total_savings, 2),
        "ef_current": round(ef_current, 2),
        "savings_trend": savings_trend[-6:],
        "health_score": score,
        "months_covered": round(ef_current / avg, 1) if avg > 0 else 0,
        "emergency_target_months": 12,
        "total_goal_savings": round(total_goal_savings, 2),
        "goals_summary": {
            "total_goal_savings": round(total_goal_savings, 2),
            "goal_count": len(all_goals),
            "non_ef_avg_completion": round(non_ef_avg_completion, 1),
            "goals": [{
                "name": g["name"],
                "current_amount": g["current_amount"],
                "target_amount": g["target_amount"],
                "pct": round(g["current_amount"] / g["target_amount"] * 100, 1) if g["target_amount"] > 0 else 0,
            } for g in goals_list],
        },
    }


# ---------- goals ----------

def get_goals():
    conn = get_db()
    rows = conn.execute("SELECT * FROM savings_goals ORDER BY id").fetchall()
    conn.close()
    return [dict(r) for r in rows]


def add_goal(name, target_amount):
    conn = get_db()
    conn.execute("INSERT INTO savings_goals (name, target_amount) VALUES (?, ?)", (name, target_amount))
    conn.commit()
    conn.close()


def update_goal_amount(goal_id, current_amount=None, target_amount=None):
    conn = get_db()
    if current_amount is not None:
        conn.execute("UPDATE savings_goals SET current_amount = ? WHERE id = ?", (current_amount, goal_id))
    if target_amount is not None:
        conn.execute("UPDATE savings_goals SET target_amount = ? WHERE id = ?", (target_amount, goal_id))
    conn.commit()
    conn.close()


def delete_goal(goal_id):
    conn = get_db()
    conn.execute("DELETE FROM savings_goals WHERE id = ?", (goal_id,))
    conn.commit()
    conn.close()


# ---------- templates ----------

def get_templates():
    conn = get_db()
    rows = conn.execute("SELECT * FROM templates ORDER BY id").fetchall()
    conn.close()
    return [dict(r) for r in rows]


def add_template(tmpl_type, amount, category, note, label):
    conn = get_db()
    conn.execute(
        "INSERT INTO templates (type, amount, category, note, label) VALUES (?, ?, ?, ?, ?)",
        (tmpl_type, amount, category, note, label),
    )
    conn.commit()
    conn.close()


def delete_template(tmpl_id):
    conn = get_db()
    conn.execute("DELETE FROM templates WHERE id = ?", (tmpl_id,))
    conn.commit()
    conn.close()
