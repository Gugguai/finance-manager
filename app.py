from flask import Flask, render_template, request, jsonify
from db import (
    init_db,
    add_transaction,
    get_transactions,
    update_transaction,
    delete_transaction,
    get_budgets,
    set_budget,
    copy_budgets,
    get_month_summary,
    get_prev_month_balance,
    get_total_savings,
    get_month_over_month,
    get_net_worth_trend,
    get_advice,
    get_goals,
    add_goal,
    update_goal_amount,
    delete_goal,
    get_templates,
    add_template,
    delete_template,
    EXPENSE_CATEGORIES,
    INCOME_CATEGORIES,
)

app = Flask(__name__)


@app.route("/")
def index():
    return render_template("index.html")


# ---------- transactions ----------

@app.route("/api/transactions", methods=["GET"])
def api_get_transactions():
    month = request.args.get("month")
    tx_type = request.args.get("type")
    category = request.args.get("category")
    keyword = request.args.get("keyword")
    recurring = request.args.get("recurring")
    return jsonify(get_transactions(month=month, tx_type=tx_type, category=category, keyword=keyword, recurring=recurring))


@app.route("/api/transactions", methods=["POST"])
def api_add_transaction():
    data = request.get_json()
    if not data or "type" not in data or "amount" not in data or "category" not in data or "date" not in data:
        return jsonify({"error": "缺少必填字段"}), 400
    if data["type"] not in ("income", "expense"):
        return jsonify({"error": "类型无效"}), 400
    if not isinstance(data["amount"], (int, float)) or data["amount"] <= 0:
        return jsonify({"error": "金额无效"}), 400
    if not data["category"] or not data["date"]:
        return jsonify({"error": "分类或日期不能为空"}), 400
    add_transaction(data["type"], data["amount"], data["category"], data.get("note", ""), data["date"], data.get("recurring", 1))
    return jsonify({"ok": True})


@app.route("/api/transactions/<int:tx_id>", methods=["PUT"])
def api_update_transaction(tx_id):
    data = request.get_json()
    update_transaction(tx_id, **data)
    return jsonify({"ok": True})


@app.route("/api/transactions/<int:tx_id>", methods=["DELETE"])
def api_delete_transaction(tx_id):
    delete_transaction(tx_id)
    return jsonify({"ok": True})


# ---------- budgets ----------

@app.route("/api/budgets", methods=["GET"])
def api_get_budgets():
    month = request.args.get("month", "")
    return jsonify(get_budgets(month))


@app.route("/api/budgets", methods=["POST"])
def api_set_budget():
    data = request.get_json()
    set_budget(data["month"], data["category"], data["amount"])
    return jsonify({"ok": True})


@app.route("/api/budgets/copy", methods=["POST"])
def api_copy_budgets():
    data = request.get_json()
    copy_budgets(data["from_month"], data["to_month"])
    return jsonify({"ok": True})


# ---------- summary ----------

@app.route("/api/summary")
def api_summary():
    month = request.args.get("month", "")
    return jsonify(get_month_summary(month))


@app.route("/api/advice")
def api_advice():
    month = request.args.get("month", "")
    return jsonify(get_advice(month))


@app.route("/api/total-savings")
def api_total_savings():
    month = request.args.get("month", "")
    prev_balance = get_prev_month_balance(month)
    total = get_total_savings()
    return jsonify({
        "total_savings": total,
        "prev_month_balance": prev_balance,
    })


@app.route("/api/month-over-month")
def api_month_over_month():
    month = request.args.get("month", "")
    return jsonify(get_month_over_month(month))


@app.route("/api/net-worth-trend")
def api_net_worth_trend():
    return jsonify(get_net_worth_trend())


# ---------- templates ----------

@app.route("/api/templates", methods=["GET"])
def api_get_templates():
    return jsonify(get_templates())


@app.route("/api/templates", methods=["POST"])
def api_add_template():
    data = request.get_json()
    add_template(data["type"], data["amount"], data["category"], data.get("note", ""), data["label"])
    return jsonify({"ok": True})


@app.route("/api/templates/<int:tmpl_id>", methods=["DELETE"])
def api_delete_template(tmpl_id):
    delete_template(tmpl_id)
    return jsonify({"ok": True})


# ---------- goals ----------

@app.route("/api/goals", methods=["GET"])
def api_get_goals():
    return jsonify(get_goals())


@app.route("/api/goals", methods=["POST"])
def api_add_goal():
    data = request.get_json()
    add_goal(data["name"], data["target_amount"])
    return jsonify({"ok": True})


@app.route("/api/goals/<int:goal_id>", methods=["PUT"])
def api_update_goal(goal_id):
    data = request.get_json()
    update_goal_amount(goal_id,
        current_amount=data.get("current_amount"),
        target_amount=data.get("target_amount"))
    return jsonify({"ok": True})


@app.route("/api/goals/<int:goal_id>", methods=["DELETE"])
def api_delete_goal(goal_id):
    delete_goal(goal_id)
    return jsonify({"ok": True})


# ---------- categories ----------

@app.route("/api/categories")
def api_categories():
    return jsonify({"expense": EXPENSE_CATEGORIES, "income": INCOME_CATEGORIES})


if __name__ == "__main__":
    init_db()
    app.run(debug=True, host="127.0.0.1", port=5000)
