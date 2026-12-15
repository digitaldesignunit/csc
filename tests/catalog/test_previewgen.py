"""The preview images (decision 8.210): what they are drawn from, when they
are drawn again and what the painter does."""

from __future__ import annotations

import os
from io import BytesIO

import numpy as np
import pytest
import trimesh
from PIL import Image

from apps.catalog.geometry_source import (
    NoGeometry,
    load_preview_source,
    preview_files,
    stored_file_sizes,
)
from apps.catalog.geometry_stages import (
    PREVIEW_VERSION,
    Env,
    run_stages,
    stage_input,
    stale_stages,
)
from apps.previewgen.previewgen import (
    LINE_WIDTH,
    PADDING,
    SIZE,
    draw_preview,
)

IDENTITY = {'_id': 'i1', 'original_function': None}
RED, GREEN = (255, 0, 0), (0, 255, 0)


def box(extents=(300, 200, 150), color=None):
    mesh = trimesh.creation.box(extents=extents)
    if color is not None:
        mesh.visual.vertex_colors = np.tile(color, (len(mesh.vertices), 1))
    return mesh


def inline(mesh, color=None):
    entry = {'vertices': mesh.vertices.tolist(), 'faces': mesh.faces.tolist()}
    if color is not None:
        entry['colors'] = [list(color)] * len(mesh.vertices)
    return entry


def snapshot(geometry, **extra):
    return {'_id': 's1', 'identity_id': 'i1', 'geometry': geometry,
            'color': [200, 200, 200], **extra}


def write_ply(root, mesh, label='reduced', index=0):
    folder = root / 's1' / str(index)
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / f'{label}.ply'
    mesh.export(str(path))
    return path


def pixels(image):
    """The painted pixels (not the white ground) as an (n, 3) array."""
    data = np.asarray(image.convert('RGB'), dtype=int).reshape(-1, 3)
    return data[(data < 250).any(axis=1)]


def dominant(image):
    return pixels(image).mean(axis=0).argmax()


# the drawing, its outline and the padding, each side rounded to whole pixels
MAX_SIDE = SIZE + 2 * (round(LINE_WIDTH) + PADDING + 1)


# THE PAINTER -----------------------------------------------------------------
def test_the_drawing_is_cropped_and_at_most_800_pixels():
    image = draw_preview([box()])
    assert 790 <= max(image.size) <= MAX_SIDE
    # two white pixels around the outline, on every side
    data = np.asarray(image.convert('L'), dtype=int)
    for edge in (data[0], data[-1], data[:, 0], data[:, -1]):
        assert (edge >= 250).all()        # white but for the resampling
    for near in (data[:5], data[-5:], data[:, :5], data[:, -5:]):
        assert (near < 250).any()


def test_vertex_colours_win_over_the_snapshot_colour():
    assert dominant(draw_preview([box(color=RED)], color=list(GREEN))) == 0
    assert dominant(draw_preview([box()], color=list(GREEN))) == 1


def test_a_white_object_keeps_its_outline_and_is_not_cropped():
    image = draw_preview([box(color=(255, 255, 255))])
    assert 790 <= max(image.size) <= MAX_SIDE
    assert len(pixels(image))


def test_creases_are_drawn_and_triangle_edges_are_not():
    # one flat square of two triangles: nothing inside it
    square = trimesh.Trimesh([[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]],
                             [[0, 1, 2], [0, 2, 3]])
    flat = np.asarray(draw_preview([square]).convert('L'), dtype=int)
    middle = flat[flat.shape[0] // 2, flat.shape[1] // 4:
                  3 * flat.shape[1] // 4]
    assert middle.max() - middle.min() <= 1
    # a box has its three visible faces separated by grey lines
    cube = box((100, 100, 100), color=(255, 255, 255))
    image = np.asarray(draw_preview([cube]).convert('L'), dtype=int)
    column = image[:, image.shape[1] // 2]
    assert (column[20:-20] < 200).any()


def test_long_triangles_do_not_paint_over_what_hides_them():
    # a roof of two large triangles and, below it and out of sight, a small
    # red square near the camera's corner: sorted whole, the square would
    # win against the roof
    roof = trimesh.Trimesh(
        [[0, 0, 0], [100, 0, 0], [100, 100, 0], [0, 100, 0]],
        [[0, 1, 2], [0, 2, 3]])
    square = trimesh.Trimesh(
        [[60, 60, -10], [70, 60, -10], [70, 70, -10], [60, 70, -10]],
        [[0, 1, 2], [0, 2, 3]])
    square.visual.vertex_colors = np.tile(RED, (4, 1))
    colours = pixels(draw_preview([roof, square], color=list(GREEN)))
    assert not (colours[:, 0] > colours[:, 1] + 60).any()


def test_the_frame_poses_the_object():
    bar = box((600, 50, 50))
    bar.apply_translation([1000, 1000, 1000])
    standing = {'o': [1000, 1000, 1000], 'x': [0, 0, 1], 'y': [0, 1, 0],
                'z': [-1, 0, 0]}
    lying = draw_preview([bar])
    stood = draw_preview([bar], frame=standing)
    assert lying.width > lying.height
    assert stood.height > stood.width


def test_several_meshes_are_drawn_together():
    left, right = box((50, 50, 50), RED), box((50, 50, 50))
    right.apply_translation([0, 200, 0])
    image = draw_preview([left, right], color=list(GREEN))
    colours = pixels(image)
    assert (colours[:, 0] > colours[:, 1] + 60).any()
    assert (colours[:, 1] > colours[:, 0] + 60).any()


def test_points_are_drawn_in_their_colours_or_the_snapshot_colour():
    points = np.array([[0, 0, 0], [10, 0, 0], [10, 10, 0], [0, 10, 10]], float)
    own = np.tile(RED, (len(points), 1))
    assert dominant(draw_preview(clouds=[(points, own)],
                                 color=list(GREEN))) == 0
    assert dominant(draw_preview(clouds=[(points, None)],
                                 color=list(GREEN))) == 1


def test_nothing_to_draw_raises():
    with pytest.raises(ValueError, match='nothing to draw'):
        draw_preview()
    with pytest.raises(ValueError, match='nothing to draw'):
        draw_preview(clouds=[(np.empty((0, 3)), None)])


# WHAT IS DRAWN ---------------------------------------------------------------
def test_the_reduced_mesh_beats_the_inline_one(tmp_path):
    doc = snapshot({'meshes': [inline(box(), RED)]})
    plain = load_preview_source(doc, str(tmp_path))
    assert len(plain.meshes[0].faces) == 12
    assert tuple(plain.meshes[0].visual.vertex_colors[0][:3]) == RED
    write_ply(tmp_path, box(color=GREEN).subdivide())
    reduced = load_preview_source(doc, str(tmp_path))
    assert len(reduced.meshes[0].faces) == 48
    assert preview_files(doc, str(tmp_path)) == {'meshes': {'0': 'reduced'}}


def test_a_reduced_file_without_colours_takes_the_snapshot_colour(tmp_path):
    write_ply(tmp_path, box())
    source = load_preview_source(snapshot({'meshes': [inline(box())]}),
                                 str(tmp_path))
    assert source.meshes[0].visual.kind != 'vertex'
    assert dominant(draw_preview(source.meshes, color=list(GREEN))) == 1


def test_the_original_is_never_read(tmp_path):
    write_ply(tmp_path, box().subdivide(), label='detailed')
    doc = snapshot({'meshes': [inline(box())]},
                   mesh_ply_resolutions={'0': ['detailed']})
    assert len(load_preview_source(doc, str(tmp_path)).meshes[0].faces) == 12
    assert preview_files(doc, str(tmp_path)) == {'meshes': {}}
    assert stored_file_sizes(doc, str(tmp_path))['reduced'] == {}


@pytest.mark.parametrize('listed, faces', [
    (None, 48), ({'0': ['reduced']}, 48), ({'0': ['detailed']}, 12),
    ({'0': []}, 12)])
def test_the_file_markers_are_respected(tmp_path, listed, faces):
    write_ply(tmp_path, box().subdivide())
    doc = snapshot({'meshes': [inline(box())]})
    if listed is not None:
        doc['mesh_ply_resolutions'] = listed
    mesh = load_preview_source(doc, str(tmp_path)).meshes[0]
    assert len(mesh.faces) == faces


def test_an_authored_proxy_and_then_the_point_clouds(tmp_path):
    proxy = {'primitive': 'box', 'role': 'primary',
             'params': {'size': [30, 20, 10]},
             'placement': {'o': [0, 0, 0], 'x': [1, 0, 0], 'y': [0, 1, 0],
                           'z': [0, 0, 1]},
             'fit': {'method': 'authored'}}
    cloud = {'points': [[0, 0, 0], [1, 1, 1]], 'colors': [[1, 2, 3]] * 2}
    source = load_preview_source(
        snapshot({'proxies': [proxy], 'point_clouds': [cloud]}))
    assert source.meshes and not source.clouds
    assert len(source.meshes[0].face_adjacency)        # welded: has creases
    source = load_preview_source(snapshot({'point_clouds': [cloud]}))
    assert not source.meshes and source.clouds[0][1].shape == (2, 3)
    for geometry in ({}, {'point_clouds': [{'points': []}]}):
        with pytest.raises(NoGeometry):
            load_preview_source(snapshot(geometry))


# WHEN IT IS DRAWN AGAIN ------------------------------------------------------
def test_the_stage_draws_a_webp_and_stamps_what_it_read(tmp_path):
    env = Env(meshes_dir=str(tmp_path / 'meshes'))
    write_ply(tmp_path / 'meshes', box())
    doc = snapshot({'meshes': [inline(box())]})
    outcome = run_stages(doc, IDENTITY, env, ['previews'])
    assert not outcome.errors
    assert Image.open(BytesIO(outcome.preview)).format == 'WEBP'
    stamp = outcome.set['derivation']['previews']
    assert stamp['version'] == PREVIEW_VERSION == 2
    assert stamp['input'] == stage_input('previews', doc, IDENTITY, env)
    done = {**doc, **outcome.set}
    assert stale_stages(done, IDENTITY, env, ['previews']) == []


@pytest.mark.parametrize('change', ['new reduced', 'rewritten reduced',
                                    'frame', 'colour'])
def test_a_change_of_what_is_drawn_makes_the_stage_stale(tmp_path, change):
    env = Env(meshes_dir=str(tmp_path))
    frame = {'o': [0, 0, 0], 'x': [1, 0, 0], 'y': [0, 1, 0], 'z': [0, 0, 1]}
    doc = snapshot({'meshes': [inline(box())]}, frame=frame,
                   bbx=[300, 200, 150])
    if change == 'rewritten reduced':
        path = write_ply(tmp_path, box())
        # an original beside it: the other stages read that one
        write_ply(tmp_path, box(), label='detailed')
    done = {**doc, **run_stages(doc, IDENTITY, env, ['previews']).set}
    assert stale_stages(done, IDENTITY, env, ['previews']) == []
    if change == 'new reduced':
        write_ply(tmp_path, box())
    elif change == 'rewritten reduced':
        os.utime(path, ns=(1, 1))
    elif change == 'frame':
        done['frame'] = {**frame, 'x': [0, 1, 0], 'y': [-1, 0, 0]}
    else:
        done['color'] = [1, 2, 3]
    assert stale_stages(done, IDENTITY, env, ['previews']) == ['previews']
