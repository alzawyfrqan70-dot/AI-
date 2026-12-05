"""حسابات الذهب: تحويل الوحدات (غرام / مثقال) والعيار، وقيمة الصفقة.
هذا الملف حساب عادي (ليس ذكاء اصطناعي)."""
import math

OUNCE_G = 31.1035        # الأونصة التروية بالغرام
MITHQAL_G = 5.0          # المثقال العراقي = 5 غرام (للخليجي غيّرها إلى 4.25)


def to_grams(weight: float, unit: str = "gram", mithqal_g: float = MITHQAL_G) -> float:
    """يحوّل الوزن إلى غرام. unit = 'gram' أو 'mithqal'."""
    return weight * (mithqal_g if unit == "mithqal" else 1.0)


def pure_grams(grams: float, karat: float) -> float:
    """غرامات الذهب الصافي: العيار 24 = 100% ذهب، العيار 21 = 21/24 وهكذا."""
    return grams * karat / 24.0


def fair_value(pure_g: float, spot_usd_oz: float) -> float:
    """القيمة العادلة بالدولار حسب سعر الأونصة العالمي (بدون مصنعية)."""
    return pure_g * spot_usd_oz / OUNCE_G


def evaluate_deal(price_paid, weight, unit, karat, spot_usd_oz,
                  pred_return, prob_up, sell_discount=0.0, mithqal_g=MITHQAL_G):
    """يقيّم الصفقة. pred_return = العائد المتوقع (log) خلال فترة الاحتفاظ.
    sell_discount = خصم البيع عن السعر العالمي (مثلاً 0.02 = 2%)."""
    g = to_grams(weight, unit, mithqal_g)
    pg = pure_grams(g, karat)
    fair_now = fair_value(pg, spot_usd_oz)
    premium = price_paid / fair_now - 1.0                    # المصنعية/العلاوة
    future_value = fair_now * math.exp(pred_return) * (1 - sell_discount)
    profit = future_value - price_paid
    verdict = "رابحة" if (profit > 0 and prob_up >= 0.5) else "خاسرة"
    return dict(grams=g, pure_grams=pg, fair_now=fair_now, premium=premium,
                future_value=future_value, profit=profit,
                profit_pct=profit / price_paid, prob_up=prob_up, verdict=verdict)
