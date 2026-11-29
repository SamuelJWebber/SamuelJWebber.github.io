"""Keep the published tree well inside GitHub Pages' 1 GB site limit."""

from __future__ import annotations

from pathlib import Path
import subprocess
import unittest

REPO_ROOT = Path(__file__).resolve().parent.parent
MAX_TREE_BYTES = 800 * 1024 * 1024
MAX_FILE_BYTES = 50 * 1024 * 1024


class TestSizeBudget(unittest.TestCase):
    """Fail before the site nears the Pages limit (386.7 MB, largest file 15.1 MB on 2026-11-29)."""

    def test_tracked_tree_and_largest_file_within_budget(self) -> None:
        out = subprocess.run(
            ["git", "ls-tree", "-r", "-l", "HEAD"],
            cwd=REPO_ROOT,
            check=True,
            capture_output=True,
            text=True,
        ).stdout
        total = 0
        biggest = (0, "")
        for line in out.splitlines():
            meta, path = line.split("\t", 1)
            size_field = meta.split()[3]
            size = 0 if size_field == "-" else int(size_field)
            total += size
            biggest = max(biggest, (size, path))
        self.assertLessEqual(total, MAX_TREE_BYTES, f"Tracked tree is {total / 1e6:.1f} MB")
        self.assertLessEqual(
            biggest[0], MAX_FILE_BYTES, f"{biggest[1]} is {biggest[0] / 1e6:.1f} MB"
        )


if __name__ == "__main__":
    unittest.main()
