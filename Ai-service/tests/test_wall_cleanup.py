"""The wall-graph clean-up rules (app/services/wall_cleanup.py), each on a
hand-made graph."""

from app.services import wall_cleanup as wc


def norm(pos: wc.Pos, segs: list[wc.Seg]) -> set[tuple[tuple[float, float], tuple[float, float]]]:
    """Segments as unordered pairs of rounded points."""
    out = set()
    for a, b in segs:
        p, q = tuple(round(v, 1) for v in pos[a]), tuple(round(v, 1) for v in pos[b])
        out.add((min(p, q), max(p, q)))
    return out  # type: ignore[return-value]


def test_an_l_corner_chamfer_becomes_a_square_corner():
    pos = [[0.0, 0.0], [100.0, 0.0], [110.0, 10.0], [110.0, 100.0]]
    segs = [(0, 1), (1, 2), (2, 3)]
    segs = wc.collapse_chamfers(pos, segs, max_len=30, snap_deg=8)
    assert norm(pos, segs) == {((0, 0), (110, 0)), ((110, 0), (110, 100))}


def test_a_chamfer_at_a_t_junction_puts_the_stem_square_on_the_wall():
    # A wall along y=0 (split at node 1), the skeleton bending into the stem.
    pos = [[0.0, 0.0], [50.0, 0.0], [100.0, 0.0], [55.0, 8.0], [55.0, 100.0]]
    segs = [(0, 1), (1, 2), (1, 3), (3, 4)]
    segs = wc.collapse_chamfers(pos, segs, max_len=30, snap_deg=8)
    assert norm(pos, segs) == {((0, 0), (55, 0)), ((55, 0), (100, 0)), ((55, 0), (55, 100))}


def test_a_diagonal_spur_off_a_junction_is_dropped_and_long_diagonals_stay():
    # A T at node 1 with a short diagonal spur (1,2) hanging off it; (4,5) a long diagonal wall.
    pos = [[0.0, 0.0], [100.0, 0.0], [110.0, 10.0], [200.0, 0.0], [0.0, 50.0], [200.0, 250.0], [100.0, -100.0]]
    segs = [(0, 1), (1, 3), (1, 6), (1, 2), (4, 5)]
    segs = wc.collapse_chamfers(pos, segs, max_len=30, snap_deg=8)
    assert segs == [(0, 1), (1, 3), (1, 6), (4, 5)]


def test_a_short_diagonal_continuing_one_wall_end_stays():
    # The server's weld may need it to close the corner.
    pos = [[0.0, 0.0], [100.0, 0.0], [110.0, 10.0]]
    assert wc.collapse_chamfers(pos, [(0, 1), (1, 2)], max_len=30, snap_deg=8) == [(0, 1), (1, 2)]


def test_a_jog_between_parallel_walls_is_squared_not_merged():
    # Two horizontal walls 8 px apart, joined by a short diagonal step.
    pos = [[0.0, 0.0], [100.0, 0.0], [106.0, 8.0], [200.0, 8.0]]
    segs = wc.collapse_chamfers(pos, [(0, 1), (1, 2), (2, 3)], max_len=30, snap_deg=8)
    assert segs == [(0, 1), (1, 2), (2, 3)]
    assert pos[1] == [103.0, 0.0] and pos[2] == [103.0, 8.0]  # each wall stays on its own line
    # The same between vertical walls.
    vpos = [[0.0, 0.0], [0.0, 100.0], [8.0, 106.0], [8.0, 200.0]]
    wc.collapse_chamfers(vpos, [(0, 1), (1, 2), (2, 3)], max_len=30, snap_deg=8)
    assert vpos[1] == [0.0, 103.0] and vpos[2] == [8.0, 103.0]


def test_without_axis_walls_at_both_ends_a_diagonal_stays():
    pos = [[0.0, 0.0], [10.0, 10.0], [-100.0, 60.0], [110.0, -50.0]]
    segs = [(0, 1), (2, 0), (1, 3)]
    assert wc.collapse_chamfers(pos, list(segs), max_len=30, snap_deg=8) == segs
    assert pos[0] == [0.0, 0.0]


def test_collapsing_drops_duplicate_and_zero_length_segments():
    # A square corner reached twice: the chamfer and a second copy of it.
    pos = [[0.0, 0.0], [100.0, 0.0], [110.0, 10.0], [110.0, 100.0]]
    segs = wc.collapse_chamfers(pos, [(0, 1), (1, 2), (2, 1), (2, 3)], max_len=30, snap_deg=8)
    assert norm(pos, segs) == {((0, 0), (110, 0)), ((110, 0), (110, 100))} and len(segs) == 2


def test_is_manhattan_by_wall_length():
    pos = [[0.0, 0.0], [100.0, 0.0], [100.0, 100.0], [130.0, 130.0]]
    assert wc.is_manhattan(pos, [(0, 1), (1, 2), (2, 3)], snap_deg=8, share=0.6)
    assert not wc.is_manhattan(pos, [(2, 3), (0, 2)], snap_deg=8, share=0.6)
    assert not wc.is_manhattan(pos, [], snap_deg=8, share=0.6)


def test_clean_walls_skips_chamfers_off_or_in_a_non_manhattan_plan():
    def plan() -> tuple[wc.Pos, list[wc.Seg]]:
        return [[0.0, 0.0], [100.0, 0.0], [110.0, 10.0], [110.0, 100.0]], [(0, 1), (1, 2), (2, 3)]

    pos, segs = plan()
    on = wc.clean_walls(pos, segs, thickness=10, config=wc.CleanupConfig(chamfer_len=3))
    assert len(on) == 2
    pos, segs = plan()
    assert len(wc.clean_walls(pos, segs, thickness=10, config=wc.CleanupConfig(chamfer_len=0))) == 3
    pos, segs = plan()
    strict = wc.CleanupConfig(chamfer_len=3, manhattan_share=1.0)  # the diagonal makes it not fully Manhattan
    assert len(wc.clean_walls(pos, segs, thickness=10, config=strict)) == 3


def test_a_chamfer_between_two_parallel_lines_is_never_merged():
    # A horizontal wall at y=0 ends at node 1; another at y=8 and a vertical
    # wall meet at node 2; a short diagonal joins 1 and 2. A crossing exists
    # (y=0 with the vertical wall), but merging would fuse the y=0 and y=8 lines.
    pos = [[0.0, 0.0], [100.0, 0.0], [106.0, 8.0], [0.0, 8.0], [106.0, 200.0]]
    segs = [(0, 1), (1, 2), (2, 3), (2, 4)]
    segs = wc.collapse_chamfers(pos, segs, max_len=30, snap_deg=8)
    assert len(segs) == 4
    assert pos[1][1] == 0.0 and pos[2][1] == 8.0  # both lines kept
    assert pos[1][0] == pos[2][0]  # the step is square


def test_a_jog_with_walls_of_both_kinds_is_squared_the_short_way():
    # A vertical wall line with a 22 x 12 px step at y~786: x=530 above, x=552
    # below, with horizontal walls leaving at both ends. Squaring must make the
    # step horizontal (move y by 6 px each), not merge the two vertical walls.
    pos = [[530.0, 100.0], [530.0, 780.0], [552.0, 792.0], [552.0, 1200.0], [160.0, 780.0], [900.0, 792.0]]
    segs = [(0, 1), (1, 2), (2, 3), (4, 1), (2, 5)]
    wc.collapse_chamfers(pos, segs, max_len=40, snap_deg=8)
    assert pos[1] == [530.0, 786.0] and pos[2] == [552.0, 786.0]


def test_a_chamfer_next_to_a_real_diagonal_wall_is_left_alone():
    # A vertical wall, a short diagonal, then a long diagonal wall (16 degrees).
    pos = [[73.0, 0.0], [73.0, 90.0], [90.0, 130.0], [220.0, 92.0], [90.0, 400.0]]
    segs = [(0, 1), (1, 2), (2, 3), (2, 4)]
    before = [list(p) for p in pos]
    assert wc.collapse_chamfers(pos, list(segs), max_len=60, snap_deg=8) == segs
    assert pos == before


def test_prune_drops_spurs_and_fragments_until_nothing_changes():
    # Two short spurs off the junction at node 1 and a 4 px fragment (2,3).
    # Dropping the 5 px spur leaves node 1 with three walls, so the 6 px spur
    # is still one and goes too; the long walls stay.
    pos = [[0.0, 0.0], [100.0, 0.0], [300.0, 0.0], [304.0, 0.0], [100.0, 5.0], [100.0, -6.0], [100.0, 100.0]]
    segs = [(0, 1), (1, 6), (1, 4), (1, 5), (2, 3)]
    assert wc.prune(pos, segs, spur_len=10, min_isolated_len=10) == [(0, 1), (1, 6)]


def test_parallel_lines_have_no_crossing():
    pos = [[0.0, 0.0], [100.0, 0.0], [0.0, 10.0], [100.0, 10.0]]
    assert wc._intersection(pos, (0, 1), (2, 3)) is None
    assert wc._intersection([[0.0, 0.0], [0.0, 0.0], [0.0, 0.0], [1.0, 1.0]], (0, 1), (2, 3)) is None


def test_a_chamfer_without_an_axis_wall_at_one_end_stays():
    # Two short diagonals in a row between two vertical walls: each has an
    # axis-aligned wall at one end only, so there is no corner to square.
    pos = [[90.0, -100.0], [90.0, -8.0], [100.0, 0.0], [110.0, 10.0], [110.0, 200.0]]
    segs = [(0, 1), (1, 2), (2, 3), (3, 4)]
    assert wc.collapse_chamfers(pos, list(segs), max_len=30, snap_deg=8) == segs


def test_merge_collinear_joins_only_straight_continuations():
    pos = [[0.0, 0.0], [100.0, 0.0], [200.0, 1.0], [200.0, 100.0]]
    merged = wc.merge_collinear(pos, [(0, 1), (1, 2), (2, 3)], collinear_deg=5)
    assert sorted(merged) == [(0, 2), (2, 3)]  # the corner at node 2 stays
    # Two segments between the same two nodes are not one longer wall.
    assert wc.merge_collinear(pos, [(0, 1), (1, 0)], collinear_deg=5) == [(0, 1), (1, 0)]
    # A segment from a node to itself.
    assert wc.merge_collinear(pos, [(0, 0)], collinear_deg=5) == [(0, 0)]
