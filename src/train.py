"""تدريب الموديلين وتقييمهما بتقسيم زمني (آخر 20% من الزمن للاختبار).
الاستخدام:  python train.py            (يحاول ينزّل يومي من Yahoo)
            python train.py --offline  (بدون إنترنت)"""
import json, os, sys
import joblib, numpy as np
from sklearn.ensemble import RandomForestClassifier, RandomForestRegressor
from sklearn.linear_model import LogisticRegression, Ridge
from sklearn.metrics import accuracy_score, mean_absolute_error, roc_auc_score
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from data import load_prices
from features import dataset, horizon_rows, HORIZON_MONTHS

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "models")


def train(price, freq):
    h = horizon_rows(freq)
    full, cols = dataset(price, freq)
    full = full.dropna()
    split = int(len(full) * 0.8)
    # فجوة (embargo) بطول فترة التوقع حتى ما يتسرب المستقبل من التدريب للاختبار
    tr, te = full.iloc[:split - h], full.iloc[split:]
    Xtr, Xte = tr[cols], te[cols]
    leaf = 15 if freq == "monthly" else 200

    res = {"freq": freq, "horizon_months": HORIZON_MONTHS, "horizon_rows": h,
           "data_from": str(price.index[0].date()), "data_to": str(price.index[-1].date()),
           "train_rows": len(tr), "test_rows": len(te),
           "test_from": str(te.index[0].date()), "test_to": str(te.index[-1].date())}

    # ---- Classification: هل يرتفع السعر؟ ----
    # خط أساس صارم: أفضل تخمين ثابت ("دائماً يصعد" أو "دائماً ينزل") على فترة الاختبار.
    # نختار الأقوى عمداً حتى ما يبين الموديل أحسن مما هو.
    up_rate = float(te["up"].mean())
    res["clf_baseline_acc"] = max(up_rate, 1 - up_rate)
    clfs = {
        "logreg": make_pipeline(StandardScaler(), LogisticRegression(C=0.3, max_iter=1000)),
        "rf": RandomForestClassifier(n_estimators=300, min_samples_leaf=leaf,
                                     max_depth=4, random_state=0, n_jobs=-1),
    }
    best_auc = -1
    for n, m in clfs.items():
        m.fit(Xtr, tr["up"])
        p = m.predict_proba(Xte)[:, 1]
        acc, auc = accuracy_score(te["up"], p >= 0.5), roc_auc_score(te["up"], p)
        res[f"clf_{n}"] = {"acc": acc, "auc": auc}
        if auc > best_auc: best, best_auc, res["clf_best"] = m, auc, n

    # ---- Regression: كم يكون العائد؟ ----
    res["reg_baseline_mae"] = mean_absolute_error(
        te["future_return"], np.full(len(te), tr["future_return"].mean()))
    regs = {
        "ridge": make_pipeline(StandardScaler(), Ridge(alpha=50)),
        "rf": RandomForestRegressor(n_estimators=300, min_samples_leaf=leaf,
                                    max_depth=4, random_state=0, n_jobs=-1),
    }
    best_mae = 1e9
    for n, m in regs.items():
        m.fit(Xtr, tr["future_return"])
        mae = mean_absolute_error(te["future_return"], m.predict(Xte))
        res[f"reg_{n}"] = {"mae": mae}
        if mae < best_mae: best_r, best_mae, res["reg_best"] = m, mae, n

    # هل الموديل أحسن من التخمين؟
    res["clf_beats_baseline"] = res[f"clf_{res['clf_best']}"]["acc"] > res["clf_baseline_acc"]
    res["reg_beats_baseline"] = best_mae < res["reg_baseline_mae"]

    # إعادة تدريب الأفضل على كل البيانات قبل الحفظ
    best.fit(full[cols], full["up"]); best_r.fit(full[cols], full["future_return"])
    bundle = {"clf": best, "reg": best_r, "cols": cols, "freq": freq,
              "horizon_months": HORIZON_MONTHS}
    return bundle, res


def main():
    price, freq = load_prices(download="--offline" not in sys.argv)
    print(f"البيانات: {freq} — {len(price)} صف ({price.index[0].date()} → {price.index[-1].date()})")
    bundle, res = train(price, freq)
    os.makedirs(OUT, exist_ok=True)
    joblib.dump(bundle, os.path.join(OUT, "gold_models.joblib"))
    json.dump(res, open(os.path.join(OUT, "metrics.json"), "w"), indent=2, default=float)
    print(json.dumps(res, indent=2, default=float))


if __name__ == "__main__":
    main()
