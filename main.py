import re
import urllib.parse
import xml.etree.ElementTree as ET
from fastapi import FastAPI, Request, Response
from fastapi.responses import HTMLResponse, JSONResponse
from fastapi.middleware.cors import CORSMiddleware
import requests
import yfinance as yf
from pathlib import Path
from analytics import fetch_equity_analytics

# Vercel's disk is read-only except /tmp, so yfinance's small cache files go there
yf.set_tz_cache_location("/tmp/yfinance")

PAGE = (Path(__file__).parent / "index.html").read_text(encoding="utf-8")


def cache_for(response: Response, seconds: int, stale: int = 0):
    """Let Vercel's network keep the answer, so repeat visits skip Yahoo completely."""
    response.headers["Cache-Control"] = f"public, max-age=0, s-maxage={seconds}, stale-while-revalidate={stale}"


app = FastAPI(title="Quant Market Terminal Backend", version="2.0.0")

# Explicit wildcard CORS configuration
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
    expose_headers=["*"],
)

# Global catch-all handler so unhandled server errors still carry CORS headers
@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    response = JSONResponse(
        status_code=500,
        content={"detail": str(exc)},
    )
    response.headers["Access-Control-Allow-Origin"] = "*"
    return response

POPULAR_STOCKS = [
    {"name": "Reliance Industries", "symbol": "RELIANCE.NS", "exchange": "NSE"},
    {"name": "Tata Motors Passenger Vehicles", "symbol": "TMPV.NS", "exchange": "NSE"},
    {"name": "Tata Consultancy Services", "symbol": "TCS.NS", "exchange": "NSE"},
    {"name": "HDFC Bank", "symbol": "HDFCBANK.NS", "exchange": "NSE"},
    {"name": "Infosys Limited", "symbol": "INFY.NS", "exchange": "NSE"},
    {"name": "State Bank of India", "symbol": "SBIN.NS", "exchange": "NSE"},
    {"name": "ITC Limited", "symbol": "ITC.NS", "exchange": "NSE"},
    {"name": "Apple Inc.", "symbol": "AAPL", "exchange": "NASDAQ"},
    {"name": "Microsoft Corporation", "symbol": "MSFT", "exchange": "NASDAQ"},
    {"name": "NVIDIA Corporation", "symbol": "NVDA", "exchange": "NASDAQ"},
    {"name": "Alphabet Inc. (Google)", "symbol": "GOOGL", "exchange": "NASDAQ"},
    {"name": "Tesla Inc.", "symbol": "TSLA", "exchange": "NASDAQ"},
    {"name": "Amazon.com Inc.", "symbol": "AMZN", "exchange": "NASDAQ"}
]

@app.get("/", response_class=HTMLResponse)
def home(response: Response):
    cache_for(response, 3600, 86400)
    return PAGE

@app.get("/api/health")
def health():
    return {"status": "online"}

def yahoo_search(query: str):
    """Search every company Yahoo Finance covers, Indian and international."""
    try:
        res = requests.get(
            "https://query2.finance.yahoo.com/v1/finance/search",
            headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"},
            params={"q": query, "quotesCount": 10, "newsCount": 0},
            timeout=5,
        )
        quotes = res.json().get("quotes", [])
    except Exception:
        quotes = []
    if not quotes:
        # Yahoo sometimes refuses plain requests from cloud servers, so try yfinance's own search
        try:
            quotes = yf.Search(query, max_results=10, news_count=0).quotes
        except Exception:
            quotes = []
    # If a company is listed on both, show only NSE: Yahoo's BSE price history has gaps
    symbols = {q.get("symbol") for q in quotes}
    quotes = [q for q in quotes if not (str(q.get("symbol")).endswith(".BO") and q["symbol"][:-3] + ".NS" in symbols)]
    return [
        {
            "name": q.get("shortname") or q.get("longname") or q["symbol"],
            "symbol": q["symbol"],
            "exchange": q.get("exchDisp") or q.get("exchange") or "Global",
        }
        for q in quotes
        if q.get("symbol") and q.get("quoteType") in ("EQUITY", "ETF")
    ]

@app.get("/api/search")
def search_stocks(response: Response, q: str = ""):
    query = q.strip()
    if not query:
        return {"results": []}
    results = yahoo_search(query)
    if results:
        cache_for(response, 86400)
    else:
        # Yahoo is unreachable: use the short built-in list, then offer the text as an exact symbol
        low = query.lower()
        results = [s for s in POPULAR_STOCKS if low in s["name"].lower() or low in s["symbol"].lower()]
        if not results and re.fullmatch(r"[A-Za-z0-9.\-&^=]{1,20}", query):
            results = [{"name": query.upper(), "symbol": query.upper(), "exchange": "Open this exact symbol"}]
    return {"results": results[:8]}

@app.get("/api/analytics/{symbol}")
def get_analytics(symbol: str, response: Response):
    data = fetch_equity_analytics(symbol, period="6mo")
    # Keep a full answer for 15 minutes, but retry soon if Yahoo left the statements out
    if data["metrics"]["fundamentals"]["annual_trend"]:
        cache_for(response, 900, 3600)
    else:
        cache_for(response, 60)
    return data

@app.get("/api/news/{query}")
def get_news(query: str, response: Response):
    try:
        encoded_query = urllib.parse.quote(query.strip())
        rss_url = f"https://news.google.com/rss/search?q={encoded_query}&hl=en-IN&gl=IN&ceid=IN:en"
        headers = {"User-Agent": "Mozilla/5.0"}
        res = requests.get(rss_url, headers=headers, timeout=5)
        if res.status_code != 200:
            return {"articles": []}

        root = ET.fromstring(res.content)
        articles = []
        for item in root.findall("./channel/item")[:6]:
            title = item.find("title").text if item.find("title") is not None else "Market News"
            url = item.find("link").text if item.find("link") is not None else "#"
            pub_date = item.find("pubDate").text if item.find("pubDate") is not None else ""
            source_el = item.find("source")
            source = source_el.text if source_el is not None else "News Source"

            date_str = " ".join(pub_date.split(" ")[:4]) if pub_date else "Recent"
            articles.append({
                "title": title,
                "url": url,
                "source": source,
                "date": date_str
            })
        if articles:
            cache_for(response, 900, 3600)
        return {"articles": articles}
    except Exception:
        return {"articles": []}