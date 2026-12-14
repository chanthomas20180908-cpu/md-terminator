#!/usr/bin/env python3
"""Build and update the canonical MD Terminator app while retaining its Finder identity."""

import ctypes
import fcntl
import os
from pathlib import Path
import plistlib
import re
import shutil
import subprocess
import sys
import tempfile
import time

APP_NAME = "MD Terminator.app"
EXECUTABLE = "Contents/MacOS/MDTerminator"
BUNDLE_ID = "local.md-terminator.reader"
ROOT = Path(__file__).resolve().parents[1]


def verify(app):
    with (app / "Contents/Info.plist").open("rb") as stream:
        info = plistlib.load(stream)
    if (info.get("CFBundleIdentifier") != BUNDLE_ID or
            info.get("CFBundleExecutable") != "MDTerminator" or
            not os.access(app / EXECUTABLE, os.X_OK)):
        raise ValueError(f"安装路径的应用身份不匹配：{app}")
    requirement = f'=identifier "{BUNDLE_ID}"'
    subprocess.run(["/usr/bin/codesign", "--verify", "--deep", "--strict",
                    "-R", requirement, app], check=True)
    details = subprocess.run(["/usr/bin/codesign", "-d", "--verbose=4", app],
                             check=True, capture_output=True, text=True)
    match = re.search(r"^CDHash=([a-f0-9]+)$", details.stderr, re.MULTILINE)
    if not match:
        raise ValueError(f"无法读取签名 CDHash：{app}")
    return match.group(1)


def running_pids(executable):
    """Resolve live executable paths via libproc; process display names can collide."""
    proc = ctypes.CDLL("/usr/lib/libproc.dylib", use_errno=True)
    capacity = proc.proc_listallpids(None, 0) + 256
    while True:
        pids = (ctypes.c_int * capacity)()
        used = proc.proc_listallpids(pids, ctypes.sizeof(pids))
        if used <= 0:
            raise OSError(ctypes.get_errno(), "无法枚举本机进程")
        if used < capacity:
            break
        capacity *= 2
    path = ctypes.create_string_buffer(4096)
    target = os.path.realpath(executable)
    return [pid for pid in pids[:used]
            if proc.proc_pidpath(pid, path, len(path)) > 0
            and os.path.realpath(os.fsdecode(path.value)) == target]


def wait_for_exit(executable):
    pids = running_pids(executable)
    if pids:
        print(f"已构建新版。请在 MD Terminator 中按 ⌘Q 退出以继续更新（PID {pids}）。",
              flush=True)
    while pids:
        time.sleep(0.5)
        pids = running_pids(executable)


def swap(left, right):
    # Darwin RENAME_SWAP exchanges both directories in one filesystem operation.
    system = ctypes.CDLL(None, use_errno=True)
    if system.renamex_np(os.fsencode(left), os.fsencode(right), 0x00000002):
        number = ctypes.get_errno()
        raise OSError(number, os.strerror(number), str(right))


def check_link(link, target):
    if link.is_symlink() and link.resolve() == target.resolve():
        return True
    if os.path.lexists(link):
        raise ValueError(f"桌面路径已被其他文件占用：{link}")
    return False


def open_app(target):
    subprocess.run(["/usr/bin/open", target], check=True)


def install(source, target, link, launch=open_app):
    desired = verify(source)
    # An installer must not follow an unrelated application symlink.
    if target.is_symlink():
        raise ValueError(f"正式安装位置是符号链接：{target}")
    has_link = check_link(link, target)
    exists = target.exists()
    if exists and verify(target) == desired:
        if not has_link:
            link.symlink_to(target)
        launch(target)
        print(f"应用已是当前构建：{target}")
        return

    stage = Path(tempfile.mkdtemp(prefix=".md-terminator-update-", dir=target.parent))
    staged_app = stage / APP_NAME
    keep_stage = False
    try:
        subprocess.run(["/usr/bin/ditto", source, staged_app], check=True)
        if verify(staged_app) != desired:
            raise ValueError("暂存应用与构建签名不一致")
        if exists:
            wait_for_exit(target / EXECUTABLE)
            swap(staged_app / "Contents", target / "Contents")
        else:
            os.rename(staged_app, target)
        made_link = False
        try:
            if verify(target) != desired:
                raise ValueError("安装后签名与构建不一致")
            if not has_link:
                link.symlink_to(target)
                made_link = True
            launch(target)
        except BaseException:
            try:
                if made_link and check_link(link, target):
                    link.unlink()
                if exists:
                    swap(staged_app / "Contents", target / "Contents")
                else:
                    os.rename(target, staged_app)
            except BaseException:
                keep_stage = True
                print(f"回滚未完成，保留暂存目录：{stage}", file=sys.stderr)
                raise
            raise
        print(f"已安装并打开：{target}")
    finally:
        if not keep_stage:
            shutil.rmtree(stage)


def main():
    if sys.platform != "darwin":
        raise ValueError("本地更新需要 macOS")
    applications = Path.home() / "Applications"
    applications.mkdir(exist_ok=True)
    target = applications / APP_NAME
    desktop = Path.home() / "Desktop" / APP_NAME
    # Keep the lock file inode between runs to avoid splitting concurrent locks.
    flags = os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW
    with os.fdopen(os.open(applications / ".md-terminator-update.lock", flags, 0o600), "r+") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise RuntimeError("另一个 MD Terminator 更新正在运行") from None
        check_link(desktop, target)
        subprocess.run(["npm", "run", "build:mac"], cwd=ROOT, check=True)
        install(ROOT / "dist/macos" / APP_NAME, target, desktop)


if __name__ == "__main__":
    try:
        main()
    except (OSError, RuntimeError, ValueError, subprocess.CalledProcessError) as error:
        sys.exit(f"更新失败：{error}")
