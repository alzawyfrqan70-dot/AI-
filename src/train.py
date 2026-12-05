"""تدريب الموديلين وتقييمهما بتقسيم زمني (آخر 20% من الزمن للاختبار)."""
import json, os
import joblib, numpy as np
from sklearn.ensemble import RandomForestClassifier, RandomForestRegressor
from sklearn.linear_model import LogisticRegression, Ridge
from sklearn.metrics import accuracy_score, mean_absolute_error, roc_auc_score
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from data import load_monthly
from features import dataset, HORIZON

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "models")


def main():
    price = load_monthly()
    full, cols = dataset(price, HORIZON)
    full = full.dropna()
    split = int(len(full) * 0.8)                      # تقسيم زمني وليس عشوائي!
    tr, te = full.iloc[:split], full.iloc[split:]
    Xtr, Xte = tr[cols], te[cols]

    res = {"horizon_months": HORIZON, "train_rows": len(tr), "test_rows": len(te),
           "test_from": str(te.index[0].date()), "test_to": str(te.index[-1].date())}

    # ---- Classification: هل يرتفع السعر؟ ----
    base_up = float(tr["up"].mean() >= 0.5)           # خط أساس: توقع دائماً الأكثر شيوعاً
    res["clf_baseline_acc"] = accuracy_score(te["up"], np.full(len(te), base_up))
    clfs = {
        "logreg": make_pipeline(StandardScaler(), LogisticRegression(C=0.3, max_iter=1000)),
        "rf": RandomForestClassifier(n_estimators=300, min_samples_leaf=15,
                                     max_depth=4, random_state=0),
    }
    best, best_auc = None, -1
    for n, m in clfs.items():
        m.fit(Xtr, tr["up"])
        p = m.predict_proba(Xte)[:, 1]
        acc, auc = accuracy_score(te["up"], p >= 0.5), roc_auc_score(te["up"], p)
        res[f"clf_{n}"] = {"acc": acc, "auc": auc}
        if auc > best_auc: best, best_auc, best_n = m, auc, n
    res["clf_best"] = best_n

    # ---- Regression: كم يكون العائد؟ ----
    res["reg_baseline_mae"] = mean_absolute_error(te["future_return"],
                                                  np.full(len(te), tr["future_return"].mean()))
    regs = {
        "ridge": make_pipeline(StandardScaler(), Ridge(alpha=50)),
        "rf": RandomForestRegressor(n_estimators=300, min_samples_leaf=15,
                                    max_depth=4, random_state=0),
    }
    best_r, best_mae = None, 1e9
    for n, m in regs.items():
        m.fit(Xtr, tr["future_return"])
        mae = mean_absolute_error(te["future_return"], m.predict(Xte))
        res[f"reg_{n}"] = {"mae": mae}
        if mae < best_mae: best_r, best_mae, best_rn = m, mae, n
    res["reg_best"] = best_rn

    # إعادة تدريب الأفضل على كل البيانات قبل الحفظ
    best.fit(full[cols], full["up"]); best_r.fit(full[cols], full["future_return"])
    os.makedirs(OUT, exist_ok=True)
    joblib.dump({"clf": best, "reg": best_r, "cols": cols, "horizon": HORIZON},
                os.path.join(OUT, "gold_models.joblib"))
    json.dump(res, open(os.path.join(OUT, "metrics.json"), "w"), indent=2, default=float)
    print(json.dumps(res, indent=2, default=float))


if __name__ == "__main__":
    main()
