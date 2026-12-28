import math
import time
from concurrent.futures import ThreadPoolExecutor
import numpy as np
import pandas as pd
import requests
import yfinance as yf

def sanitize_json(data):
    """Recursively replaces NaN, Inf, and -Inf with clean JSON-safe values."""
    if isinstance(data, dict):
        return {k: sanitize_json(v) for k, v in data.items()}
    elif isinstance(data, list):
        return [sanitize_json(v) for v in data]
    elif isinstance(data, float):
        if math.isnan(data) or math.isinf(data) or np.isnan(data) or np.isinf(data):
            return 0.0
        return data
    elif isinstance(data, (np.floating, np.integer)):
        if np.isnan(data) or np.isinf(data):
            return 0.0
        return float(data)
    return data

# Each stock exchange's main index, so beta compares a share with its own market
MARKET_INDEX = {
    "NS": ("^NSEI", "NIFTY 50"), "BO": ("^NSEI", "NIFTY 50"), "L": ("^FTSE", "FTSE 100"), "DE": ("^GDAXI", "DAX"),
    "PA": ("^FCHI", "CAC 40"), "AS": ("^AEX", "AEX"), "SW": ("^SSMI", "SMI"), "MI": ("FTSEMIB.MI", "FTSE MIB"),
    "MC": ("^IBEX", "IBEX 35"), "T": ("^N225", "Nikkei 225"), "HK": ("^HSI", "Hang Seng"), "KS": ("^KS11", "KOSPI"),
    "KQ": ("^KQ11", "KOSDAQ"), "TW": ("^TWII", "Taiwan Weighted"), "SS": ("000001.SS", "Shanghai Composite"),
    "SZ": ("399001.SZ", "Shenzhen Component"), "TO": ("^GSPTSE", "S&P/TSX"), "AX": ("^AXJO", "S&P/ASX 200"),
    "SA": ("^BVSP", "Bovespa"), "SI": ("^STI", "Straits Times"),
}

def get_benchmark(ticker: str) -> tuple:
    suffix = ticker.upper().rpartition(".")[2] if "." in ticker else ""
    return MARKET_INDEX.get(suffix, ("^GSPC", "S&P 500"))

def get_risk_free_rate(ticker: str) -> float:
    upper = ticker.upper()
    if upper.endswith(".NS") or upper.endswith(".BO"):
        return 0.070  # ~7.0% Indian 10-Yr G-Sec
    return 0.042      # ~4.2% US 10-Yr Treasury

def calculate_sortino_ratio(returns: pd.Series, risk_free_rate: float) -> float:
    if len(returns) < 2:
        return 0.0

    daily_rf = risk_free_rate / 252.0
    excess_returns = returns - daily_rf
    downside_returns = excess_returns[excess_returns < 0]

    if len(downside_returns) == 0:
        return 0.0

    # Average over ALL days, not just the bad ones (good days count as zero downside)
    downside_variance = np.square(downside_returns).sum() / len(excess_returns)
    daily_downside_dev = np.sqrt(downside_variance)
    annualized_downside_dev = daily_downside_dev * np.sqrt(252)

    if annualized_downside_dev == 0 or np.isnan(annualized_downside_dev) or np.isinf(annualized_downside_dev):
        return 0.0

    annualized_return = returns.mean() * 252
    sortino = (annualized_return - risk_free_rate) / annualized_downside_dev
    if np.isnan(sortino) or np.isinf(sortino):
        return 0.0
    return round(float(sortino), 2)

def get_price_currency(ticker_obj, ticker: str) -> str:
    try:
        ccy = ticker_obj.fast_info.currency
        if ccy:
            return str(ccy)
    except Exception:
        pass
    return "INR" if ticker.endswith((".NS", ".BO")) else "USD"


def fetch_reported_currency(ticker: str):
    """Ask Yahoo which currency a company REPORTS in, which can differ from the one it trades in."""
    try:
        res = requests.get(
            f"https://query2.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/{ticker}",
            headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"},
            params={"symbol": ticker, "type": "annualTotalRevenue", "period1": 1483142400, "period2": int(time.time())},
            timeout=4,
        )
        for block in res.json()["timeseries"]["result"]:
            for entry in block.get("annualTotalRevenue") or []:
                if entry and entry.get("currencyCode"):
                    return entry["currencyCode"]
    except Exception:
        pass
    return None


def get_fx_history(from_ccy: str, to_ccy: str):
    """Daily units of to_ccy per 1 from_ccy for the last 5 years, or None if unavailable."""
    try:
        close = yf.Ticker(f"{from_ccy}{to_ccy}=X").history(period="5y")["Close"].dropna()
        close.index = close.index.tz_localize(None)
        close = close[close > 0]
        return close if len(close) else None
    except Exception:
        return None


def average_fx(history, end, days: int):
    """Average rate over the period a statement covers, which is how companies themselves convert sales and profit."""
    part = history[(history.index > end - pd.Timedelta(days=days)) & (history.index <= end)]
    return float(part.mean()) if len(part) >= days * 0.5 else None


def load_statement(ticker_obj, names):
    for name in names:
        try:
            df = getattr(ticker_obj, name, None)
            if df is not None and not df.empty:
                return df
        except Exception:
            continue
    return None


def read_row(df, names, col):
    """First of these rows that has a value. Names must match exactly; None means 'not reported'."""
    if df is None or col not in df.columns:
        return None
    for name in names:
        if name in df.index:
            val = df.loc[name, col]
            if isinstance(val, pd.Series):
                val = val.iloc[0]
            if pd.notnull(val) and np.isfinite(float(val)):
                return float(val)
    return None


OPERATING_PROFIT = ["Operating Income", "Total Operating Income As Reported"]
NET_PROFIT = ["Net Income Common Stockholders", "Net Income", "Net Income Continuous Operations"]
CASH_FROM_OPS = ["Operating Cash Flow", "Cash Flow From Continuing Operating Activities"]
CAPEX = ["Capital Expenditure", "Purchase Of PPE"]
EQUITY = ["Common Stock Equity", "Stockholders Equity"]


def read_revenue(income, col):
    """Sales after excise duty and similar taxes. Yahoo sometimes leaves "Total Revenue" out."""
    total = read_row(income, ["Total Revenue"], col)
    if total is not None:
        return total
    gross, cost = read_row(income, ["Gross Profit"], col), read_row(income, ["Cost Of Revenue"], col)
    if gross is not None and cost is not None:
        return gross + cost
    before_tax = read_row(income, ["Operating Revenue"], col)
    if before_tax is None:
        return None
    return before_tax - abs(read_row(income, ["Excise Taxes"], col) or 0.0)


def read_total_debt(balance, col):
    debt = read_row(balance, ["Total Debt"], col)
    if debt is not None:
        return debt
    long_term = read_row(balance, ["Long Term Debt And Capital Lease Obligation", "Long Term Debt"], col)
    current = read_row(balance, ["Current Debt And Capital Lease Obligation", "Current Debt"], col)
    if long_term is not None or current is not None:
        return (long_term or 0.0) + (current or 0.0)
    # A normal balance sheet with no debt rows at all means the company has no debt.
    # Banks don't report current liabilities, so for them we say "unknown" instead of zero.
    return 0.0 if read_row(balance, ["Current Liabilities"], col) is not None else None


def ratio(top, bottom, percent=False):
    if top is None or not bottom:
        return "--"
    return round(top / bottom * (100 if percent else 1), 2)


def check_statements(d: dict) -> list:
    """Spot figures that don't fit together. These rules use only the numbers, so they work for any company."""
    out = []
    rev, op, net = d["revenue"], d["op_profit"], d["net_profit"]
    if rev is not None and rev > 0:
        if op is not None and op > rev:
            out.append("Operating profit is higher than revenue, which shouldn't be possible. Treat the margins with care.")
        prev = d["prev_revenue"]
        if prev is not None and prev > 0 and (rev > prev * 5 or rev < prev / 5):
            out.append("Revenue changed more than 5 times in one year. That can be a merger or split, or a data error.")
        if op is not None and net is not None and net > 0.1 * rev and net > 2 * max(op, 0):
            out.append("Net profit is far above operating profit, often because of a one-time gain. P/E can look cheaper than it really is.")
    own, yahoo = d["own_pe"], d["yahoo_pe"]
    if own and yahoo and own > 0 and yahoo > 0 and not 0.4 <= yahoo / own <= 2.5:
        out.append(f"P/E is {yahoo:.1f} on recent profit but {own:.1f} on last year's. Either profit moved a lot or one of the figures is off.")
    elif (yahoo or own or 0) > 300:
        out.append("P/E is extremely high. Profit is probably close to zero, so P/E isn't very useful here.")
    assets, liabilities, equity = d["assets"], d["liabilities"], d["total_equity"]
    if assets and liabilities is not None and equity is not None and abs(assets - liabilities - equity) > 0.02 * abs(assets):
        out.append("The balance sheet doesn't add up (assets should equal debts plus equity), so P/B, ROE and debt-to-equity may be off.")
    if d["year_end"] is not None and (pd.Timestamp.now() - pd.Timestamp(d["year_end"]).tz_localize(None)).days > 550:
        out.append(f"The latest full-year results here are from {pd.Timestamp(d['year_end']):%B %Y}, so the ratios may be out of date.")
    return out


def check_prices(close: pd.Series) -> list:
    out = []
    moves = close.pct_change().dropna()
    if len(moves) and moves.abs().max() > 0.35:
        day = moves.abs().idxmax()
        out.append(f"The price moved {moves[day] * 100:+.0f}% in one day ({day:%d %b %Y}). Check whether that was real news or a share split.")
    if (pd.Timestamp.now().normalize() - close.index[-1]).days > 10:
        out.append(f"The last price here is from {close.index[-1]:%d %b %Y}. Trading may have stopped, or the symbol may have changed.")
    return out


def extract_financial_statements(ticker_obj, current_price: float = 0.0, reported_currency=None) -> dict:
    fundamentals = {
        "multiples": {k: "--" for k in ("pe_ratio", "pb_ratio", "roe", "debt_to_equity", "operating_margin", "profit_margin")},
        "annual_trend": [],
        "quarterly_trend": [],
        "unit": "",
        "note": "",
        "warnings": [],
    }
    try:
        ticker = str(getattr(ticker_obj, "ticker", "")).upper()
        income = load_statement(ticker_obj, ["income_stmt", "financials"])
        cashflow = load_statement(ticker_obj, ["cash_flow", "cashflow"])
        balance = load_statement(ticker_obj, ["balance_sheet"])
        if income is None:
            return fundamentals
        try:
            info = ticker_obj.info or {}
        except Exception:
            info = {}

        # --- currency: show statements in the currency the share trades in ---
        price_ccy = get_price_currency(ticker_obj, ticker)
        home_ccy = "GBP" if price_ccy == "GBp" else price_ccy  # London prices are quoted in pence
        # Yahoo tells us the reporting currency for each company, so nothing here is company-specific
        known_ccy = reported_currency or info.get("financialCurrency")
        stmt_ccy = known_ccy or home_ccy
        history = None if stmt_ccy == home_ccy else get_fx_history(stmt_ccy, home_ccy)
        fx = 1.0 if stmt_ccy == home_ccy else (float(history.iloc[-1]) if history is not None else None)
        shown_ccy = home_ccy if fx else stmt_ccy
        rate = fx or 1.0
        scale = 1e7 if shown_ccy == "INR" else 1e6
        fundamentals["unit"] = f"{shown_ccy} {'crore' if shown_ccy == 'INR' else 'million'}"
        if not known_ccy:
            fundamentals["unit"] = "crore, currency not confirmed" if shown_ccy == "INR" else "million, currency not confirmed"
            fundamentals["note"] = f"Yahoo didn't confirm which currency this company reports in. These amounts may not be in {home_ccy}, and P/E and P/B may be missing."
        elif stmt_ccy != home_ccy:
            fundamentals["note"] = (
                f"This company reports in {stmt_ccy}. Each period is converted to {home_ccy} at that period's average exchange rate."
                if fx else f"This company reports in {stmt_ccy}, so figures are shown in {stmt_ccy}."
            )

        def shower(end, days):
            """Turns one column of a statement into the shown currency and unit."""
            r = (average_fx(history, pd.Timestamp(end), days) or rate) if history is not None else rate
            return lambda val: "--" if val is None else round(val * r / scale, 2)

        for y in list(income.columns[:3]):
            show = shower(y, 365)
            cfo = read_row(cashflow, CASH_FROM_OPS, y)
            capex = read_row(cashflow, CAPEX, y)
            fcf = read_row(cashflow, ["Free Cash Flow"], y)
            if fcf is None and cfo is not None and capex is not None:
                fcf = cfo - abs(capex)
            fundamentals["annual_trend"].append({
                "year": str(y.year) if hasattr(y, "year") else str(y)[:4],
                "period_end": f"{y:%Y-%m-%d}" if hasattr(y, "year") else "",
                "revenue": show(read_revenue(income, y)),
                "operating_income": show(read_row(income, OPERATING_PROFIT, y)),
                "net_income": show(read_row(income, NET_PROFIT, y)),
                "cfo": show(cfo),
                "fcf": show(fcf),
            })

        quarters = load_statement(ticker_obj, ["quarterly_income_stmt", "quarterly_financials"])
        for q in (list(quarters.columns[:5]) if quarters is not None else []):
            show = shower(q, 91)
            row = {
                "period_end": f"{q:%Y-%m-%d}" if hasattr(q, "year") else "",
                "revenue": show(read_revenue(quarters, q)),
                "operating_income": show(read_row(quarters, OPERATING_PROFIT, q)),
                "net_income": show(read_row(quarters, NET_PROFIT, q)),
            }
            if row["revenue"] != "--" or row["net_income"] != "--":
                fundamentals["quarterly_trend"].append(row)

        # --- ratios, from the latest full year ---
        col = income.columns[0]
        revenue = read_revenue(income, col)
        op_profit = read_row(income, OPERATING_PROFIT, col)
        net_profit = read_row(income, NET_PROFIT, col)
        bal_col = col if balance is None or col in balance.columns else balance.columns[0]
        equity = read_row(balance, EQUITY, bal_col)
        debt = read_total_debt(balance, bal_col)

        # market value in the statement currency, so P/E and P/B never mix currencies
        shares = None
        try:
            shares = ticker_obj.fast_info.shares
        except Exception:
            pass
        shares = shares or info.get("sharesOutstanding")
        price = current_price / 100 if price_ccy == "GBp" else current_price

        def number(key):
            try:
                v = float(info.get(key))
                return v if np.isfinite(v) else None
            except (TypeError, ValueError):
                return None

        # Yahoo's own market value counts every share class; shares times price is the fallback
        value = number("marketCap") or (shares * price if shares and price else None)
        fundamentals["market_value"] = value
        market_cap = value / rate if (value and fx and known_ccy) else None
        pe, pb = number("trailingPE"), number("priceToBook")
        if stmt_ccy != home_ccy:
            pb = None  # Yahoo mixes the two currencies in this one
        own_pe = market_cap / net_profit if (market_cap and net_profit and net_profit > 0) else None
        years = list(income.columns)
        fundamentals["warnings"] = check_statements({
            "revenue": revenue, "op_profit": op_profit, "net_profit": net_profit,
            "prev_revenue": read_revenue(income, years[1]) if len(years) > 1 else None,
            "own_pe": own_pe, "yahoo_pe": pe, "year_end": col,
            "assets": read_row(balance, ["Total Assets"], bal_col),
            "liabilities": read_row(balance, ["Total Liabilities Net Minority Interest"], bal_col),
            "total_equity": read_row(balance, ["Total Equity Gross Minority Interest"], bal_col),
        })
        if pe is None:
            pe = own_pe
        own_pb = market_cap / equity if (market_cap and equity and equity > 0) else None
        # Yahoo's P/B is sometimes for a different share class (Berkshire showed 0). Trust the statements then.
        if own_pb and (pb is None or not 0.4 <= pb / own_pb <= 2.5):
            pb = own_pb

        m = fundamentals["multiples"]
        m["pe_ratio"] = round(pe, 2) if pe and pe > 0 else "--"
        m["pb_ratio"] = round(pb, 2) if pb and pb > 0 else "--"
        if equity is not None and equity <= 0:
            # Owes more than it owns: these ratios stop meaning anything, but the fact itself matters
            m["pb_ratio"] = m["roe"] = "--"
            m["debt_to_equity"] = "Negative equity"
        else:
            m["roe"] = ratio(net_profit, equity, percent=True)
            m["debt_to_equity"] = ratio(debt, equity)
        m["operating_margin"] = ratio(op_profit, revenue, percent=True)
        m["profit_margin"] = ratio(net_profit, revenue, percent=True)
    except Exception as e:
        print(f"Non-fatal statement parser warning: {e}")

    return fundamentals


def load_prices(ticker_obj, period: str) -> pd.DataFrame:
    df = ticker_obj.history(period=period, interval="1d", auto_adjust=True)
    if not df.empty:
        df = df.dropna(subset=["Close"])
        df.index = df.index.tz_localize(None).normalize()  # plain dates, so different markets line up
    return df


def last_six_months(df: pd.DataFrame) -> pd.DataFrame:
    """The six months up to the latest price we have."""
    return df if df.empty else df[df.index >= df.index[-1] - pd.DateOffset(months=6)]


def load_best_prices(ticker: str, period: str):
    """Prices plus a note. Yahoo's BSE history often has big gaps, so NSE prices are used when they are fuller."""
    with ThreadPoolExecutor(max_workers=2) as pool:
        job = pool.submit(load_prices, yf.Ticker(ticker), period)
        twin = pool.submit(load_prices, yf.Ticker(ticker[:-3] + ".NS"), period) if ticker.endswith(".BO") else None
        df = job.result()
    if twin:
        try:
            nse = twin.result()
        except Exception:
            nse = pd.DataFrame()
        if len(nse) * 0.9 > len(df):
            return nse, "Yahoo's BSE prices for this company have gaps, so NSE prices are shown."
    return df, ""


def fetch_prices(ticker: str, period: str) -> dict:
    """Just the daily prices, as short lists. Used by the home screen and the 1Y and 5Y charts."""
    clean = ticker.strip().upper()
    # Six months is cut from the one-year prices, exactly like the ratios, so chart and numbers cover the same days
    df, note = load_best_prices(clean, "1y" if period == "6mo" else period)
    if period == "6mo":
        df = last_six_months(df)
    if len(df) < 5:
        raise LookupError(f"Yahoo has no recent prices for {clean}.")
    col = lambda name: [round(float(v), 2) for v in df[name]]
    return {
        "symbol": clean,
        "currency": get_price_currency(yf.Ticker(clean), clean),
        "note": note,
        "t": [f"{d:%Y-%m-%d}" for d in df.index],
        "o": col("Open"), "h": col("High"), "l": col("Low"), "c": col("Close"),
        "v": [int(v) if np.isfinite(v) else 0 for v in df["Volume"]],
    }


def clean_number(value, digits=2):
    try:
        value = float(value)
        return round(value, digits) if np.isfinite(value) else None
    except (TypeError, ValueError):
        return None


def fetch_company_facts(ticker_obj, year_prices: pd.DataFrame) -> dict:
    """Extra facts for the Pro report. Anything Yahoo doesn't have is None, never a guess."""
    try:
        info = ticker_obj.info or {}
    except Exception:
        info = {}
    facts = {
        "name": info.get("longName") or info.get("shortName"),
        "exchange": info.get("fullExchangeName") or info.get("exchange"),
        "sector": info.get("sector"),
        "industry": info.get("industry"),
        "market_cap": clean_number(info.get("marketCap"), 0),
        "ev_to_ebitda": None,
        "current_ratio": clean_number(info.get("currentRatio")),
        "week52_high": clean_number(info.get("fiftyTwoWeekHigh")),
        "week52_low": clean_number(info.get("fiftyTwoWeekLow")),
        "dividend_yield": None,
    }
    # Yahoo mixes currencies in EV/EBITDA when a company reports in a different one
    if info.get("financialCurrency") and info.get("financialCurrency") == info.get("currency"):
        ev = clean_number(info.get("enterpriseToEbitda"))
        facts["ev_to_ebitda"] = ev if ev and ev > 0 else None
    # Dividends actually paid in the last year, divided by the price now
    if "Dividends" in year_prices and len(year_prices) > 200:
        facts["dividend_yield"] = clean_number(year_prices["Dividends"].sum() / year_prices["Close"].iloc[-1] * 100)
    return facts


def fetch_owners(ticker: str) -> dict:
    """Who owns the company, as far as Yahoo knows. Percentages are 0 to 100."""
    t = yf.Ticker(ticker.strip().upper())

    def table(name):
        try:
            df = getattr(t, name)
            return df if isinstance(df, pd.DataFrame) else pd.DataFrame()
        except Exception:
            return pd.DataFrame()

    with ThreadPoolExecutor(max_workers=3) as pool:
        major, inst, funds = pool.map(table, ("major_holders", "institutional_holders", "mutualfund_holders"))

    def share(key):
        try:
            v = float(major.loc[key].iloc[0]) * 100
            return v if 0 <= v <= 100 else None
        except Exception:
            return None

    insiders, institutions = share("insidersPercentHeld"), share("institutionsPercentHeld")
    groups = []
    if insiders is not None and institutions is not None and insiders + institutions <= 100.5:
        groups = [["Promoters and insiders", round(insiders, 2)], ["Institutions", round(institutions, 2)],
                  ["", 0], ["Everyone else", round(max(0.0, 100 - insiders - institutions), 2)]]
    names, dates = [], []
    # Funds are often already counted inside the big institutions, so they are only used when there is nothing else
    for df in (inst, funds):
        if names or df.empty or "Holder" not in df or "pctHeld" not in df:
            continue
        for _, row in df.iterrows():
            pct = clean_number(row["pctHeld"] * 100 if pd.notnull(row["pctHeld"]) else None)
            if pct and 0 < pct <= 100:
                names.append([str(row["Holder"]), pct, 1])
                if "Date Reported" in df and pd.notnull(row["Date Reported"]):
                    dates.append(pd.Timestamp(row["Date Reported"]))
    names.sort(key=lambda n: -n[1])
    source = "Yahoo Finance" + (f", reported {max(dates):%d %b %Y}" if dates else "")
    # For many companies outside the US, Yahoo only knows a few funds and misses far bigger owners
    partial = bool(names) and sum(n[1] for n in names) < 0.25 * (institutions or 0)
    return {"groups": groups, "names": names[:15], "source": source, "partial": partial}


def fetch_equity_analytics(ticker: str) -> dict:
    clean_ticker = ticker.strip().upper()
    benchmark_symbol, benchmark_name = get_benchmark(clean_ticker)
    rf_rate = get_risk_free_rate(clean_ticker)

    ticker_obj = yf.Ticker(clean_ticker)

    def warm(name):
        try:
            return getattr(ticker_obj, name)  # yfinance remembers it, so reading it later is instant
        except Exception:
            return None

    # Ask Yahoo for everything at the same time instead of one thing after another
    with ThreadPoolExecutor(max_workers=8) as pool:
        asset_job = pool.submit(load_prices, ticker_obj, "1y")
        bench_job = pool.submit(load_prices, yf.Ticker(benchmark_symbol), "1y")
        currency_job = pool.submit(fetch_reported_currency, clean_ticker)
        for name in ("income_stmt", "cash_flow", "balance_sheet", "quarterly_income_stmt", "info"):
            pool.submit(warm, name)
        try:
            year_df = asset_job.result()
            asset_df = last_six_months(year_df)
        except Exception as e:
            raise ValueError(f"Failed downloading data for {clean_ticker}: {str(e)}")
        try:
            bench_df = last_six_months(bench_job.result())
        except Exception:
            bench_df = pd.DataFrame()

    # Yahoo's BSE price history often has big gaps. If so, use the same company's NSE prices.
    price_note = ""
    expected_days = max(len(bench_df), 100)
    if clean_ticker.endswith(".BO") and len(asset_df) < expected_days * 0.9:
        try:
            nse_year = load_prices(yf.Ticker(clean_ticker[:-3] + ".NS"), "1y")
            nse_df = last_six_months(nse_year)
        except Exception:
            nse_df = pd.DataFrame()
        if len(nse_df) > len(asset_df):
            year_df = nse_year
            asset_df = nse_df
            price_note = "Yahoo's BSE prices for this company have gaps, so NSE prices are shown."
    if not price_note and 5 <= len(asset_df) < expected_days * 0.9:
        price_note = f"Only {len(asset_df)} days of prices are available, so the numbers below may not cover a full 6 months."

    if asset_df.empty or len(asset_df) < 5:
        raise ValueError(f"No price data available for symbol '{clean_ticker}'")

    candlesticks = []
    volume_series = []
    for idx, row in asset_df.iterrows():
        t = idx.strftime("%Y-%m-%d")
        o = round(float(row["Open"]), 2)
        h = round(float(row["High"]), 2)
        l = round(float(row["Low"]), 2)
        c = round(float(row["Close"]), 2)
        v = int(row["Volume"]) if "Volume" in row and not np.isnan(row["Volume"]) else 0

        candlesticks.append({"time": t, "open": o, "high": h, "low": l, "close": c})
        volume_series.append({
            "time": t,
            "value": v,
            "color": "rgba(16, 185, 129, 0.3)" if c >= o else "rgba(244, 63, 94, 0.3)"
        })

    close_series = asset_df["Close"].dropna()
    sma15 = close_series.rolling(window=15).mean().dropna()
    ema15 = close_series.ewm(span=15, adjust=False).mean().dropna()

    sma_series = [{"time": idx.strftime("%Y-%m-%d"), "value": round(float(val), 2)} for idx, val in sma15.items()]
    ema_series = [{"time": idx.strftime("%Y-%m-%d"), "value": round(float(val), 2)} for idx, val in ema15.items()]

    log_returns = np.log(close_series / close_series.shift(1)).dropna()
    daily_vol = float(log_returns.std()) if len(log_returns) > 1 else 0.0
    annualized_vol = round(daily_vol * np.sqrt(252) * 100, 2)

    annualized_return = float(log_returns.mean() * 252) if len(log_returns) > 1 else 0.0
    annualized_vol_dec = daily_vol * np.sqrt(252)
    sharpe = round((annualized_return - rf_rate) / annualized_vol_dec, 2) if annualized_vol_dec > 0 else 0.0
    sortino = calculate_sortino_ratio(log_returns, rf_rate)

    # Work from the prices themselves, so the very first day counts as a possible peak
    running_peak = close_series.cummax()
    drawdown_series = (close_series - running_peak) / running_peak
    max_drawdown = round(float(drawdown_series.min() * 100), 2) if not drawdown_series.empty else 0.0

    beta = None  # stays unknown if the index prices are missing
    if not bench_df.empty and len(bench_df) > 10:
        bench_close = bench_df["Close"].dropna()
        bench_returns = np.log(bench_close / bench_close.shift(1)).dropna()
        combined = pd.concat([log_returns, bench_returns], axis=1, join="inner").dropna()
        if len(combined) > 10:
            cov_matrix = np.cov(combined.iloc[:, 0], combined.iloc[:, 1])
            cov = cov_matrix[0, 1]
            bench_var = cov_matrix[1, 1]
            if bench_var > 0:
                beta = round(float(cov / bench_var), 2)

    current_price = round(float(close_series.iloc[-1]), 2)
    cumulative_return = round(float(((close_series.iloc[-1] / close_series.iloc[0]) - 1) * 100), 2)

    if beta is None:
        beta_desc = f"Yahoo has no {benchmark_name} prices right now, so this can't be measured."
    elif beta > 1.2:
        beta_desc = f"Moves much more wildly than the market ({benchmark_name}). If the market moves 1%, this stock tends to swing by about {beta}%."
    elif beta < 0.8:
        beta_desc = f"Much calmer than the general market ({benchmark_name}). It doesn't jump as high during rallies, but it also doesn't fall as hard during market crashes."
    else:
        beta_desc = f"Moves pretty much hand-in-hand with the overall market ({benchmark_name}), matching its ups and downs almost 1-for-1."

    if sortino > 1.5:
        sortino_desc = "Excellent safety score. It generates great gains while keeping painful down-days and losses to a minimum."
    elif sortino > 0.5:
        sortino_desc = "Decent safety score. The returns are compensating you reasonably well for the bad down-days."
    elif sortino > 0:
        sortino_desc = "Low safety score. You are getting slightly better returns than a safe bank FD, but you are experiencing regular red days."
    else:
        sortino_desc = "Negative safety score. The drops and red days outweigh the gains; keeping money in a risk-free government bond gave a better return."

    guide = [
        {
            "topic": "Sortino Ratio (The 'Bad Volatility' Score)",
            "badge": f"{sortino} Score",
            "badge_color": "emerald" if sortino >= 1.0 else "amber",
            "text": f"{sortino_desc} Unlike basic risk scores that punish a stock just for shooting up fast, Sortino only judges the stock when it actually drops and causes losses."
        },
        {
            "topic": f"Beta (Market Reactivity vs {benchmark_name})",
            "badge": "n/a" if beta is None else f"{beta}x Pace",
            "badge_color": "sky" if beta is None else "rose" if beta > 1.2 else ("emerald" if beta < 0.8 else "sky"),
            "text": beta_desc
        },
        {
            "topic": "Annualized Volatility (Rollercoaster Factor)",
            "badge": f"{annualized_vol}% Swings",
            "badge_color": "amber" if annualized_vol > 25 else "emerald",
            "text": f"How bumpy the ride is over a typical year. A score of {annualized_vol}% means you should expect frequent price swings of this magnitude in either direction."
        },
        {
            "topic": "Max Drawdown (Worst Fall from the Top)",
            "badge": f"{max_drawdown}% Fall",
            "badge_color": "rose" if max_drawdown < -20 else "amber",
            "text": f"If you had the worst luck and bought at the exact peak in the last 6 months, you would have seen your investment drop by {max_drawdown}% before it started recovering."
        }
    ]

    fundamentals = extract_financial_statements(ticker_obj, current_price=current_price, reported_currency=currency_job.result())

    facts = fetch_company_facts(ticker_obj, year_df)
    facts["market_cap"] = facts["market_cap"] or fundamentals.pop("market_value", None)

    payload = {
        "symbol": clean_ticker,
        "benchmark": benchmark_symbol,
        "benchmark_name": benchmark_name,
        "facts": facts,
        "metrics": {
            "current_price": current_price,
            "warnings": ([price_note] if price_note else []) + check_prices(close_series) + fundamentals["warnings"],
            "updated_at": pd.Timestamp.now("UTC").strftime("%Y-%m-%dT%H:%M:%SZ"),
            "currency": get_price_currency(ticker_obj, clean_ticker),
            "cumulative_return_pct": cumulative_return,
            "annualized_volatility_pct": annualized_vol,
            "beta_against_benchmark": beta,
            "sharpe_ratio": sharpe,
            "sortino_ratio": sortino,
            "max_drawdown_pct": max_drawdown,
            "candlesticks": candlesticks,
            "volume_series": volume_series,
            "sma_15": sma_series,
            "ema_15": ema_series,
            "educational_guide": guide,
            "fundamentals": fundamentals
        }
    }

    # Clean every NaN, inf, or bad float from the dictionary
    return sanitize_json(payload)