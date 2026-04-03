# SPDX-License-Identifier: BSD-3-Clause
"""CLI: ``python -m marketlab`` — align (Phase 3) + backtest orchestration."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from marketlab.align.otl_merge import merge_inner_primary_otl_csv
from marketlab.align.session import filter_otl_csv_by_session
from marketlab.backtest.runner import run_otl_core
from marketlab.graph.ir import graph_document_from_dict
from marketlab.graph.dispatch import dispatch_graph_to_manifest
from marketlab.manifest.schema import ExecutionManifest, ManifestNode


def _resolve_feed_path(path: Path, workdir: Path) -> Path:
    """
    Relative paths: first existing file among:

    - ``workdir / path``
    - ``cwd / path``
    - ``cwd / testdata / basename`` (recovers common mistake: wrong ``--workdir`` while
      OTL files live in ``./testdata/`` next to the shell cwd, e.g. ``marketlab/testdata/``).
    """

    if path.is_absolute():
        return path
    candidates = [
        workdir / path,
        Path.cwd() / path,
        Path.cwd() / "testdata" / path.name,
    ]
    for c in candidates:
        if c.is_file():
            return c
    return candidates[0]


def _cmd_align_merge(args: argparse.Namespace) -> int:
    n = merge_inner_primary_otl_csv(args.left, args.right, args.out)
    if n == 0:
        print("No overlapping timestamps; no rows written.", file=sys.stderr)
        return 1
    print(f"Wrote {n} merged rows to {args.out}")
    return 0


def _cmd_align_session_filter(args: argparse.Namespace) -> int:
    n = filter_otl_csv_by_session(
        args.input,
        args.out,
        timezone=args.timezone,
        session_start=args.session_start,
        session_end=args.session_end,
        weekdays_only=args.weekdays_only,
    )
    if n == 0:
        print("No rows passed the session filter.", file=sys.stderr)
        return 1
    print(f"Wrote {n} rows to {args.out}")
    return 0


def _resolve_graph_path(path: Path, workdir: Path) -> Path:
    """Like feed resolution: workdir, cwd, then ``./testdata/<name>``."""

    if path.is_absolute():
        return path
    for c in (workdir / path, Path.cwd() / path, Path.cwd() / "testdata" / path.name):
        if c.is_file():
            return c
    return workdir / path


def _cmd_run_graph(args: argparse.Namespace) -> int:
    """Load ``*.graph.json``, run Python preprocess nodes, compile manifest, run OTL_Core."""

    workdir = Path(args.workdir).resolve()
    workdir.mkdir(parents=True, exist_ok=True)

    gpath = _resolve_graph_path(Path(args.graph), workdir)
    if not gpath.is_file():
        print(
            f"Cannot read --graph {args.graph!s} → tried {gpath}\n"
            f"  cwd={Path.cwd()}",
            file=sys.stderr,
        )
        return 1

    try:
        doc = graph_document_from_dict(json.loads(gpath.read_text(encoding="utf-8")))
    except (json.JSONDecodeError, ValueError) as e:
        print(f"Invalid graph JSON: {e}", file=sys.stderr)
        return 1

    try:
        manifest = dispatch_graph_to_manifest(workdir, doc)
    except (RuntimeError, ValueError) as e:
        print(str(e), file=sys.stderr)
        return 1

    manifest_path = workdir / args.manifest_name
    manifest_path.write_text(
        json.dumps(manifest.to_dict(), indent=2),
        encoding="utf-8",
    )
    print(f"Wrote manifest {manifest_path}")

    out_sig = args.output_signals
    if out_sig and not Path(out_sig).is_absolute():
        out_sig = str(workdir / out_sig)

    result = run_otl_core(
        manifest_path,
        output_signals_path=out_sig,
        cwd=workdir,
    )
    if result.stdout:
        print(result.stdout, end="")
    if result.stderr:
        print(result.stderr, end="", file=sys.stderr)
    print(f"OTL_Core exit code: {result.returncode}")
    return result.returncode


def _cmd_run_two_feed(args: argparse.Namespace) -> int:
    """
    Merge two OTL CSVs, write a minimal manifest + merged feed, run OTL_Core.

    All paths are resolved relative to ``--workdir`` when not absolute.
    """

    workdir = Path(args.workdir).resolve()
    workdir.mkdir(parents=True, exist_ok=True)

    left = _resolve_feed_path(Path(args.left), workdir)
    right = _resolve_feed_path(Path(args.right), workdir)

    if not left.is_file():
        print(
            f"Cannot read --left {args.left!s} → tried {left}\n"
            f"  cwd={Path.cwd()}\n"
            f"  Hint: --workdir is relative to cwd. From repo root use "
            f"--workdir marketlab/testdata; from inside marketlab/ use --workdir testdata.",
            file=sys.stderr,
        )
        return 1
    if not right.is_file():
        print(
            f"Cannot read --right {args.right!s} → tried {right}\n"
            f"  cwd={Path.cwd()}\n"
            f"  Same hint as for --left.",
            file=sys.stderr,
        )
        return 1

    # If both feeds live in the same directory, use it as OTL cwd (recovers wrong --workdir).
    if left.parent.resolve() == right.parent.resolve():
        workdir = left.parent.resolve()

    merged_name = args.merged_name
    merged_path = workdir / merged_name

    n = merge_inner_primary_otl_csv(left, right, merged_path)
    if n == 0:
        print(
            "merge produced 0 rows (no common unix_ts). Check inputs.",
            file=sys.stderr,
        )
        return 1

    shader_arg = Path(args.shader)
    shader_resolved = _resolve_feed_path(shader_arg, workdir)
    if not shader_resolved.is_file():
        print(
            f"Cannot read --shader {args.shader!s} → tried {shader_resolved}",
            file=sys.stderr,
        )
        return 1
    try:
        osl_rel = shader_resolved.relative_to(workdir)
    except ValueError:
        osl_rel = shader_resolved

    feed_id = args.feed_id
    shader_id = args.shader_id

    manifest = ExecutionManifest(
        strategy_name=args.strategy_name,
        version="1",
        execution_order=[feed_id, shader_id],
        nodes=[
            ManifestNode(
                id=shader_id,
                family="shader",
                node_type="surface",
                scope="global",
                osl_file=str(osl_rel).replace("\\", "/"),
            ),
        ],
        data_sources={feed_id: merged_name},
    )

    manifest_path = workdir / args.manifest_name
    manifest_path.write_text(
        json.dumps(manifest.to_dict(), indent=2),
        encoding="utf-8",
    )
    print(f"Wrote manifest {manifest_path}")

    out_sig = args.output_signals
    if out_sig and not Path(out_sig).is_absolute():
        out_sig = str(workdir / out_sig)

    result = run_otl_core(
        manifest_path,
        output_signals_path=out_sig,
        cwd=workdir,
    )
    if result.stdout:
        print(result.stdout, end="")
    if result.stderr:
        print(result.stderr, end="", file=sys.stderr)
    print(f"OTL_Core exit code: {result.returncode}")
    return result.returncode


def _cmd_run_backtest(args: argparse.Namespace) -> int:
    mp = Path(args.manifest).resolve()
    out = args.output_signals
    cwd = Path(args.cwd).resolve() if args.cwd is not None else mp.parent
    result = run_otl_core(
        mp,
        output_signals_path=out,
        cwd=cwd,
    )
    if result.stdout:
        print(result.stdout, end="")
    if result.stderr:
        print(result.stderr, end="", file=sys.stderr)
    return result.returncode


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        prog="marketlab",
        description="MarketLab — OTL alignment (Phase 3) and backtest orchestration.",
    )
    sub = p.add_subparsers(dest="command", required=True)

    align = sub.add_parser("align", help="Align OTL 3-column CSV feeds")
    align_sub = align.add_subparsers(dest="align_cmd", required=True)
    am = align_sub.add_parser(
        "merge",
        help="Inner-join two OTL CSVs on unix_ts (primary = left price/volume)",
    )
    am.add_argument("--left", type=Path, required=True, help="Left OTL CSV")
    am.add_argument("--right", type=Path, required=True, help="Right OTL CSV")
    am.add_argument("-o", "--out", type=Path, required=True, help="Output OTL CSV")
    am.set_defaults(func=_cmd_align_merge)

    sf = align_sub.add_parser(
        "session-filter",
        help="Filter OTL CSV rows by local session window (timezone + HH:MM)",
    )
    sf.add_argument(
        "--input",
        type=Path,
        required=True,
        help="Input OTL 3-column CSV",
    )
    sf.add_argument("-o", "--out", type=Path, required=True, help="Output OTL CSV")
    sf.add_argument(
        "--timezone",
        required=True,
        help="IANA zone, e.g. America/New_York",
    )
    sf.add_argument(
        "--session-start",
        required=True,
        help="Inclusive start time HH:MM (local wall clock in --timezone)",
    )
    sf.add_argument(
        "--session-end",
        required=True,
        help="Inclusive end time HH:MM (same day; overnight not supported)",
    )
    sf.add_argument(
        "--weekdays-only",
        action=argparse.BooleanOptionalAction,
        default=True,
        help="Drop Saturday/Sunday in that timezone (default: true)",
    )
    sf.set_defaults(func=_cmd_align_session_filter)

    run = sub.add_parser("run", help="Run pipelines")
    run_sub = run.add_subparsers(dest="run_cmd", required=True)

    rb = run_sub.add_parser(
        "backtest",
        help="Run OTL_Core on an existing manifest (wrapper for OTL_CORE_EXE)",
    )
    rb.add_argument("--manifest", type=Path, required=True)
    rb.add_argument("--output-signals", type=Path, default=None)
    rb.add_argument(
        "--cwd",
        type=Path,
        default=None,
        help="Subprocess cwd (default: manifest parent)",
    )
    rb.set_defaults(func=_cmd_run_backtest)

    tf = run_sub.add_parser(
        "two-feed",
        help="Merge two OTL CSVs, write manifest, run OTL_Core (Phase 3 orchestration)",
    )
    tf.add_argument(
        "--workdir",
        type=Path,
        required=True,
        help=(
            "Working directory (resolved from shell cwd). "
            "Use testdata when cwd is marketlab/; use marketlab/testdata from repo root."
        ),
    )
    tf.add_argument(
        "--left",
        type=Path,
        required=True,
        help="First OTL CSV (paths relative to workdir unless absolute)",
    )
    tf.add_argument("--right", type=Path, required=True)
    tf.add_argument(
        "--shader",
        type=Path,
        required=True,
        help="Path to .osl file (relative to workdir unless absolute)",
    )
    tf.add_argument(
        "--merged-name",
        default="merged_feed_otl.csv",
        help="Filename for merged feed written under workdir",
    )
    tf.add_argument("--manifest-name", default="phase3_two_feed_manifest.json")
    tf.add_argument(
        "--strategy-name",
        default="phase3_two_feed",
        help="strategy_name in generated manifest",
    )
    tf.add_argument("--feed-id", default="feed_merged", help="data_sources key")
    tf.add_argument("--shader-id", default="sh", help="Shader node id")
    tf.add_argument(
        "--output-signals",
        default="phase3_signals.csv",
        help="Signals CSV path (relative to workdir unless absolute)",
    )
    tf.set_defaults(func=_cmd_run_two_feed)

    rg = run_sub.add_parser(
        "graph",
        help="Run pipeline from a *.graph.json (Python preprocess + OTL_Core)",
    )
    rg.add_argument(
        "--workdir",
        type=Path,
        required=True,
        help="Working directory for relative paths in the graph",
    )
    rg.add_argument(
        "--graph",
        type=Path,
        required=True,
        help="Path to graph JSON (graph_version 1)",
    )
    rg.add_argument(
        "--manifest-name",
        default="dispatch_manifest.json",
        help="Manifest filename written under workdir",
    )
    rg.add_argument(
        "--output-signals",
        default=None,
        help="Signals CSV path (relative to workdir unless absolute)",
    )
    rg.set_defaults(func=_cmd_run_graph)

    return p


def main(argv: list[str] | None = None) -> int:
    argv = argv if argv is not None else sys.argv[1:]
    parser = build_parser()
    args = parser.parse_args(argv)
    return int(args.func(args))


if __name__ == "__main__":
    raise SystemExit(main())
