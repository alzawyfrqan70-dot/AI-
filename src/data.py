"""تحميل بيانات الذهب.
1) يومي من Yahoo (GC=F) ويحفظ نسخة في data/gold_daily.csv
2) إذا ما في إنترنت: يستخدم النسخة المحفوظة
3) وإذا ما في نسخة: يرجع للملف الشهري المرفق
"""
import os
import pandas as pd

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MONTHLY_CSV = os.path.join(HERE, "data", "gold_monthly.csv")
DAILY_CSV = os.path.join(HERE, "data", "gold_daily.csv")


def load_monthly(start="1971-01") -> pd.Series:
    """سعر الأونصة بالدولار شهرياً (من 1971 بعد نهاية معيار الذهب)."""
    df = pd.read_csv(MONTHLY_CSV)
    df["Date"] = pd.to_datetime(df["Date"] + "-01")
    s = df.set_index("Date")["Price"].astype(float)
    return s[s.index >= start]


def download_daily(start="2000-01-01"):
    """ينزّل السعر اليومي من Yahoo ويحفظه. يرجع None عند الفشل."""
    try:
        import yfinance as yf
        d = yf.download("GC=F", start=start, progress=False, auto_adjust=True)
        if d is None or d.empty:
            return None
        s = d["Close"].squeeze().dropna().astype(float)
        s.index = pd.to_datetime(s.index).tz_localize(None)
        s.name = "Price"
        s.to_frame().to_csv(DAILY_CSV, index_label="Date")
        return s
    except Exception as e:
        print("تعذر التحميل من Yahoo:", e)
        return None


def load_daily_cached():
    if not os.path.exists(DAILY_CSV):
        return None
    df = pd.read_csv(DAILY_CSV, parse_dates=["Date"])
    return df.set_index("Date")["Price"].astype(float).dropna()


def load_prices(download=True):
    """يرجع (السعر, التردد) حيث التردد 'daily' أو 'monthly'."""
    s = download_daily() if download else None
    if s is None:
        s = load_daily_cached()
    if s is not None and len(s) > 1000:
        return s, "daily"
    return load_monthly(), "monthly"
