"""هندسة الميزات (features) وتجهيز الهدف (target).
الفترات تُحسب بعدد الصفوف: يومي = أيام تداول، شهري = أشهر."""
import numpy as np
import pandas as pd

# كل الفترات بالأشهر، وتتحول حسب التردد (الشهر ≈ 21 يوم تداول)
STEPS = {"daily": 21, "monthly": 1}
HORIZON_MONTHS = 3  # فترة الاحتفاظ بالذهب


def horizon_rows(freq: str) -> int:
    return HORIZON_MONTHS * STEPS[freq]


def make_features(price: pd.Series, freq: str = "monthly") -> pd.DataFrame:
    m = STEPS[freq]
    lp = np.log(price)
    r = lp.diff()
    f = pd.DataFrame(index=price.index)
    if freq == "daily":
        f["ret_1w"] = lp.diff(5)                            # زخم أسبوع
    for k in (1, 3, 6, 12):
        f[f"ret_{k}m"] = lp.diff(k * m)                     # الزخم: العائد خلال k شهر
    f["vol_6m"] = r.rolling(6 * m).std() * np.sqrt(m)       # التذبذب (بمقياس شهري)
    f["vol_12m"] = r.rolling(12 * m).std() * np.sqrt(m)
    f["dist_ma12"] = lp - lp.rolling(12 * m).mean()         # البعد عن المتوسط السنوي
    f["dist_ma36"] = lp - lp.rolling(36 * m).mean()
    f["dist_max24"] = lp - lp.rolling(24 * m).max()         # البعد عن أعلى سعر خلال سنتين
    return f


def make_targets(price: pd.Series, horizon: int) -> pd.DataFrame:
    fut = np.log(price.shift(-horizon) / price)             # العائد المستقبلي (regression)
    t = pd.DataFrame({"future_return": fut}, index=price.index)
    t["up"] = (fut > 0).astype(float)                       # صعد أم لا (classification)
    t.loc[fut.isna(), "up"] = np.nan
    return t


def dataset(price: pd.Series, freq: str = "monthly"):
    X = make_features(price, freq)
    y = make_targets(price, horizon_rows(freq))
    return X.join(y), list(X.columns)


def with_spot(price: pd.Series, spot: float) -> pd.Series:
    """يضيف السعر الحالي اللي يدخله المستخدم كآخر نقطة، حتى يتنبأ الموديل منه."""
    today = pd.Timestamp.today().normalize()
    s = price.copy()
    if today <= s.index[-1]:
        s.iloc[-1] = spot
    else:
        s.loc[today] = spot
    return s
