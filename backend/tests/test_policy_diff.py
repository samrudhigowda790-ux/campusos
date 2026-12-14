from app.services.policy_diff_service import compute_deterministic_diff


def test_deterministic_policy_diff_detects_added_removed_modified():
    base = (
        "Attendance must be 75%.\n"
        "Anchor line one.\n"
        "Old rule to remove.\n"
        "Late submission penalty is 10%."
    )
    target = (
        "Attendance must be 80%.\n"
        "Anchor line one.\n"
        "Late submission penalty is 10%.\n"
        "New medical exemption clause."
    )

    diff = compute_deterministic_diff(base, target)
    assert diff.modified_count >= 1
    assert diff.added_count >= 1
    assert diff.removed_count >= 1
    change_types = {item.change_type for item in diff.items}
    assert change_types == {"modified", "removed", "added"}
