"""Create and verify uniquely named WPS presentation previews."""

import os
import shutil
import subprocess
import sys
import tempfile
import time
import uuid
from pathlib import Path
from zipfile import ZipFile

from lxml import etree


HERE = Path(__file__).resolve().parent


class _PreviewReleased(RuntimeError):
    """Capture failed before opening the preview or after WPS confirmed closure."""


def _single_slide_copy(source, destination, slide_index):
    if type(slide_index) is not int or slide_index < 1:
        raise ValueError("slide_index must be a positive integer.")
    with ZipFile(source) as original:
        part = "ppt/presentation.xml"
        presentation = etree.fromstring(original.read(part), etree.XMLParser(resolve_entities=False))
        slide_list = presentation.find("{*}sldIdLst")
        slides = [] if slide_list is None else slide_list.findall("{*}sldId")
        if slide_index > len(slides):
            raise ValueError(f"Slide {slide_index} does not exist (presentation has {len(slides)} slides).")
        for index, slide in enumerate(slides, 1):
            if index != slide_index:
                slide_list.remove(slide)
        selected = etree.tostring(presentation, encoding="UTF-8", xml_declaration=True, standalone=True)
        with ZipFile(destination, "x") as snapshot:
            for info in original.infolist():
                snapshot.writestr(info, selected if info.filename == part else original.read(info))


def _paths(state_dir, preview_id):
    try:
        token = uuid.UUID(preview_id)
    except (ValueError, TypeError, AttributeError):
        raise ValueError("Invalid WPS preview_id.") from None
    if token.version != 4 or token.hex != preview_id:
        raise ValueError("Invalid WPS preview_id.")
    directory = Path(state_dir).resolve() / "wps-previews" / preview_id
    return directory, directory / f"FigWeft-preview-{preview_id}.pptx"


def _new_copy(state_dir, source_path, slide_index=None):
    source = Path(source_path).resolve(strict=True)
    preview_id = uuid.uuid4().hex
    directory, path = _paths(state_dir, preview_id)
    directory.mkdir(parents=True, mode=0o700)
    try:
        if slide_index is None:
            shutil.copyfile(source, path)
        else:
            _single_slide_copy(source, path, slide_index)
        # Register only completed copies. The file to operate on is always
        # derived from the generated id, never read from user-supplied paths.
        (directory / "owned").write_text("verify" if slide_index is not None else "refresh", encoding="ascii")
    except Exception:
        shutil.rmtree(directory)
        raise
    return preview_id, path


def _run(command, timeout=15):
    result = subprocess.run(command, capture_output=True, text=True, timeout=timeout)
    if result.returncode:
        raise RuntimeError(result.stderr.strip() or f"{Path(command[0]).name} exited with {result.returncode}")
    return result.stdout.strip()


def _mac(action, path, pid=0):
    return _run(["/usr/bin/osascript", "-l", "JavaScript", str(HERE / "wps-preview-mac.js"),
                 action, path.name, str(pid)])


def _mac_pid(path):
    result = subprocess.run(["/usr/sbin/lsof", "-n", "-a", "-c", "wpsoffice", "-Fp", "--", str(path)],
                            capture_output=True, text=True, timeout=10)
    if result.returncode == 1 and not result.stdout and not result.stderr:
        return None
    if result.returncode:
        raise RuntimeError(result.stderr.strip() or "Could not inspect the WPS preview file.")
    pids = [int(line[1:]) for line in result.stdout.splitlines() if line.startswith("p") and line[1:].isdigit()]
    if len(pids) != 1:
        raise RuntimeError("Could not identify a unique WPS process holding the preview file.")
    return pids[0]


def _windows(action, path, image_path=None):
    command = ["powershell.exe", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass",
               "-File", str(HERE / "wps-preview-win.ps1"), "-Action", action, "-PreviewPath", str(path)]
    if image_path:
        command.extend(["-ImagePath", str(image_path)])
    try:
        result = subprocess.run(command, capture_output=True, text=True, timeout=60)
    except FileNotFoundError as exc:
        raise _PreviewReleased("PowerShell is unavailable.") from exc
    if result.returncode:
        detail = result.stderr.strip() or "WPS COM operation failed."
        if action == "capture" and result.stdout.strip() in ("not-opened", "closed"):
            raise _PreviewReleased(detail)
        raise RuntimeError(detail)
    if result.stdout.strip() != "closed":
        raise RuntimeError("WPS did not confirm that the preview was closed.")


def open_preview(state_dir, source_path, *, open_in_wps):
    preview_id, path = _new_copy(state_dir, source_path)
    try:
        result = open_in_wps(path)
    except Exception as exc:
        raise RuntimeError(f"WPS preview {preview_id} open failed: {exc}") from exc
    return {**result, "preview_id": preview_id, "preview_path": str(path),
            "preview_closed": not result.get("open_dispatched"),
            "preview_copy": True, "working_path": str(source_path)}


def _mac_close(path):
    pid = _mac_pid(path)
    if pid is None:
        return
    # A WPS window may contain unrelated document tabs. Select this exact
    # registered path if it is in the background before addressing its File menu.
    if not _mac("lookup", path, pid):
        _run(["/usr/bin/open", "-g", "-b", "com.kingsoft.wpsoffice.mac", str(path)])
        deadline = time.monotonic() + 5
        while time.monotonic() < deadline and not _mac("lookup", path, pid):
            time.sleep(0.15)
    _mac("close", path, pid)
    deadline = time.monotonic() + 8
    while time.monotonic() < deadline:
        if _mac_pid(path) is None and not _mac("lookup", path, pid):
            return
        time.sleep(0.15)
    raise RuntimeError(f"WPS still has {path.name} open.")


def close_preview(state_dir, preview_id):
    directory, path = _paths(state_dir, preview_id)
    marker = directory / "owned"
    if not marker.is_file():
        raise ValueError("Unknown WPS preview_id.")
    if sys.platform == "darwin":
        _mac_close(path)
    elif sys.platform == "win32":
        _windows("close", path)
    else:
        raise RuntimeError("Closing a WPS preview requires macOS or Windows.")
    if marker.read_text(encoding="ascii") == "verify":
        shutil.rmtree(directory)
    return {"preview_id": preview_id, "path": str(path), "preview_path": str(path),
            "preview_closed": True, "closed": True, "close_verified": True,
            "document_open_verified": False, "file_retained": path.exists()}


def _mac_capture(path, image_path, open_in_wps):
    try:
        _mac("check", path)
    except (OSError, RuntimeError, subprocess.TimeoutExpired) as exc:
        raise _PreviewReleased(str(exc)) from exc
    result = open_in_wps(path)
    if not result.get("open_dispatched"):
        raise _PreviewReleased(result.get("dispatch_error") or "WPS did not open the preview file.")
    deadline = time.monotonic() + 12
    while time.monotonic() < deadline:
        pid = _mac_pid(path)
        window_id = _mac("lookup", path, pid) if pid is not None else ""
        if window_id:
            # WPS sets the window title before the first slide finishes painting.
            time.sleep(0.8)
            if _mac("lookup", path, pid) != window_id:
                continue
            _run(["/usr/sbin/screencapture", "-x", "-o", "-t", "png", "-l", window_id, str(image_path)])
            if _mac("lookup", path, pid) != window_id:
                raise RuntimeError("The selected WPS tab changed during capture.")
            return
        time.sleep(0.2)
    raise RuntimeError(f"Could not locate the WPS window for {path.name}. Check Screen Recording access.")


def verify_slide(state_dir, source_path, slide_index, output_path, *, open_in_wps, overwrite=False):
    output = Path(output_path).expanduser()
    if not output.is_absolute() or output.suffix.lower() != ".png":
        raise ValueError("output_path must be an absolute .png path.")
    if output.exists() and not overwrite:
        raise FileExistsError(f"Output exists: {output}")
    if sys.platform not in ("darwin", "win32"):
        raise RuntimeError("WPS verification requires macOS or Windows.")
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix=".figweft-wps-", dir=output.parent) as temp:
        rendered = Path(temp) / "capture.png"
        preview_id, path = _new_copy(state_dir, source_path, slide_index)
        capture_error = None
        needs_close = sys.platform == "darwin"  # The Windows capture helper also closes its own copy.
        try:
            if sys.platform == "darwin":
                _mac_capture(path, rendered, open_in_wps)
            else:
                _windows("capture", path, rendered)
        except _PreviewReleased as exc:
            capture_error = exc
            needs_close = False
        except Exception as exc:
            capture_error = exc
            needs_close = True
        if needs_close:
            try:
                close_preview(state_dir, preview_id)
            except Exception as exc:
                detail = f"Capture failed: {capture_error}. " if capture_error is not None else ""
                raise RuntimeError(f"{detail}Could not close WPS preview {preview_id}: {exc}") from exc
        else:
            shutil.rmtree(path.parent)
        if capture_error is not None:
            raise RuntimeError(f"WPS capture failed: {capture_error}") from capture_error
        with rendered.open("rb") as image:
            if image.read(8) != b"\x89PNG\r\n\x1a\n":
                raise ValueError("WPS did not produce a PNG image.")
        if overwrite:
            os.replace(rendered, output)
        else:
            os.link(rendered, output)
    return {"output_path": str(output), "mime_type": "image/png", "slide_index": slide_index,
            "preview_id": preview_id, "preview_path": str(path), "preview_closed": True, "closed": True,
            "close_verified": True, "capture_scope": "window" if sys.platform == "darwin" else "slide",
            "renderer": "WPS Presentation", "host_application": "wps"}
