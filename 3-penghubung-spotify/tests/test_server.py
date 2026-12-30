import json, sys, tempfile, threading, unittest, urllib.error, urllib.request
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "bridge"))
from server import Lyrics, PositionTracker, SimulatedPlayer, make_server, pick, simplify


class Position(unittest.TestCase):
    def test_playing_paused_and_clamped(self):
        t = PositionTracker()
        self.assertEqual(t.position("a", 10, 100, 105, True, 200), 15)
        self.assertEqual(t.position("a", 10, 100, 105, False, 200), 10)
        self.assertEqual(t.position("a", 199, 100, 105, True, 200), 200)

    def test_old_report_is_ignored_after_track_change(self):
        t = PositionTracker()
        t.position("a", 180, 100, 105, True, 200)
        self.assertEqual(t.position("b", 180, 100, 110, True, 240), 0)
        self.assertEqual(t.position("b", 180, 100, 112, True, 240), 2)
        self.assertEqual(t.position("b", 3, 113, 114, True, 240), 4)


class Search(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)

    def test_simplify(self):
        self.assertEqual(simplify("Lagu - Remastered 2011"), "Lagu")
        self.assertEqual(simplify("Lagu (feat. Seseorang)"), "Lagu")
        self.assertEqual(simplify("Lagu - Bagian Dua"), "Lagu - Bagian Dua")

    def test_pick_rejects_other_duration(self):
        rows = [{"duration": 250, "syncedLyrics": "x"}, {"duration": 201, "syncedLyrics": "y"}]
        self.assertEqual(pick(rows, 200)["syncedLyrics"], "y")
        self.assertIsNone(pick(rows, 100))

    def test_fallback_and_local_file(self):
        calls = []
        def get(path, params):
            calls.append((path, params))
            return None if path == "get" else [{"duration": 100, "syncedLyrics": "[00:01.00]a"}]
        l = Lyrics(Path(self.dir.name), get)
        self.assertEqual(l.find("T - Live", "A, B", "", 100.4)["source"], "LRCLIB")
        self.assertEqual(calls[1], ("search", {"track_name": "T", "artist_name": "A"}))
        l.find("T - Live", "A, B", "", 100.4)
        self.assertEqual(len(calls), 2)
        (Path(self.dir.name) / "A_B - T.lrc").write_text("lokal", encoding="utf-8")
        self.assertEqual(l.find("T", "A/B")["synced"], "lokal")

    def test_network_error_is_not_cached(self):
        def get(*_): raise OSError("putus")
        l = Lyrics(Path(self.dir.name), get)
        self.assertIn("error", l.find("T", "A"))
        self.assertEqual(l.cache, {})


class Http(unittest.TestCase):
    def test_api_and_host_check(self):
        with tempfile.TemporaryDirectory() as d:
            s = make_server(0, SimulatedPlayer(), Lyrics(Path(d), lambda *_: None))
            threading.Thread(target=s.serve_forever, daemon=True).start()
            base = f"http://127.0.0.1:{s.server_port}"
            self.assertTrue(json.load(urllib.request.urlopen(base + "/api/now"))["active"])
            with self.assertRaises(urllib.error.HTTPError) as e:
                urllib.request.urlopen(urllib.request.Request(base + "/api/now", headers={"Host": "jahat.example"}))
            self.assertEqual(e.exception.code, 403)
            e.exception.close()
            s.shutdown(); s.server_close()


if __name__ == "__main__":
    unittest.main()
