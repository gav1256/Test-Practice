"""Runs the server with a stand-in notebook. No Google account is used."""
import asyncio, sys, types, unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent.parent / "server"))
import main
from fastmcp import Client
from fastmcp.exceptions import ToolError
import notebooklm_tools.services.notebooks as nbs, notebooklm_tools.services.sources as srcs

LONG = "é" * 170_000
def fake_list(c, n): print("noise on stdout"); return {"notebooks": [{"id": "nb-12345678", "title": "Bio", "source_count": 2}]}
def fake_get(c, i): return {"title": "Bio", "sources": [{"id": "src-12345678", "title": "Ch 4", "url": None}]}
def fake_text(c, i):
    if i == "src-expired1": raise RuntimeError("Authentication expired")
    if i == "src-broken12": raise RuntimeError("boom secret-cookie")
    return {"content": LONG}

async def call(name, **a):
    async with Client(main.mcp) as c:
        return (await c.call_tool(name, a)).data

class T(unittest.TestCase):
    def setUp(self):
        self.saved = nbs.list_notebooks, nbs.get_notebook, srcs.get_source_content, main._get_client
        nbs.list_notebooks, nbs.get_notebook, srcs.get_source_content = fake_list, fake_get, fake_text
        main._get_client = lambda: object()
    def tearDown(self):
        nbs.list_notebooks, nbs.get_notebook, srcs.get_source_content, main._get_client = self.saved
    def test_reads(self):
        self.assertEqual(asyncio.run(call("list_notebooks"))["notebooks"][0]["title"], "Bio")
        self.assertEqual(asyncio.run(call("list_sources", notebook_id="nb-12345678"))["sources"][0]["title"], "Ch 4")
        ps = [asyncio.run(call("read_source", source_id="src-12345678", part=i)) for i in (1, 2, 3)]
        self.assertEqual("".join(p["text"] for p in ps), LONG); self.assertEqual(ps[0]["parts"], 3)
    def test_errors(self):
        for i, want in (("src-expired1", "Sign in again"), ("src-broken12", "Try again"), ("../x", "not valid")):
            with self.assertRaises(ToolError) as e: asyncio.run(call("read_source", source_id=i))
            self.assertIn(want, str(e.exception)); self.assertNotIn("cookie", str(e.exception))
    def test_only_reads(self):
        async def names():
            async with Client(main.mcp) as c: return {t.name for t in await c.list_tools()}
        self.assertEqual(asyncio.run(names()), {"notebooks_status", "notebooks_sign_in", "notebooks_sign_out", "list_notebooks", "list_sources", "read_source"})

class SignedOut(unittest.TestCase):
    def test_signed_out(self):
        main._auth = lambda: types.SimpleNamespace(profile_exists=lambda: False)
        self.assertFalse(asyncio.run(call("notebooks_status"))["signedIn"])
        with self.assertRaises(ToolError) as e: asyncio.run(call("list_notebooks"))
        self.assertIn("Sign in to Google first", str(e.exception))
unittest.main()
