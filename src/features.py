"""هندسة الميزات (features) وتجهيز الهدف (target)."""
import numpy as np
import pandas as pd

HORIZON = 3  # فترة الاحتفاظ بالذهب بالأشهر


def make_features(price: pd.Series) -> pd.DataFrame:
    lp = np.log(price)
    f = pd.DataFrame(index=price.index)
    for k in (1, 3, 6, 12):
        f[f"ret_{k}m"] = lp.diff(k)                       # الزخم: العائد خلال k شهر
    f["vol_6m"] = lp.diff().rolling(6).std()               # التذبذب
    f["vol_12m"] = lp.diff().rolling(12).std()
    f["dist_ma12"] = lp - lp.rolling(12).mean()            # البعد عن المتوسط السنوي
    f["dist_ma36"] = lp - lp.rolling(36).mean()
    f["dist_max24"] = lp - lp.rolling(24).max()            # البعد عن أعلى سعر خلال سنتين
    return f


def make_targets(price: pd.Series, horizon: int = HORIZON) -> pd.DataFrame:
    fut = np.log(price.shift(-horizon) / price)            # العائد المستقبلي (regression)
    t = pd.DataFrame({"future_return": fut}, index=price.index)
    t["up"] = (fut > 0).astype(int)                        # صعد أم لا (classification)
    t.loc[fut.isna(), "up"] = np.nan
    return t


def dataset(price: pd.Series, horizon: int = HORIZON):
    X = make_features(price)
    y = make_targets(price, horizon)
    full = X.join(y)
    return full, list(X.columns)
