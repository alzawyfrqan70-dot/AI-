import os, sys, math
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "src"))
import joblib, numpy as np
from gold import to_grams, pure_grams, fair_value, evaluate_deal, OUNCE_G
from data import load_monthly
from features import make_features, dataset

def test_units():
    assert to_grams(1, "mithqal") == 5.0
    assert to_grams(2, "mithqal", 4.25) == 8.5
    assert to_grams(7, "gram") == 7.0

def test_karat():
    assert pure_grams(10, 24) == 10
    assert math.isclose(pure_grams(10, 21), 8.75)
    assert math.isclose(pure_grams(10, 18), 7.5)

def test_fair_value_market_math():
    # 24k 31.1035 g = exactly one ounce -> equals spot
    assert math.isclose(fair_value(OUNCE_G, 3609.30), 3609.30)
    # Kitco quote: $3609.30/oz = $116.04/g
    assert abs(fair_value(1, 3609.30) - 116.04) < 0.01

def test_deal_verdicts():
    spot = 3609.30
    fair = fair_value(pure_grams(10, 21), spot)
    up = evaluate_deal(fair * 1.02, 10, "gram", 21, spot, 0.06, 0.6, 0.02)
    assert up["verdict"] == "رابحة" and up["profit"] > 0
    dn = evaluate_deal(fair * 1.10, 10, "gram", 21, spot, -0.03, 0.4, 0.02)
    assert dn["verdict"] == "خاسرة"
    # price up but paid huge markup -> loss
    bad = evaluate_deal(fair * 1.30, 10, "gram", 21, spot, 0.02, 0.7, 0.02)
    assert bad["verdict"] == "خاسرة"
    # mithqal == 5 grams
    a = evaluate_deal(1000, 1, "mithqal", 21, spot, 0, 0.5)
    b = evaluate_deal(1000, 5, "gram", 21, spot, 0, 0.5)
    assert math.isclose(a["fair_now"], b["fair_now"])

def test_data_sane():
    p = load_monthly()
    assert p.index.is_monotonic_increasing and p.notna().all() and (p > 0).all()
    assert p.index[0].year == 1971 and p.index[-1].year == 2026
    assert 3000 < p.iloc[-1] < 6000

def test_no_lookahead():
    p = load_monthly()
    full, cols = dataset(p)
    X1 = make_features(p)
    X2 = make_features(p.iloc[:-30])           # cut the future
    t = X2.index[-1]
    assert np.allclose(X1.loc[t].values, X2.loc[t].values, equal_nan=True)

def test_models_output_ranges():
    b = joblib.load(os.path.join(ROOT, "models", "gold_models.joblib"))
    X = make_features(load_monthly()).dropna()[b["cols"]]
    pr = b["clf"].predict_proba(X)[:, 1]
    assert ((pr >= 0) & (pr <= 1)).all()
    ret = b["reg"].predict(X)
    assert np.isfinite(ret).all() and abs(ret).max() < 0.5
