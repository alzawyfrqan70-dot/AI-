"""واجهة Streamlit:  streamlit run app.py"""
import json, os, sys
import joblib, pandas as pd, streamlit as st

ROOT = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(ROOT, "src"))
from data import load_monthly
from features import make_features
from gold import evaluate_deal, OUNCE_G

st.set_page_config(page_title="مقيّم صفقات الذهب", page_icon="🪙")
st.title("🪙 هل صفقة الذهب رابحة أم خاسرة؟")

bundle = joblib.load(os.path.join(ROOT, "models", "gold_models.joblib"))
metrics = json.load(open(os.path.join(ROOT, "models", "metrics.json")))
price = load_monthly()
latest_spot = float(price.iloc[-1])

with st.sidebar:
    st.header("سعر السوق")
    spot = st.number_input("سعر الأونصة العالمي ($)", value=latest_spot, step=10.0,
                           help="آخر سعر في البيانات المرفقة، غيّره للسعر الحالي")
    mithqal_g = st.number_input("وزن المثقال (غرام)", value=5.0, step=0.25,
                                help="العراقي 5 — الخليجي 4.25")
    sell_disc = st.slider("خصم البيع عن السعر العالمي %", 0.0, 10.0, 2.0) / 100

c1, c2 = st.columns(2)
unit = c1.radio("وحدة الوزن", ["gram", "mithqal"],
                format_func=lambda x: "غرام" if x == "gram" else "مثقال")
weight = c2.number_input("الوزن", min_value=0.01, value=10.0)
karat = c1.selectbox("العيار", [24, 22, 21, 18, 14], index=2)
paid = c2.number_input("المبلغ الذي ستدفعه ($)", min_value=1.0, value=900.0)

if st.button("قيّم الصفقة"):
    X = make_features(price).iloc[[-1]][bundle["cols"]]
    prob_up = float(bundle["clf"].predict_proba(X)[0, 1])
    pred_ret = float(bundle["reg"].predict(X)[0])
    r = evaluate_deal(paid, weight, unit, karat, spot, pred_ret, prob_up,
                      sell_disc, mithqal_g)
    (st.success if r["verdict"] == "رابحة" else st.error)(f"الصفقة متوقع أن تكون: {r['verdict']}")
    a, b, c = st.columns(3)
    a.metric("الذهب الصافي (غرام)", f"{r['pure_grams']:.2f}")
    b.metric("القيمة العادلة الآن", f"${r['fair_now']:.0f}")
    c.metric("المصنعية/العلاوة", f"{r['premium']*100:.1f}%")
    a.metric(f"قيمتها بعد {bundle['horizon']} أشهر", f"${r['future_value']:.0f}")
    b.metric("الربح المتوقع", f"${r['profit']:.0f}", f"{r['profit_pct']*100:.1f}%")
    c.metric("احتمال ارتفاع السعر", f"{prob_up*100:.0f}%")

with st.expander("⚠️ كم الموديل دقيق فعلاً؟"):
    st.write(f"الاختبار على الفترة {metrics['test_from']} → {metrics['test_to']}")
    st.json({"دقة التخمين الدائم 'سيرتفع'": round(metrics["clf_baseline_acc"], 3),
             "دقة LogReg": round(metrics["clf_logreg"]["acc"], 3),
             "دقة RandomForest": round(metrics["clf_rf"]["acc"], 3)})
    st.caption("إذا الموديل ما يتفوق على الخط الأساس فتوقعه ليس أفضل من التخمين. "
               "هذا مشروع تعليمي وليس نصيحة استثمارية.")

st.line_chart(price[-240:])
