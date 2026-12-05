"""تحميل بيانات الذهب. نحاول yfinance (يومي) وإذا ما اشتغل نستخدم الملف الشهري المرفق."""
import os
import pandas as pd

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MONTHLY_CSV = os.path.join(HERE, "data", "gold_monthly.csv")


def load_monthly(start="1971-01") -> pd.Series:
    """سعر الأونصة بالدولار شهرياً (من 1971 بعد نهاية معيار الذهب)."""
    df = pd.read_csv(MONTHLY_CSV)
    df["Date"] = pd.to_datetime(df["Date"] + "-01")
    s = df.set_index("Date")["Price"].astype(float)
    return s[s.index >= start]


def load_daily_yahoo(start="2005-01-01"):
    """اختياري: بيانات يومية من Yahoo (تحتاج إنترنت). ترجع None عند الفشل."""
    try:
        import yfinance as yf
        d = yf.download("GC=F", start=start, progress=False, auto_adjust=True)
        if d.empty:
            return None
        return d["Close"].squeeze().dropna()
    except Exception:
        return None
