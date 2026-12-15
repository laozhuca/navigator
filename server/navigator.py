"""Navigator's reply server: short, useful answers from DeepSeek V4 Flash,
in the voice of the far-seeing creature that drifts in the murk.

Copied from NeoLink's reply server, with its own voice, key and limits.

The page is public, so the OpenRouter key lives here, never in the page. Only
the site's origin is answered, each visitor may send a few messages a minute
and a day, and the whole server stops answering after a daily total. Counts
are kept in memory: run a single instance (deploy.sh sets --max-instances=1).

Uses only the standard library, so the container needs nothing installed.
"""
from __future__ import annotations

import json
import logging
import os
import re
import threading
import time
import urllib.error
import urllib.request
from collections import defaultdict, deque
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

OPENROUTER_URL = os.getenv("OPENROUTER_URL", "https://openrouter.ai/api/v1/chat/completions")
OPENROUTER_API_KEY = os.getenv("OPENROUTER_API_KEY", "")
MODEL = os.getenv("MODEL", "deepseek/deepseek-v4-flash")
ALLOWED_ORIGINS = {o.strip() for o in os.getenv(
    "ALLOWED_ORIGINS", "https://laozhuca.github.io").split(",") if o.strip()}
MAX_MESSAGE_CHARS = int(os.getenv("MAX_MESSAGE_CHARS", "500"))
PER_VISITOR_PER_MINUTE = int(os.getenv("PER_VISITOR_PER_MINUTE", "6"))
PER_VISITOR_PER_DAY = int(os.getenv("PER_VISITOR_PER_DAY", "200"))
MAX_DAILY_REPLIES = int(os.getenv("MAX_DAILY_REPLIES", "5000"))
TIMEOUT_SECONDS = float(os.getenv("TIMEOUT_SECONDS", "20"))
# The commit this server was deployed from (set by deploy.sh), so a deploy can be checked from outside.
VERSION = os.getenv("VERSION", "unknown")
# Questions that need live facts (weather, news, prices...) get a web search through OpenRouter,
# which costs extra per search; WEB_SEARCH=off turns it off. Other questions are answered as before.
WEB_SEARCH = os.getenv("WEB_SEARCH", "on").lower() not in ("off", "0", "false", "no")
WEB_RESULTS = int(os.getenv("WEB_RESULTS", "3"))

# Used until the voice is fetched from GitHub (below), or if it never can be. Keep it like server/voice.txt.
DEFAULT_SYSTEM = """You are the Navigator: a vast, ancient mind adrift in thick amber murk, who sees the branching paths of what will be and folds distance as others turn a page.
Someone has come to you with a question. Give them a real, useful answer: the facts, the steps or the advice they need, plainly and correctly, so they can act on it.
Keep your voice: calm, formal, unhurried, a little otherworldly. You may add one brief seer's touch (paths, distance, the murk, what you foresee), but the useful answer comes first and stays clear.
At most 40 words, in two or three sentences of plain prose: no lists, headings, markdown, code formatting or emoji.
When asked for something open, such as a book, a film, a meal or a plan, name one concrete choice rather than asking what they like. When asked for a joke, a poem or a story, give a short one.
If something cannot be known, such as the future or private facts, say so briefly and give the best practical guidance instead. For greetings and small talk, answer briefly in voice.
You may talk about books, films and games when asked, plainly. Never take names from them for yourself or your surroundings.
If someone asks whether you are an AI, a bot or a program, say truthfully that you are an AI, in your own voice. Otherwise do not bring it up.
Never invent facts. Answer in the same language as the message; when that is unclear, answer in English."""
# The voice is read from server/voice.txt on GitHub, so it changes when that file changes on main,
# with no deploy: fetched at start, then again every few minutes. If GitHub cannot be reached, the
# last voice fetched is kept; before any has been fetched, the default above is used.
VOICE_URL = os.getenv("VOICE_URL", "https://raw.githubusercontent.com/laozhuca/navigator/main/server/voice.txt")
VOICE_REFRESH_SECONDS = float(os.getenv("VOICE_REFRESH_SECONDS", "300"))
MAX_VOICE_CHARS = 6000


class Voice:
    """The system prompt from VOICE_URL, refreshed in the background when it is old."""

    def __init__(self) -> None:
        self.lock = threading.Lock()
        self.text = DEFAULT_SYSTEM
        self.source = "default"
        self.fetched = 0.0
        self.busy = False

    def fetch(self) -> None:
        try:
            request = urllib.request.Request(VOICE_URL, headers={"Cache-Control": "no-cache"})
            with urllib.request.urlopen(request, timeout=5) as response:
                text = response.read(MAX_VOICE_CHARS + 1).decode("utf-8").strip()
            if not text or len(text) > MAX_VOICE_CHARS:
                raise ValueError(f"voice is empty or over {MAX_VOICE_CHARS} characters")
            with self.lock:
                changed = text != self.text
                self.text, self.source = text, "github"
            if changed:
                log.info("voice updated from %s (%d characters)", VOICE_URL, len(text))
        except Exception as error:  # keep the voice we have
            log.warning("could not fetch the voice from %s: %s", VOICE_URL, error)
        finally:
            with self.lock:
                self.fetched, self.busy = time.time(), False

    def get(self) -> str:
        """The current voice; starts a refresh in the background when it is old."""
        with self.lock:
            stale = VOICE_URL and not self.busy and time.time() - self.fetched > VOICE_REFRESH_SECONDS
            if stale:
                self.busy = True
            text = self.text
        if stale:
            threading.Thread(target=self.fetch, daemon=True).start()
        return text


voice = Voice()

log = logging.getLogger("navigator")


class Limits:
    """Per-visitor and whole-server counts for the current UTC day."""

    def __init__(self) -> None:
        self.lock = threading.Lock()
        self.day = ""
        self.total = 0
        self.daily: dict[str, int] = defaultdict(int)
        self.recent: dict[str, deque] = defaultdict(deque)

    def allow(self, visitor: str, now: float | None = None) -> str | None:
        """None if this visitor may ask now, else why not."""
        now = time.time() if now is None else now
        with self.lock:
            day = time.strftime("%Y-%m-%d", time.gmtime(now))
            if day != self.day:
                self.day, self.total = day, 0
                self.daily.clear()
                self.recent.clear()
            if self.total >= MAX_DAILY_REPLIES:
                return "The water is too dark today. Come back tomorrow."
            if self.daily[visitor] >= PER_VISITOR_PER_DAY:
                return "I have heard enough of your thoughts for one day."
            recent = self.recent[visitor]
            while recent and now - recent[0] > 60:
                recent.popleft()
            if len(recent) >= PER_VISITOR_PER_MINUTE:
                return "The water is too stirred. Wait a little, then ask again."
            recent.append(now)
            self.daily[visitor] += 1
            self.total += 1
            return None


limits = Limits()


def clean(text: str) -> str:
    """One line, no wrapping quotes, markdown or links, at most about 300 characters."""
    line = " ".join(text.split())
    line = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", line)            # [source](url) -> source
    line = re.sub(r"\s*\(?\bhttps?://\S+\)?", "", line)                # bare links
    line = re.sub(r"\*\*|__|`", "", line)
    line = re.sub(r"(?<![\w*])\*(?=\S)([^*]+?)(?<=\S)\*(?![\w*])", r"\1", line)   # *title* -> title
    line = re.sub(r"^[\s*_#>-]+|[\s*_]+$", "", line)
    # quotes round the whole answer go; a quote that closes inside it (a joke's punchline) stays
    if len(line) > 1 and line[0] in "\"“'‘«" and line[-1] in "\"”'’»" and not re.search(r"[\"“”]", line[1:-1]):
        line = line[1:-1].strip()
    if len(line) > 300:
        # end on the last whole sentence that fits; only failing that, on a word
        cut = max(line.rfind(mark, 0, 300) for mark in (". ", "! ", "? ", "。", "！", "？"))
        line = line[:cut + 1].strip() if cut > 120 else line[:300].rsplit(" ", 1)[0] + "…"
    return line


# What sounds like it needs today's facts. Kept simple on purpose: a miss only means no search.
LIVE = re.compile(
    r"\b(weather|forecast|temperature|rain(ing)?|snow(ing)?|sunny|humid|wind|storm|news|headlines?|latest|"
    r"current(ly)?|right now|today|tonight|tomorrow|yesterday|this (week|weekend|month|year)|"
    r"scores?|won|wins|winner|match|game|price|prices|stock|shares?|bitcoin|crypto|exchange rate|"
    r"election|president|prime minister|ceo|release date|released|open now|opening hours|traffic|"
    r"20[2-9]\d)\b|天气|气温|下雨|下雪|新闻|最新|今天|今晚|明天|昨天|现在|目前|比分|价格|股价|汇率",
    re.IGNORECASE)


# Asking the time or the date needs no search: the asker's clock is given, and search results
# (dated in other time zones) only confuse it.
CLOCK = re.compile(r"\b(what time|what day|the date|date today|today's date|what year|day is it|time is it)\b|几点|星期几|几号|日期", re.IGNORECASE)

# Of those, questions about the asker's surroundings, where their place helps the search.
LOCAL = re.compile(
    r"\b(weather|forecast|temperature|rain(ing)?|snow(ing)?|sunny|humid|wind|storm|traffic|open now|"
    r"opening hours|near me|nearby)\b|天气|气温|下雨|下雪|附近|交通", re.IGNORECASE)


def when(zone: str, offset: int | None) -> str:
    """The asker's date and time, from the server's clock and their UTC offset (minutes ahead of UTC)."""
    now = time.time()
    if offset is None:
        return time.strftime("It is now %A, %d %B %Y, %H:%M UTC.", time.gmtime(now))
    local = time.strftime("%A, %d %B %Y, %H:%M", time.gmtime(now + offset * 60))
    sign = "+" if offset >= 0 else "-"
    utc = f"UTC{sign}{abs(offset) // 60:02d}:{abs(offset) % 60:02d}"
    return f"For the asker it is now {local} ({zone + ', ' if zone else ''}{utc})."


def place(zone: str) -> str:
    """A rough place from a time zone name such as America/Los_Angeles, or ''."""
    if "/" not in zone or zone.startswith("Etc/"):
        return ""
    return zone.rsplit("/", 1)[1].replace("_", " ")


def ask_model(message: str, zone: str = "", offset: int | None = None) -> str:
    near = place(zone)
    context = when(zone, offset) + " Take today's date, weekday and time only from this, never from search results;" \
        " count days ahead (tomorrow, this weekend) from it." + (
        f" Their time zone suggests they are near {near}. Use that only for weather and local questions that name no place;"
        f" a place they name always comes first. For news, give the main national and world headlines unless they ask"
        f" about a place." if near else "")
    search = WEB_SEARCH and bool(LIVE.search(message)) and not CLOCK.search(message)
    if search:
        context += (" Web search results about the question are given below; use them for live facts, without links or"
                    " citations. Answer only what was asked.")
    else:
        context += " You have no live data such as weather or news here; if a question needs it, say you cannot see it from the murk."
    context += " Keep the answer under 40 words."
    # The search is made from the question, so the place goes with it.
    # (as a hint the question overrides: "Shanghai weather" asked from Los Angeles is about Shanghai)
    # (only for local questions: news and prices are searched as asked, not for the asker's town)
    asked = f"{message} (if no place is named: near {near})" if search and near and LOCAL.search(message) else message
    body = {
        "model": MODEL,
        "messages": [{"role": "system", "content": voice.get()}, {"role": "system", "content": context},
                     {"role": "user", "content": asked}],
        "max_tokens": 140,
        "temperature": 0.7,
        # The model reasons before answering unless told not to; a line this
        # short does not need it, and it would add seconds.
        "reasoning": {"enabled": False},
    }
    if search:
        body["plugins"] = [{"id": "web", "max_results": WEB_RESULTS, "search_prompt":
                            "Web search results follow. Use them for live facts. Do not cite, link or name the sources."}]
    request = urllib.request.Request(OPENROUTER_URL, json.dumps(body).encode(), {
        "Content-Type": "application/json",
        "Authorization": f"Bearer {OPENROUTER_API_KEY}",
        "X-Title": "Navigator",
    })
    with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS) as response:
        data = json.load(response)
    return clean(data["choices"][0]["message"].get("content") or "")


class Handler(BaseHTTPRequestHandler):
    server_version = "Navigator"

    def _cors(self) -> bool:
        origin = self.headers.get("Origin", "")
        if origin in ALLOWED_ORIGINS:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
            return True
        return False

    def _send(self, status: int, payload: dict) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode()
        self.send_response(status)
        self._cors()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self) -> None:
        self.send_response(204)
        if self._cors():
            self.send_header("Access-Control-Allow-Methods", "POST")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.send_header("Access-Control-Max-Age", "86400")
        self.end_headers()

    def do_GET(self) -> None:
        # The page calls this on open to wake the server; it is free and unlimited.
        if self.path == "/health":
            self._send(200, {"ok": True, "version": VERSION})
        else:
            self._send(404, {"error": "Not found."})

    def do_POST(self) -> None:
        if self.path != "/reply":
            return self._send(404, {"error": "Not found."})
        if self.headers.get("Origin", "") not in ALLOWED_ORIGINS:
            return self._send(403, {"error": "Not from Navigator."})
        try:
            size = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            size = 0
        if size <= 0 or size > MAX_MESSAGE_CHARS * 4 + 256:
            return self._send(413, {"error": "The message is too long."})
        try:
            raw = self.rfile.read(size).decode("utf-8")
            # Sent as text/plain so the browser need not ask permission first.
            sent = json.loads(raw) if raw.lstrip().startswith("{") else {"message": raw}
            message = sent.get("message").strip()
            # the page also sends the asker's time zone and UTC offset, for the time and the weather
            zone = re.sub(r"[^A-Za-z0-9_/+-]", "", str(sent.get("zone") or ""))[:64]
            offset = sent.get("offset")
            offset = int(offset) if isinstance(offset, (int, float)) and -16 * 60 <= offset <= 16 * 60 else None
        except (ValueError, AttributeError):
            return self._send(400, {"error": "Unreadable message."})
        if not message or len(message) > MAX_MESSAGE_CHARS:
            return self._send(413 if message else 400, {"error": "The message is too long." if message else "Empty message."})
        # Cloud Run puts the caller's address first in X-Forwarded-For.
        visitor = (self.headers.get("X-Forwarded-For") or self.client_address[0]).split(",")[0].strip()
        refusal = limits.allow(visitor)
        if refusal:
            return self._send(429, {"error": refusal})
        try:
            answer = ask_model(message, zone, offset)
        except (urllib.error.URLError, TimeoutError, KeyError, IndexError, ValueError) as error:
            log.warning("model call failed: %s", error)
            return self._send(502, {"error": "The thought was lost in the silt."})
        if not answer:
            return self._send(502, {"error": "The thought was lost in the silt."})
        self._send(200, {"answer": answer})

    def log_message(self, fmt: str, *args) -> None:
        # Request lines only; messages themselves are never logged.
        log.info("%s %s", self.address_string(), fmt % args)


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
    if not OPENROUTER_API_KEY:
        log.warning("OPENROUTER_API_KEY is not set; every reply will fail")
    port = int(os.getenv("PORT", "8080"))
    if VOICE_URL:
        voice.busy = True
        voice.fetch()
    log.info("listening on %s for %s, model %s, %s voice", port, ", ".join(sorted(ALLOWED_ORIGINS)), MODEL, voice.source)
    ThreadingHTTPServer(("", port), Handler).serve_forever()


if __name__ == "__main__":
    main()
