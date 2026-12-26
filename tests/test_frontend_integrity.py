#!/usr/bin/env python
# -*- coding:utf-8 -*-
"""
轻量前后端静态完整性自检（零额外依赖，随 pytest 自动运行）：
1. 所有非压缩 JS 通过 node --check 语法检查；
2. JS class 内的 this.xxx() 调用必须指向已定义的方法或属性（防止重试分支方法名拼错）；
3. HTML 引用的本地 JS / CSS / 图标文件均真实存在；
4. analytics/ 下无 Python 3.10+ 类型注解语法（生产容器为 Python 3.9）。
"""

import ast
import pathlib
import re
import shutil
import subprocess
from typing import List, Set, Tuple

import pytest

ROOT = pathlib.Path(__file__).resolve().parent.parent
WEB_DIR = ROOT / "web"
ANALYTICS_DIR = ROOT / "analytics"
BUILTIN_OBJECT_METHODS = {"toString", "valueOf", "hasOwnProperty"}
LOCAL_ASSET_RE = re.compile(r"""<(?:script[^>]+src|link[^>]+href)=["']([^"']+)["']""", re.IGNORECASE)
INLINE_HTML_HANDLER_RE = re.compile(r"""\bon[a-z]+\s*=\s*(?:"[^"]*"|'[^']*')""", re.IGNORECASE)
LOWERCASE_GENERIC_NAMES = {"dict", "list", "tuple", "set", "frozenset", "type"}


def _strip_comments_and_inline_handlers(src: str) -> str:
    """移除 JS 注释与内联 HTML 事件属性（避免 onclick=\"this.closest()\" 误报）"""
    cleaned = INLINE_HTML_HANDLER_RE.sub("", src)
    out: List[str] = []
    i = 0
    n = len(cleaned)
    while i < n:
        ch = cleaned[i]
        nxt = cleaned[i + 1] if i + 1 < n else ""
        if ch == "/" and nxt == "/":
            nl = cleaned.find("\n", i)
            i = n if nl == -1 else nl
            continue
        if ch == "/" and nxt == "*":
            end = cleaned.find("*/", i + 2)
            i = n if end == -1 else end + 2
            continue
        out.append(ch)
        i += 1
    return "".join(out)


def _iter_js_class_sections(code: str) -> List[Tuple[str, str]]:
    """按顶层 `class Name {` 声明切分（避免正则字面量干扰花括号配对）"""
    matches = list(re.finditer(r"(?m)^class\s+(\w+)\b[^{]*\{", code))
    sections: List[Tuple[str, str]] = []
    for idx, m in enumerate(matches):
        name = m.group(1)
        start = m.end()
        end = matches[idx + 1].start() if idx + 1 < len(matches) else len(code)
        sections.append((name, code[start:end]))
    return sections


def _iter_non_min_js_files() -> List[pathlib.Path]:
    return sorted(
        f for f in (WEB_DIR / "js").rglob("*.js") if not f.name.endswith(".min.js")
    )


def test_all_js_files_pass_node_syntax_check() -> None:
    node = shutil.which("node")
    if not node:
        pytest.skip("node not installed")

    failures: List[str] = []
    for js_file in _iter_non_min_js_files():
        proc = subprocess.run(
            [node, "--check", str(js_file)],
            capture_output=True,
            text=True,
            check=False,
        )
        if proc.returncode != 0:
            failures.append(f"{js_file.relative_to(ROOT)}: {proc.stderr.strip()}")

    assert not failures, "JS syntax check failed:\n" + "\n".join(failures)


def test_js_classes_do_not_call_undefined_this_methods() -> None:
    issues: List[str] = []
    method_def_re = re.compile(
        r"(?m)^\s{2,4}(?:async\s+|static\s+|get\s+|set\s+)?([A-Za-z_$][\w$]*)\s*\([^)]*\)\s*\{"
    )
    prop_assign_re = re.compile(r"\bthis\.([A-Za-z_$][\w$]*)\s*=")
    this_call_re = re.compile(r"\bthis\.([A-Za-z_$][\w$]*)\s*\(")

    for js_file in _iter_non_min_js_files():
        raw = js_file.read_text(encoding="utf-8")
        cleaned = _strip_comments_and_inline_handlers(raw)
        for cls_name, body in _iter_js_class_sections(cleaned):
            defined: Set[str] = set(method_def_re.findall(body))
            defined.update(prop_assign_re.findall(body))
            calls: Set[str] = set(this_call_re.findall(body))
            missing = sorted(calls - defined - BUILTIN_OBJECT_METHODS)
            if missing:
                issues.append(
                    f"{js_file.relative_to(ROOT)} :: class {cls_name} -> {missing}"
                )

    assert not issues, "Undefined this.*() calls found:\n" + "\n".join(issues)


def test_html_local_asset_references_exist() -> None:
    missing: List[str] = []
    for html_name in ("index.html", "about.html", "privacy.html"):
        html_path = WEB_DIR / html_name
        if not html_path.exists():
            continue
        content = html_path.read_text(encoding="utf-8")
        for ref in LOCAL_ASSET_RE.findall(content):
            if ref.startswith(("http://", "https://", "//", "data:", "mailto:")):
                continue
            clean = ref.split("?", 1)[0].split("#", 1)[0]
            if not clean:
                continue
            target = WEB_DIR / clean.lstrip("/")
            if not target.exists():
                missing.append(f"{html_name}: {ref}")

    assert not missing, "Missing local HTML asset references:\n" + "\n".join(missing)


def _find_py310_annotations(node: ast.AST, py_file: pathlib.Path, issues: List[str]) -> None:
    for sub in ast.walk(node):
        if isinstance(sub, ast.BinOp) and isinstance(sub.op, ast.BitOr):
            issues.append(f"{py_file.relative_to(ROOT)}:{sub.lineno}: union syntax (X | Y)")
        elif isinstance(sub, ast.Subscript) and isinstance(sub.value, ast.Name):
            if sub.value.id in LOWERCASE_GENERIC_NAMES:
                issues.append(f"{py_file.relative_to(ROOT)}:{sub.lineno}: PEP 585 generic ({sub.value.id}[...])")


def test_no_python_310_type_syntax_in_analytics() -> None:
    issues: List[str] = []
    for py_file in sorted(ANALYTICS_DIR.rglob("*.py")):
        tree = ast.parse(py_file.read_text(encoding="utf-8"), filename=str(py_file))
        for node in ast.walk(tree):
            if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
                if node.returns is not None:
                    _find_py310_annotations(node.returns, py_file, issues)
                all_args = list(node.args.posonlyargs) + list(node.args.args) + list(node.args.kwonlyargs)
                if node.args.vararg:
                    all_args.append(node.args.vararg)
                if node.args.kwarg:
                    all_args.append(node.args.kwarg)
                for arg in all_args:
                    if arg.annotation is not None:
                        _find_py310_annotations(arg.annotation, py_file, issues)
            elif isinstance(node, ast.AnnAssign) and node.annotation is not None:
                _find_py310_annotations(node.annotation, py_file, issues)

    assert not issues, "Python 3.10+ type syntax found (breaks Python 3.9 Docker):\n" + "\n".join(issues)
