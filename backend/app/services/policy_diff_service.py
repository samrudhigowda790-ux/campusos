from dataclasses import dataclass
from difflib import SequenceMatcher


@dataclass
class DiffItem:
    change_type: str  # 'added' | 'removed' | 'modified'
    base_text: str | None
    target_text: str | None
    base_line_range: str | None
    target_line_range: str | None


@dataclass
class PolicyDiffResult:
    added_count: int
    removed_count: int
    modified_count: int
    items: list[DiffItem]


def compute_deterministic_diff(base_text: str, target_text: str) -> PolicyDiffResult:
    """Compute deterministic line-level differences between two policy texts."""
    base_lines = [line.strip() for line in base_text.splitlines() if line.strip()]
    target_lines = [line.strip() for line in target_text.splitlines() if line.strip()]

    matcher = SequenceMatcher(None, base_lines, target_lines)
    items: list[DiffItem] = []
    added_count = 0
    removed_count = 0
    modified_count = 0

    for tag, i1, i2, j1, j2 in matcher.get_opcodes():
        if tag == "equal":
            continue
        if tag == "insert":
            added_count += j2 - j1
            items.append(
                DiffItem(
                    change_type="added",
                    base_text=None,
                    target_text="\n".join(target_lines[j1:j2]),
                    base_line_range=None,
                    target_line_range=f"L{j1 + 1}-L{j2}",
                )
            )
        elif tag == "delete":
            removed_count += i2 - i1
            items.append(
                DiffItem(
                    change_type="removed",
                    base_text="\n".join(base_lines[i1:i2]),
                    target_text=None,
                    base_line_range=f"L{i1 + 1}-L{i2}",
                    target_line_range=None,
                )
            )
        elif tag == "replace":
            modified_count += max(i2 - i1, j2 - j1)
            items.append(
                DiffItem(
                    change_type="modified",
                    base_text="\n".join(base_lines[i1:i2]),
                    target_text="\n".join(target_lines[j1:j2]),
                    base_line_range=f"L{i1 + 1}-L{i2}",
                    target_line_range=f"L{j1 + 1}-L{j2}",
                )
            )

    return PolicyDiffResult(
        added_count=added_count,
        removed_count=removed_count,
        modified_count=modified_count,
        items=items,
    )
