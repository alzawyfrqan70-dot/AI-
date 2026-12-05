"""واجهة Streamlit:  streamlit run app.py"""
import json, os, sys
import joblib, streamlit as st

# إذا شغّلته بزر ▶ في VS Code (python app.py) نعيد تشغيله عبر Streamlit حتى تطلع الواجهة
if __name__ == "__main__":
    from streamlit import runtime
    if not runtime.exists():
        from streamlit.web import cli as stcli
        sys.argv = ["streamlit", "run", os.path.abspath(__file__)]
        sys.exit(stcli.main())

ROOT = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(ROOT, "src"))
from data import load_monthly, load_daily_cached, download_daily
from features import make_features, with_spot
from gold import evaluate_deal

st.set_page_config(page_title="مقيّم صفقات الذهب", page_icon="🪙")
st.title("🪙 هل صفقة الذهب رابحة أم خاسرة؟")

@st.cache_resource
def load_models():
    """يحمّل الموديل المحفوظ. إذا ما انقرأ (مثلاً نسخة مكتبة مختلفة على السيرفر)
    يدرّبه من جديد على البيانات الشهرية المرفقة — ثواني فقط."""
    try:
        b = joblib.load(os.path.join(ROOT, "models", "gold_models.joblib"))
        m = json.load(open(os.path.join(ROOT, "models", "metrics.json")))
        return b, m
    except Exception:
        from train import train
        return train(load_monthly(), "monthly")


bundle, metrics = load_models()
freq = bundle.get("freq", "monthly")


def get_price():
    if freq == "daily":
        s = load_daily_cached()
        if s is not None:
            return s
        st.warning("الموديل يومي لكن ملف data/gold_daily.csv غير موجود — شغّل train.py")
        st.stop()
    return load_monthly()


price = get_price()

with st.sidebar:
    st.header("سعر السوق")
    if freq == "daily" and st.button("🔄 تحديث الأسعار من Yahoo"):
        s = download_daily()
        st.success("تم التحديث") if s is not None else st.error("فشل التحميل")
        if s is not None:
            price = s
    st.caption(f"آخر سعر في البيانات: {price.index[-1].date()} = ${price.iloc[-1]:,.0f}")
    spot = st.number_input("سعر الأونصة العالمي الآن ($)", value=float(price.iloc[-1]),
                           step=10.0, help="غيّره للسعر الحالي — الموديل يتنبأ منه")
    mithqal_g = st.number_input("وزن المثقال (غرام)", value=5.0, step=0.25,
                                help="العراقي 5 — الخليجي 4.25")
    sell_disc = st.slider("خصم البيع عن السعر العالمي %", 0.0, 10.0, 2.0) / 100

c1, c2 = st.columns(2)
unit = c1.radio("وحدة الوزن", ["gram", "mithqal"],
                format_func=lambda x: "غرام" if x == "gram" else "مثقال")
weight = c2.number_input("الوزن", min_value=0.01, value=10.0)
karat = c1.selectbox("العيار", [24, 22, 21, 18, 14], index=2)
paid = c2.number_input("المبلغ الذي ستدفعه ($)", min_value=1.0, value=1100.0)

gap = spot / float(price.iloc[-1]) - 1
if abs(gap) > 0.10:
    st.warning(f"السعر اللي أدخلته يختلف {gap*100:+.0f}% عن آخر سعر في البيانات "
               f"({price.index[-1].date()}). حدّث البيانات حتى يكون التوقع منطقياً.")

reliable = metrics.get("clf_beats_baseline", False)
if st.button("قيّم الصفقة"):
    X = make_features(with_spot(price, spot), freq).iloc[[-1]][bundle["cols"]]
    prob_up = float(bundle["clf"].predict_proba(X)[0, 1])
    pred_ret = float(bundle["reg"].predict(X)[0])
    r = evaluate_deal(paid, weight, unit, karat, spot, pred_ret, prob_up,
                      sell_disc, mithqal_g)
    (st.success if r["verdict"] == "رابحة" else st.error)(f"الصفقة متوقع أن تكون: {r['verdict']}")
    if not reliable:
        st.warning("تنبيه: هذا الموديل لم يتفوق على التخمين البسيط في الاختبار — "
                   "اعتمد على المصنعية والقيمة العادلة أكثر من الحكم.")
    a, b, c = st.columns(3)
    a.metric("الذهب الصافي (غرام)", f"{r['pure_grams']:.2f}")
    b.metric("القيمة العادلة الآن", f"${r['fair_now']:,.0f}")
    c.metric("المصنعية/العلاوة", f"{r['premium']*100:.1f}%")
    a.metric(f"قيمتها بعد {bundle['horizon_months']} أشهر", f"${r['future_value']:,.0f}")
    b.metric("الربح المتوقع", f"${r['profit']:,.0f}", f"{r['profit_pct']*100:.1f}%")
    c.metric("احتمال ارتفاع السعر", f"{prob_up*100:.0f}%")

with st.expander("⚠️ كم الموديل دقيق فعلاً؟"):
    st.write(f"البيانات: {'يومية' if freq == 'daily' else 'شهرية'} — "
             f"الاختبار على الفترة {metrics['test_from']} → {metrics['test_to']}")
    st.json({"دقة التخمين الدائم": round(metrics["clf_baseline_acc"], 3),
             "دقة LogReg": round(metrics["clf_logreg"]["acc"], 3),
             "دقة RandomForest": round(metrics["clf_rf"]["acc"], 3),
             "يتفوق على التخمين؟": reliable})
    st.caption("مشروع تعليمي وليس نصيحة استثمارية.")

st.line_chart(price[-(5 * 252 if freq == 'daily' else 240):])
