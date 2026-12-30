"""Read-only MCP server for the Practice test grader page.

Reads the sources in the user's own Gemini notebooks through the open source
package notebooklm-mcp-cli (MIT), pinned to one version. That package is
unofficial: it uses the user's signed-in Google session. The login is kept by
the package on this computer, in its own profile and in the system's protected
storage. This server never returns it, and it offers no way to change, add or
delete anything in a notebook.
"""
import contextlib
import re
import subprocess
import sys
import threading

from fastmcp import FastMCP
from fastmcp.exceptions import ToolError

PROFILE = "practice-test"
PART = 80_000  # characters returned per call
ID = re.compile(r"^[A-Za-z0-9_-]{8,80}$")
READ = {"readOnlyHint": True, "openWorldHint": True}

mcp = FastMCP("practice-test-notebooks")
_lock = threading.Lock()
_client = None
_login = None
_text = {}


def _auth():
    from notebooklm_tools.services.auth import AuthManager

    return AuthManager(PROFILE)


def _get_client():
    global _client
    with _lock:
        if _client is None:
            auth = _auth()
            if not auth.profile_exists():
                raise ToolError("Sign in to Google first.")
            from notebooklm_tools.core.client import NotebookLMClient

            p = auth.load_profile()
            _client = NotebookLMClient(
                cookies=p.cookies,
                csrf_token=p.csrf_token or "",
                session_id=p.session_id or "",
                build_label=p.build_label or "",
                base_host=p.base_host or "",
                profile_name=PROFILE,
                auth_revision=getattr(p, "revision", None),
                is_env_auth=False,
            )
        return _client


def _call(fn, *args):
    """Runs a read. Keeps stdout clean, because MCP messages travel on it."""
    global _client
    try:
        with contextlib.redirect_stdout(sys.stderr):
            return fn(_get_client(), *args)
    except ToolError:
        raise
    except Exception as e:
        chain, names = e, ""
        while chain:
            names += f"{type(chain).__name__} {chain} "
            chain = chain.__cause__
        _client = None
        if re.search(r"auth|401|403|expired|sign.?in|login", names, re.I):
            raise ToolError("Your Google sign-in ended. Sign in again.") from None
        raise ToolError("Google did not return that. Try again in a minute.") from None


def _check(value):
    if not ID.match(value or ""):
        raise ToolError("That ID is not valid.")
    return value


@mcp.tool(annotations=READ)
def notebooks_status() -> dict:
    """Says whether a Google account is signed in on this computer for reading notebooks."""
    waiting = _login is not None and _login.poll() is None
    failed = _login is not None and not waiting and _login.returncode != 0
    signed_in, email = False, ""
    if not waiting:
        try:
            with contextlib.redirect_stdout(sys.stderr):
                auth = _auth()
                if auth.profile_exists():
                    email, signed_in = auth.load_profile().email or "", True
        except Exception:
            signed_in = False
    return {"signedIn": signed_in, "email": email, "waiting": waiting,
            "error": "The Google sign-in was not finished. Try again." if failed else ""}


@mcp.tool(annotations={"readOnlyHint": False, "destructiveHint": False, "openWorldHint": True})
def notebooks_sign_in() -> dict:
    """Opens a separate browser window so the user can sign in to their own Google account.
    Use only when the user asks to connect their notebooks."""
    global _login, _client
    if _login is None or _login.poll() is not None:
        _client = None
        flags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
        cmd = [sys.executable, "-m", "notebooklm_tools.cli.main", "login", "--profile", PROFILE]
        if not _auth().profile_exists():
            cmd += ["--storage", "protected"]
        _login = subprocess.Popen(cmd, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                                  stderr=subprocess.DEVNULL, creationflags=flags)
    return {"opened": True}


@mcp.tool(annotations={"readOnlyHint": False, "destructiveHint": True, "openWorldHint": False})
def notebooks_sign_out() -> dict:
    """Deletes the Google login this connector saved on this computer."""
    global _client, _login
    _client, _login = None, None
    _text.clear()
    r = subprocess.run([sys.executable, "-m", "notebooklm_tools.cli.main", "login", "profile", "delete",
                        PROFILE, "--confirm"], stdin=subprocess.DEVNULL, capture_output=True, timeout=60)
    return {"signedOut": r.returncode == 0 or not _auth().profile_exists()}


@mcp.tool(annotations=READ)
def list_notebooks() -> dict:
    """Lists the user's Gemini notebooks."""
    from notebooklm_tools.services.notebooks import list_notebooks as run

    items = _call(run, 200)["notebooks"]
    return {"notebooks": [{"id": n["id"], "title": n["title"] or "Untitled", "sources": n["source_count"]} for n in items]}


@mcp.tool(annotations=READ)
def list_sources(notebook_id: str) -> dict:
    """Lists the sources in one notebook."""
    from notebooklm_tools.services.notebooks import get_notebook as run

    nb = _call(run, _check(notebook_id))
    return {"title": nb["title"], "sources": [{"id": s["id"], "title": s["title"] or "Untitled"} for s in nb["sources"]]}


@mcp.tool(annotations=READ)
def read_source(source_id: str, part: int = 1) -> dict:
    """Reads the stored text of one source, in parts if it is long."""
    from notebooklm_tools.services.sources import get_source_content as run

    if part < 1:
        raise ToolError("Parts start at 1.")
    if _check(source_id) not in _text or part == 1:
        if len(_text) > 8:
            _text.clear()
        _text[source_id] = _call(run, source_id)["content"] or ""
    text = _text[source_id]
    return {"text": text[(part - 1) * PART: part * PART], "part": part, "parts": max(1, -(-len(text) // PART))}


if __name__ == "__main__":
    mcp.run(show_banner=False)
