"""Penghubung lokal: membaca lagu dari kontrol media Windows, lalu mengambil liriknya.

Hanya mendengarkan di 127.0.0.1. Tidak memakai Spotify Web API dan tidak merekam audio.
"""
import argparse
import asyncio
import json
import re
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LRCLIB = "https://lrclib.net/api/"
AGENT = "PanggungLirik/0.1"


class PositionTracker:
    """Menghitung posisi lagu saat ini dari laporan pemutar yang datang sesekali."""

    def __init__(self):
        self.key = None
        self.changed_at = None

    def position(self, key, reported, updated_at, now, playing, duration):
        if key != self.key:
            # Lagu pertama bisa sudah berjalan, jadi laporan posisinya dipercaya.
            self.changed_at = now if self.key is not None else None
            self.key = key
        base, since = reported, updated_at
        if self.changed_at and updated_at < self.changed_at - 1.5:
            # Laporan ini masih milik lagu sebelumnya.
            base, since = 0.0, self.changed_at
        value = base + (max(0.0, now - since) if playing else 0.0)
        return max(0.0, min(value, duration) if duration else value)


class WindowsPlayer:
    def __init__(self, any_player=False):
        self.any_player = any_player
        self.state = {"active": False}
        self.tracker = PositionTracker()
        threading.Thread(target=lambda: asyncio.run(self.watch()), daemon=True).start()

    def snapshot(self):
        s = dict(self.state)
        if s.get("playing"):
            s["position"] += time.time() - s["read_at"]
        s.pop("read_at", None)
        return s

    async def watch(self):
        try:
            from winrt.windows.media.control import (
                GlobalSystemMediaTransportControlsSessionManager as Manager,
                GlobalSystemMediaTransportControlsSessionPlaybackStatus as Status,
            )
            manager = await Manager.request_async()
        except Exception as e:
            self.state = {"active": False, "error": f"Kontrol media Windows tidak bisa dibuka: {e}"}
            return
        while True:
            try:
                self.state = await self.read(manager, Status)
            except Exception as e:  # sesi bisa hilang saat Spotify ditutup
                self.state = {"active": False}
                print("Gagal membaca pemutar, dicoba lagi:", e)
            await asyncio.sleep(0.4)

    async def read(self, manager, Status):
        sessions = list(manager.get_sessions())
        session = next((s for s in sessions if "spotify" in s.source_app_user_model_id.lower()), None)
        if session is None and self.any_player:
            session = manager.get_current_session()
        if session is None:
            return {"active": False}
        media = await session.try_get_media_properties_async()
        if media is None or not media.title:
            return {"active": False}
        line = session.get_timeline_properties()
        playing = session.get_playback_info().playback_status == Status.PLAYING
        now = datetime.now(timezone.utc).timestamp()
        duration = (line.end_time - line.start_time).total_seconds()
        key = (media.title, media.artist, media.album_title)
        position = self.tracker.position(
            key, line.position.total_seconds(), line.last_updated_time.timestamp(), now, playing, duration)
        return {"active": True, "title": media.title, "artist": media.artist, "album": media.album_title,
                "duration": duration, "position": position, "playing": playing, "read_at": time.time()}


class SimulatedPlayer:
    """Pengganti Spotify untuk mencoba penghubung di komputer mana pun."""

    songs = [("Kota dari Suara", 90.0), ("Lagu Tanpa Lirik", 20.0)]

    def __init__(self):
        self.started = time.time()

    def snapshot(self):
        t = (time.time() - self.started) % sum(d for _, d in self.songs)
        for title, duration in self.songs:
            if t < duration:
                break
            t -= duration
        return {"active": True, "title": title, "artist": "Simulasi", "album": "", "duration": duration,
                "position": t, "playing": True}


def safe_name(text):
    return re.sub(r'[<>:"/\\|?*\x00-\x1f]', "_", text).strip(" .")


def simplify(title):
    """Buang tambahan versi, misalnya ' - Remastered 2011' atau '(feat. X)'."""
    title = re.sub(r"\s*[(\[](feat|ft|with|remaster)[^)\]]*[)\]]", "", title, flags=re.I)
    return re.sub(r"\s+-\s+.*(remaster|version|edit|mix|live).*$", "", title, flags=re.I).strip()


def pick(results, duration):
    """Pilih lirik bersinkron dengan durasi terdekat; beda lebih dari 3 detik ditolak."""
    good = [r for r in results if r.get("syncedLyrics")]
    if duration:
        good = [r for r in good if abs((r.get("duration") or 0) - duration) <= 3]
        good.sort(key=lambda r: abs((r.get("duration") or 0) - duration))
    return good[0] if good else None


def fetch(path, params):
    url = LRCLIB + path + "?" + urllib.parse.urlencode(params)
    request = urllib.request.Request(url, headers={"User-Agent": AGENT})
    try:
        with urllib.request.urlopen(request, timeout=20) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        if e.code == 404:
            return None
        raise


class Lyrics:
    def __init__(self, folder, get=fetch):
        self.folder, self.get, self.cache = folder, get, {}

    def find(self, title, artist, album="", duration=0.0):
        for name in (f"{artist} - {title}.lrc", f"{title}.lrc"):
            path = self.folder / safe_name(name)
            if path.is_file():
                return {"synced": path.read_text(encoding="utf-8-sig"), "source": "berkas lokal"}
        key = (title, artist, album, round(duration))
        if key not in self.cache:
            try:
                self.cache[key] = self.search(title, artist, album, duration)
            except (OSError, ValueError) as e:
                print("LRCLIB tidak bisa dihubungi:", e)
                return {"error": "Layanan lirik tidak bisa dihubungi."}
        return self.cache[key]

    def search(self, title, artist, album, duration):
        exact = {"track_name": title, "artist_name": artist}
        if album:
            exact["album_name"] = album
        if 1 <= duration <= 3600:
            exact["duration"] = round(duration)
        found = self.get("get", exact)
        if found and found.get("instrumental"):
            return {"error": "Lagu ini instrumental, jadi tidak ada lirik."}
        if not (found and found.get("syncedLyrics")):
            first_artist = re.split(r"[,;]| & ", artist)[0].strip()
            found = pick(self.get("search", {"track_name": simplify(title), "artist_name": first_artist}) or [], duration)
        if not found:
            return {"error": "Lirik bersinkron waktu belum tersedia untuk lagu ini."}
        return {"synced": found["syncedLyrics"], "source": "LRCLIB"}


class Handler(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript"}

    def __init__(self, *args, player, lyrics, **kw):
        self.player, self.lyrics = player, lyrics
        super().__init__(*args, directory=str(ROOT / "web"), **kw)

    def do_GET(self):
        # Menolak situs lain yang mencoba menyamar lewat DNS.
        if (self.headers.get("Host") or "").split(":")[0] != "127.0.0.1":
            return self.send_error(403)
        url = urllib.parse.urlsplit(self.path)
        if url.path == "/api/now":
            return self.reply(self.player.snapshot())
        if url.path == "/api/lyrics":
            q = {k: v[0] for k, v in urllib.parse.parse_qs(url.query).items()}
            try:
                duration = float(q.get("duration") or 0)
            except ValueError:
                return self.send_error(400)
            return self.reply(self.lyrics.find(q.get("title", ""), q.get("artist", ""), q.get("album", ""), duration))
        super().do_GET()

    def reply(self, data):
        body = json.dumps(data, ensure_ascii=False).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, *args):
        pass


def make_server(port, player, lyrics):
    return ThreadingHTTPServer(("127.0.0.1", port), partial(Handler, player=player, lyrics=lyrics))


def main():
    ap = argparse.ArgumentParser(description="Penghubung Panggung Lirik")
    ap.add_argument("--port", type=int, default=8765)
    ap.add_argument("--simulasi", action="store_true", help="pakai pemutar tiruan, tanpa Spotify")
    ap.add_argument("--semua-pemutar", action="store_true", help="terima pemutar lain bila Spotify tidak ada")
    ap.add_argument("--buka", action="store_true", help="buka browser otomatis")
    a = ap.parse_args()
    player = SimulatedPlayer() if a.simulasi else WindowsPlayer(a.semua_pemutar)
    server = make_server(a.port, player, Lyrics(ROOT / "lirik"))
    address = f"http://127.0.0.1:{a.port}/"
    print("Panggung Lirik berjalan di", address, "(Ctrl+C untuk berhenti)")
    if a.buka:
        import webbrowser
        webbrowser.open(address)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
