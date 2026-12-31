#!/usr/bin/env python3
"""
End-to-end checks against a running server and a database loaded with tests/integration/seed.sql.

	BASE_URL=http://127.0.0.1:8080 python3 tests/integration/smoke_test.py

The server must run with ENABLE_USER_CREATION=true. service-asset, service-candle and service-portfolio must be running,
with the server's APP__SERVICE_ASSET__*, APP__SERVICE_CANDLE__* and APP__SERVICE_PORTFOLIO__* pointing at them (the
candle and portfolio checks go through them). Standard library only.
"""
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request


BASE = os.environ.get("BASE_URL", "http://127.0.0.1:8080").rstrip("/") + "/api"
PASSWORD = "Password123!"
failures = []


def call(method, path, body=None, token=None, headers=None):
	data = json.dumps(body).encode() if body is not None else None
	request = urllib.request.Request(BASE + path, data=data, method=method)
	request.add_header("Content-Type", "application/json")

	if token:
		request.add_header("Authorization", f"Bearer {token}")

	for key, value in (headers or {}).items():
		request.add_header(key, value)

	try:
		with urllib.request.urlopen(request) as response:
			raw = response.read()
			return response.status, (json.loads(raw) if raw else None)
	except urllib.error.HTTPError as error:
		raw = error.read()
		try:
			return error.code, json.loads(raw)
		except ValueError:
			return error.code, raw.decode(errors="replace")


def check(label, condition, detail=None):
	print(f"{'PASS' if condition else 'FAIL'}  {label}" + (f"  -> {json.dumps(detail, default=str)[:300]}" if not condition and detail is not None else ""))

	if not condition:
		failures.append(label)


def expect(label, method, path, status, body=None, token=None):
	code, payload = call(method, path, body, token)
	check(f"{label} [{method} {path} -> {status}]", code == status, {"status": code, "body": payload})

	if code >= 400:
		check(f"{label}: error body is JSON {{error}}", isinstance(payload, dict) and "error" in payload, payload)

	return payload


def login(email, password=PASSWORD):
	code, payload = call("POST", "/user/login", {"email": email, "password": password})
	check(f"login {email}", code == 200 and "token" in payload, payload)
	return payload["token"]


# ---------- basics ----------
status = expect("status", "GET", "", 200)
check("status has name", status.get("name") == "yield_sync_server")
expect("unknown api route", "GET", "/nope", 404)
sectors = expect("sectors", "GET", "/sector", 200)
check("sectors seeded", "Technology" in sectors and "Other" in sectors, sectors)

# ---------- users ----------
admin = login("admin@example.com")
user = login("user@example.com")
expect("bad password", "POST", "/user/login", 401, {"email": "admin@example.com", "password": "wrong-password!"})
expect("unknown email", "POST", "/user/login", 401, {"email": "ghost@example.com", "password": PASSWORD})
expect("malformed json", "POST", "/user/login", 400, {"email": "a@b.co"})
expect("no token", "GET", "/user", 401)
expect("bad token", "GET", "/user", 401, token="nope")
me = expect("profile", "GET", "/user", 200, token=admin)
check("profile booleans + no password", me.get("admin") is True and me.get("verified") is True and "password" not in me, me)

stale = login("stale@example.com")
expect("unverified past grace period", "GET", "/portfolio", 403, token=stale)

expect("register", "POST", "/user/register", 201, {"email": "Fresh@Example.com", "password": "another-pass!"})
expect("register duplicate (case-insensitive)", "POST", "/user/register", 409, {"email": "fresh@example.com", "password": "another-pass!"})
expect("register weak password", "POST", "/user/register", 400, {"email": "x@example.com", "password": "short"})
expect("register bad email", "POST", "/user/register", 400, {"email": "not-an-email", "password": "another-pass!"})
login("fresh@example.com", "another-pass!")

new = login("new@example.com")
expect("verify wrong pin", "POST", "/user/verification/verify", 400, {"pin": "ZZZ999"}, token=new)
expect("verify bad pin format", "POST", "/user/verification/verify", 400, {"pin": "12"}, token=new)
expect("verify right pin (lowercase ok)", "POST", "/user/verification/verify", 200, {"pin": "abc234"}, token=new)
expect("verify again", "POST", "/user/verification/verify", 409, {"pin": "abc234"}, token=new)
check("now verified", call("GET", "/user", token=new)[1].get("verified") is True)

expect("recover expired pin", "POST", "/user/password-recovery/recover", 400,
	{"email": "admin@example.com", "pin": "OLD111", "password_new": "new-password!1"})
expect("recover wrong pin", "POST", "/user/password-recovery/recover", 400,
	{"email": "user@example.com", "pin": "AAAAAA", "password_new": "new-password!1"})
expect("recover right pin", "POST", "/user/password-recovery/recover", 200,
	{"email": "user@example.com", "pin": "XYZ789", "password_new": "new-password!1"})
expect("pin is single use", "POST", "/user/password-recovery/recover", 400,
	{"email": "user@example.com", "pin": "XYZ789", "password_new": "new-password!1"})
code, payload = call("POST", "/user/login", {"email": "user@example.com", "password": "new-password!1"})
check("login with recovered password", code == 200, payload)
expect("update password wrong current", "PUT", "/user/password", 401,
	{"password": "nope-nope!", "password_new": PASSWORD}, token=user)
expect("update password weak new", "PUT", "/user/password", 400,
	{"password": "new-password!1", "password_new": "weak"}, token=user)
expect("update password", "PUT", "/user/password", 200, {"password": "new-password!1", "password_new": PASSWORD}, token=user)

# ---------- stocks ----------
expect("stock needs auth", "GET", "/stock/320193", 401)
aapl = expect("stock by unpadded cik", "GET", "/stock/320193", 200, token=admin)
s = aapl["stock"]
check("stock fields", s["symbol"] == "AAPL" and s["exchange"] == "Nasdaq" and s["cik"] == "320193" and s["name"] == "Apple Inc.", s)
check("business address nested", s["business_address"]["city"] == "Cupertino", s["business_address"])
check("shares outstanding from latest filing", s["latest_facts"]["shares_outstanding"]["value"] == 14840390000, s["latest_facts"])
check("missing facts are null", s["latest_facts"]["assets"] is None and s["latest_facts"]["liabilities"] is None)
check("numbers are numbers", isinstance(s["price_on_refresh"], (int, float)))
dates = [e["report_date"] for e in aapl["earnings"]]
check("earnings newest first, estimate-only row kept", dates == ["2025-10-30", "2025-06-28"], aapl["earnings"])
matched = aapl["earnings"][1]
check("estimate merged with SEC actual", matched["eps_estimated"] == 1.43 and matched["eps_actual"] == 1.57 and matched["revenue_actual"] == 94036000000, matched)
expect("stock by padded cik", "GET", "/stock/0000320193", 200, token=admin)
brk = expect("stock by symbol (dot form)", "GET", "/stock/symbol/brk.b", 200, token=admin)
check("multiple tickers listed", [t["ticker"] for t in brk["stock"]["tickers"]] == ["BRK-A", "BRK-B"], brk["stock"]["tickers"])
bare = expect("stock with no ticker/filings/earnings", "GET", "/stock/999", 200, token=admin)
check("tickerless stock returns what it can", bare["stock"]["symbol"] is None and bare["earnings"] == [] and bare["stock"]["tickers"] == [], bare)
expect("stock not found", "GET", "/stock/123456", 404, token=admin)
expect("stock bad cik", "GET", "/stock/abc", 400, token=admin)
found = expect("search", "GET", "/stock/search?q=brk", 200, token=admin)
check("search results", [r["symbol"] for r in found] == ["BRK-A", "BRK-B"], found)
exact = expect("search exact first", "GET", "/stock/search?q=AAPL", 200, token=admin)
check("search exact", exact and exact[0]["symbol"] == "AAPL", exact)
expect("search missing q", "GET", "/stock/search", 400, token=admin)
expect("stock creation removed (synchronizer owns securities)", "POST", "/stock", 404, {"symbol": "AAPL"}, token=admin)

candles = expect("candles 1m", "GET", "/stock/320193/candles", 200, token=admin)
c = candles["candles"]
check("candles oldest first, numeric", len(c) == 3 and c[0]["unix_ms_start"] < c[-1]["unix_ms_start"] and c[0]["open"] == 200.1, c)
check("candle times are UTC", c[0]["start"] == "2025-11-24T16:00:00Z", c[0])
limited = expect("candles limit", "GET", "/stock/320193/candles?timeframe=1&limit=2", 200, token=admin)
check("limit keeps newest", [x["unix_ms_start"] for x in limited["candles"]] == [1764000060000, 1764000120000], limited)
expect("candles empty timeframe", "GET", "/stock/320193/candles?timeframe=5", 200, token=admin)
expect("candles bad timeframe", "GET", "/stock/320193/candles?timeframe=7", 400, token=admin)

# ---------- crypto ----------
eth = expect("crypto read (public)", "GET", "/cryptocurrency/ethereum", 200)
check("crypto fields", eth["id"] == "ethereum" and eth["symbol"] == "eth" and eth["sector"] == "Layer 1", eth)
expect("crypto not found", "GET", "/cryptocurrency/nope", 404)
check("crypto search", [x["id"] for x in call("GET", "/cryptocurrency/search?q=et")[1]] == ["ethereum"])
expect("crypto create existing", "POST", "/cryptocurrency", 409, {"id": "ethereum"}, token=admin)
expect("crypto create needs auth", "POST", "/cryptocurrency", 401, {"id": "bitcoin"})

# ---------- watchlists ----------
expect("watchlists need auth", "GET", "/watchlist", 401)
watchlist = expect("create watchlist", "POST", "/watchlist", 201, {"name": "  Tech  "}, token=admin)
check("watchlist name trimmed", watchlist["name"] == "Tech", watchlist)
wid = watchlist["id"]
expect("watch by cik", "POST", f"/watchlist/{wid}/asset", 201, {"cik": "0000320193"}, token=admin)
watched = expect("watch by coingecko id", "POST", f"/watchlist/{wid}/asset", 201, {"coingecko_id": "ethereum"}, token=admin)
expect("watch twice", "POST", f"/watchlist/{wid}/asset", 409, {"coingecko_id": "ethereum"}, token=admin)
detail = expect("read watchlist", "GET", f"/watchlist/{wid}", 200, token=admin)
check("watchlist has both assets", len(detail["assets"]) == 2, detail)
expect("rename watchlist", "PUT", f"/watchlist/{wid}", 200, {"name": "Chips"}, token=admin)
expect("other user's watchlist is 404", "GET", f"/watchlist/{wid}", 404, token=user)
expect("unwatch", "DELETE", f"/watchlist/{wid}/asset/{watched['asset_id']}", 204, token=admin)
expect("delete watchlist", "DELETE", f"/watchlist/{wid}", 204, token=admin)

# ---------- portfolios ----------
expect("list portfolios", "GET", "/portfolio", 200, token=admin)
created = expect("create portfolio", "POST", "/portfolio", 201, {"name": "  Growth  "}, token=admin)
check("name trimmed", created["name"] == "Growth", created)
pid = created["id"]
expect("rename", "PUT", f"/portfolio/{pid}", 200, {"name": "Growth 2"}, token=admin)
expect("other user's portfolio is 404", "GET", f"/portfolio/{pid}", 404, token=user)
expect("empty name", "POST", "/portfolio", 400, {"name": "   "}, token=admin)

p1 = expect("position by padded cik", "POST", "/portfolio/1/position", 201,
	{"cik": "0000320193", "percent_allocation": 30, "balance": 10}, token=admin)
expect("position by coingecko id", "POST", "/portfolio/1/position", 201,
	{"coingecko_id": "ethereum", "percent_allocation": 20, "balance": 1.5}, token=admin)
expect("position by asset id with override", "POST", "/portfolio/1/position", 201,
	{"asset_id": 2, "percent_allocation": 10, "balance": 3, "sector_override": "Financial Services"}, token=admin)
expect("duplicate asset", "POST", "/portfolio/1/position", 409, {"asset_id": 2, "percent_allocation": 1, "balance": 1}, token=admin)
expect("two identifiers", "POST", "/portfolio/1/position", 400,
	{"asset_id": 2, "cik": "320193", "percent_allocation": 1, "balance": 1}, token=admin)
expect("unknown asset", "POST", "/portfolio/1/position", 404, {"cik": "42", "percent_allocation": 1, "balance": 1}, token=admin)
expect("over 100% (trigger)", "POST", "/portfolio/1/position", 400, {"asset_id": 3, "percent_allocation": 50, "balance": 1}, token=admin)
expect("percent out of range", "POST", "/portfolio/1/position", 400, {"asset_id": 3, "percent_allocation": 101, "balance": 1}, token=admin)
expect("negative balance", "POST", "/portfolio/1/position", 400, {"asset_id": 3, "percent_allocation": 1, "balance": -1}, token=admin)
expect("unknown sector override", "POST", "/portfolio/1/position", 400,
	{"asset_id": 3, "percent_allocation": 1, "balance": 1, "sector_override": "Nope"}, token=admin)
expect("other user's portfolio", "POST", "/portfolio/1/position", 404, {"asset_id": 3, "percent_allocation": 1, "balance": 1}, token=user)

expect("set sector target", "PUT", "/portfolio/1/sector-allocation/Energy", 200, {"percent_allocation": 5}, token=admin)
expect("update sector target to 0", "PUT", "/portfolio/1/sector-allocation/Technology", 200, {"percent_allocation": 0}, token=admin)
expect("sector targets over 100", "PUT", "/portfolio/1/sector-allocation/Cash", 400, {"percent_allocation": 96}, token=admin)
expect("unknown sector target", "PUT", "/portfolio/1/sector-allocation/Nope", 400, {"percent_allocation": 1}, token=admin)
targets = expect("list sector targets", "GET", "/portfolio/1/sector-allocation", 200, token=admin)
check("targets", {t["sector"]: t["percent_allocation"] for t in targets} == {"Energy": 5, "Technology": 0}, targets)

detail = expect("portfolio detail", "GET", "/portfolio/1", 200, token=admin)
positions = {p["symbol"]: p for p in detail["positions"]}
check("positions joined", set(positions) == {"AAPL", "eth", "BRK-A"}, list(positions))
check("security position", positions["AAPL"]["cik"] == "320193" and positions["AAPL"]["type"] == "security", positions["AAPL"])
check("crypto position", positions["eth"]["coingecko_id"] == "ethereum" and positions["eth"]["cik"] is None, positions["eth"])
check("total allocation", detail["total_percent_allocation"] == 60, detail["total_percent_allocation"])
sectors_by_name = {x["sector"]: x for x in detail["sectors"]}
check("override wins in sector totals", sectors_by_name["Financial Services"]["actual_percent"] == 10 and sectors_by_name["Other"]["actual_percent"] == 30, detail["sectors"])
check("targets merged into sectors", sectors_by_name["Energy"]["target_percent"] == 5 and sectors_by_name["Energy"]["actual_percent"] == 0, detail["sectors"])

pos = positions["BRK-A"]["id"]
expect("update position", "PUT", f"/portfolio/1/position/{pos}", 200, {"balance": 4, "sector_override": None}, token=admin)
after = {p["id"]: p for p in call("GET", "/portfolio/1", token=admin)[1]["positions"]}[pos]
check("override cleared, balance set, percent kept", after["sector_override"] is None and after["balance"] == 4 and after["percent_allocation"] == 10, after)
expect("update nothing", "PUT", f"/portfolio/1/position/{pos}", 400, {}, token=admin)
expect("update other user's position", "PUT", f"/portfolio/1/position/{pos}", 404, {"balance": 1}, token=user)
expect("update missing position", "PUT", "/portfolio/1/position/9999", 404, {"balance": 1}, token=admin)
expect("delete position", "DELETE", f"/portfolio/1/position/{pos}", 204, token=admin)
expect("delete position again", "DELETE", f"/portfolio/1/position/{pos}", 404, token=admin)
expect("delete sector target", "DELETE", "/portfolio/1/sector-allocation/Energy", 204, token=admin)

for i in range(3):
	call("POST", "/portfolio", {"name": f"extra {i}"}, token=admin)
expect("portfolio limit", "POST", "/portfolio", 403, {"name": "one too many"}, token=admin)
expect("delete portfolio", "DELETE", f"/portfolio/{pid}", 204, token=admin)
expect("deleted portfolio gone", "GET", f"/portfolio/{pid}", 404, token=admin)

# ---------- admin ----------
expect("crypto delete needs admin", "DELETE", "/cryptocurrency/ethereum", 403, token=user)
expect("crypto delete", "DELETE", "/cryptocurrency/ethereum", 204, token=admin)
expect("crypto deleted", "GET", "/cryptocurrency/ethereum", 404)
check("deleting asset cascaded to positions", "eth" not in {p["symbol"] for p in call("GET", "/portfolio/1", token=admin)[1]["positions"]})

print(f"\n{len(failures)} FAILED: {failures}" if failures else "\nALL PASSED")
sys.exit(1 if failures else 0)
