#!/usr/bin/env python3.13
"""
The preview image of a snapshot, painted with Pillow (decision 8.210).

Faces are filled back to front with flat shading; thin grey lines mark the
creases and the outline, triangle edges are not drawn. A face with a long
edge is split first, else sorting by depth paints it over nearer ones (the
long slivers of a hollow slab). Of a closed mesh only the faces turned to
the camera are painted. The object stands in
the canonical pose of its frame and is seen by an orthographic camera. What
is drawn (the reduced mesh, the inline geometry, an authored proxy) is chosen
by ``apps.catalog.geometry_source.load_preview_source``; this module only
draws it.
"""

# PYTHON STANDARD LIBRARY IMPORTS ---------------------------------------------
import math
from typing import Any, List, Mapping, Optional, Sequence, Tuple

# THIRD PARTY LIBRARY IMPORTS -------------------------------------------------
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
import trimesh

# CONSTANTS -------------------------------------------------------------------
SIZE = 800                      # longest side of the drawing in pixels
SUPERSAMPLING = 2
PADDING = 2                     # white pixels around the drawing
DEFAULT_COLOR = (110, 110, 110)
ELEVATION = 30.0                # camera, degrees
AZIMUTH = 45.0
LINE_COLOR = (95, 100, 108)     # #5f646c
LINE_WIDTH = 1.0                # pixels at the final size
CREASE_DEGREES = 55.0
SHADE_LOW = 0.62                # a face turned away from the light
SPLIT = 20                      # no edge longer than 1/SPLIT of the object
LIGHT = np.array([0.5, 0.25, 0.83])
LIGHT = LIGHT / np.linalg.norm(LIGHT)
DOT_RADIUS = 1.2                # point clouds, pixels at the final size

Cloud = Tuple[np.ndarray, Optional[np.ndarray]]     # points, RGB per point


# GEOMETRY --------------------------------------------------------------------
def _base_color(color: Any) -> np.ndarray:
    if color is not None and len(color) == 3:
        return np.asarray(color, dtype=np.float64)
    return np.asarray(DEFAULT_COLOR, dtype=np.float64)


def _posed(points: np.ndarray, frame: Optional[Mapping[str, Any]]
           ) -> np.ndarray:
    """``p' = R (p - o)`` with the frame's axes as the rows of ``R``; stored
    coordinates without a frame."""
    points = np.asarray(points, dtype=np.float64)
    if not frame or any(not frame.get(k) for k in ('o', 'x', 'y', 'z')):
        return points
    rotation = np.array([frame['x'], frame['y'], frame['z']], dtype=np.float64)
    return (points - np.asarray(frame['o'], dtype=np.float64)) @ rotation.T


def _view_basis() -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Right, up and towards-the-camera of the orthographic camera, Z up."""
    e, a = math.radians(ELEVATION), math.radians(AZIMUTH)
    camera = np.array([math.cos(e) * math.cos(a), math.cos(e) * math.sin(a),
                       math.sin(e)])
    right = np.array([-math.sin(a), math.cos(a), 0.0])
    return right, np.cross(camera, right), camera


def _face_normals(vertices: np.ndarray, faces: np.ndarray) -> np.ndarray:
    """Unit normals; zero for a degenerate face."""
    normals = np.cross(vertices[faces[:, 1]] - vertices[faces[:, 0]],
                       vertices[faces[:, 2]] - vertices[faces[:, 0]])
    length = np.linalg.norm(normals, axis=1)
    length[length == 0] = 1.0
    return normals / length[:, None]


def _crease_sides(mesh: trimesh.Trimesh, normals: np.ndarray) -> np.ndarray:
    """Per face which of its sides (corner k to corner k + 1) is a crease: an
    edge whose two faces meet at more than ``CREASE_DEGREES``. Degenerate
    faces have none."""
    faces = np.asarray(mesh.faces)
    marked = np.zeros(faces.shape, dtype=bool)
    adjacency = mesh.face_adjacency
    if not len(adjacency):
        return marked
    a, b = normals[adjacency[:, 0]], normals[adjacency[:, 1]]
    sharp = (np.einsum('ij,ij->i', a, b)
             < math.cos(math.radians(CREASE_DEGREES)))
    sharp &= a.any(axis=1) & b.any(axis=1)
    edges = np.sort(mesh.face_adjacency_edges[sharp], axis=1)
    sides = np.sort(np.stack([faces, np.roll(faces, -1, axis=1)], axis=2),
                    axis=2)
    for face in adjacency[sharp].T:
        row, side = np.nonzero((sides[face] == edges[:, None, :]).all(axis=2))
        marked[face[row], side] = True
    return marked


def _facing(mesh: trimesh.Trimesh, normals: np.ndarray,
            camera: np.ndarray) -> np.ndarray:
    """The faces to paint: all of an open mesh, of a closed one (consistent
    and outward, so its back cannot be seen) those turned to the camera."""
    if mesh.is_watertight and mesh.is_winding_consistent and mesh.volume > 0:
        return normals @ camera > -1e-9
    return np.ones(len(normals), dtype=bool)


def _split_long(vertices: np.ndarray, faces: np.ndarray, sides: np.ndarray,
                colors: np.ndarray, limit: float
                ) -> Tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """Halve every face at its longest edge until no edge is longer than
    ``limit``. The halves keep the colour, and a crease stays on the sides
    that lie on it."""
    while True:
        corners = vertices[faces]
        length = np.linalg.norm(np.roll(corners, -1, axis=1) - corners,
                                axis=2)
        longest = length.argmax(axis=1)
        over = length.max(axis=1) > limit
        if not over.any():
            return vertices, faces, sides, colors
        turn = (longest[over, None] + np.arange(3)) % 3     # longest side first
        a, b, c = np.take_along_axis(faces[over], turn, axis=1).T
        ab, bc, ca = np.take_along_axis(sides[over], turn, axis=1).T
        middle = len(vertices) + np.arange(len(a))
        vertices = np.vstack([vertices, (vertices[a] + vertices[b]) / 2])
        inner = np.zeros(len(a), dtype=bool)
        faces = np.vstack([faces[~over], np.column_stack([a, middle, c]),
                           np.column_stack([middle, b, c])])
        sides = np.vstack([sides[~over], np.column_stack([ab, inner, ca]),
                           np.column_stack([ab, bc, inner])])
        colors = np.vstack([colors[~over], colors[over], colors[over]])


def _face_colors(mesh: trimesh.Trimesh, base: np.ndarray) -> np.ndarray:
    """RGB per face: the mean of its vertex colours, else ``base``."""
    if mesh.visual.kind == 'vertex':
        colors = np.asarray(mesh.visual.vertex_colors, dtype=np.float64)
        return colors[:, :3][mesh.faces].mean(axis=1)
    return np.tile(base, (len(mesh.faces), 1))


# DRAWING ---------------------------------------------------------------------
class _Canvas:
    """The supersampled image and the mask of what is drawn on it, fitted to
    the screen coordinates of ``points``."""

    def __init__(self, points: np.ndarray, size: int) -> None:
        low, high = points.min(axis=0), points.max(axis=0)
        self.scale = size * SUPERSAMPLING / max(float((high - low).max()),
                                                1e-9)
        self.low, self.high = low, high
        self.margin = (PADDING + 2) * SUPERSAMPLING
        width, height = (
            math.ceil((high[k] - low[k]) * self.scale) + 2 * self.margin
            for k in (0, 1))
        shape = (width + width % SUPERSAMPLING,
                 height + height % SUPERSAMPLING)
        self.image = Image.new('RGB', shape, (255, 255, 255))
        self.mask = Image.new('L', shape, 0)
        self.draw = ImageDraw.Draw(self.image)
        self.stencil = ImageDraw.Draw(self.mask)

    def pixels(self, points: np.ndarray) -> np.ndarray:
        """Screen coordinates (right, up) as pixel coordinates."""
        return np.column_stack([
            (points[:, 0] - self.low[0]) * self.scale + self.margin,
            (self.high[1] - points[:, 1]) * self.scale + self.margin])

    def finish(self, mask: Image.Image) -> Image.Image:
        """Cropped to ``mask`` plus the padding and scaled down."""
        step = SUPERSAMPLING
        left, top, right, bottom = mask.getbbox()
        pad = PADDING * step
        box = (max((left - pad) // step * step, 0),
               max((top - pad) // step * step, 0),
               min(-(-(right + pad) // step) * step, self.image.width),
               min(-(-(bottom + pad) // step) * step, self.image.height))
        return self.image.crop(box).resize(
            ((box[2] - box[0]) // step, (box[3] - box[1]) // step),
            Image.LANCZOS)


def _draw_meshes(meshes: Sequence[trimesh.Trimesh], base: np.ndarray,
                 frame: Optional[Mapping[str, Any]], size: int
                 ) -> Image.Image:
    right, up, camera = _view_basis()
    points, triangles, sides, colors = [], [], [], []
    offset = 0
    for mesh in meshes:
        faces = np.asarray(mesh.faces)
        vertices = _posed(mesh.vertices, frame)
        normals = _face_normals(vertices, faces)
        towards = np.where((normals @ camera)[:, None] < 0, -normals, normals)
        shade = SHADE_LOW + (1 - SHADE_LOW) * np.clip(towards @ LIGHT, 0, 1)
        kept = _facing(mesh, normals, camera)
        colors.append((_face_colors(mesh, base) * shade[:, None])[kept])
        sides.append(_crease_sides(mesh, normals)[kept])
        points.append(vertices)
        triangles.append(faces[kept] + offset)
        offset += len(vertices)

    points = np.vstack(points)
    triangles = np.vstack(triangles)
    extent = np.ptp(points[np.unique(triangles)], axis=0).max()
    points, triangles, sides, colors = _split_long(
        points, triangles, np.vstack(sides), np.vstack(colors),
        max(float(extent), 1e-9) / SPLIT)
    screen = np.column_stack([points @ right, points @ up])
    depth = points @ camera
    colors = np.clip(np.rint(colors), 0, 255).astype(np.uint8)

    canvas = _Canvas(screen[np.unique(triangles)], size)
    xy = canvas.pixels(screen)
    corners = xy[triangles].reshape(len(triangles), 6).tolist()
    fills = [tuple(c) for c in colors.tolist()]
    creased = sides.any(axis=1).tolist()
    marked = sides.tolist()
    width = max(1, round(LINE_WIDTH * SUPERSAMPLING))
    for i in np.argsort(depth[triangles].mean(axis=1), kind='stable').tolist():
        canvas.draw.polygon(corners[i], fill=fills[i])
        canvas.stencil.polygon(corners[i], fill=255, outline=255)
        if creased[i]:
            corner = corners[i]
            for k in range(3):
                if marked[i][k]:
                    end = 2 * ((k + 1) % 3)
                    canvas.draw.line(
                        (corner[2 * k], corner[2 * k + 1],
                         corner[end], corner[end + 1]),
                        fill=LINE_COLOR, width=width)

    # the outline: the ring around the mask, so a white face keeps its edge
    grown = canvas.mask.filter(ImageFilter.MaxFilter(2 * width + 1))
    ring = grown.copy()
    ring.paste(0, mask=canvas.mask)
    canvas.image.paste(LINE_COLOR, mask=ring)
    return canvas.finish(grown)


def _draw_clouds(clouds: Sequence[Cloud], base: np.ndarray,
                 frame: Optional[Mapping[str, Any]], size: int
                 ) -> Image.Image:
    right, up, camera = _view_basis()
    points = np.vstack([_posed(p, frame) for p, _ in clouds])
    colors = np.vstack([np.tile(base, (len(p), 1)) if c is None else c
                        for p, c in clouds])
    colors = np.clip(np.rint(colors), 0, 255).astype(np.uint8)
    screen = np.column_stack([points @ right, points @ up])
    canvas = _Canvas(screen, size)
    xy = canvas.pixels(screen).tolist()
    radius = DOT_RADIUS * SUPERSAMPLING
    for i in np.argsort(points @ camera, kind='stable').tolist():
        x, y = xy[i]
        box = (x - radius, y - radius, x + radius, y + radius)
        canvas.draw.ellipse(box, fill=tuple(colors[i].tolist()))
        canvas.stencil.ellipse(box, fill=255)
    return canvas.finish(canvas.mask)


def draw_preview(meshes: Sequence[trimesh.Trimesh] = (),
                 clouds: Sequence[Cloud] = (),
                 color: Any = None,
                 frame: Optional[Mapping[str, Any]] = None,
                 size: int = SIZE) -> Image.Image:
    """The preview image of one snapshot: its meshes, or without any its
    point clouds. ``color`` paints what carries no colours of its own."""
    base = _base_color(color)
    meshes = [m for m in meshes if len(m.faces)]
    if meshes:
        return _draw_meshes(meshes, base, frame, size)
    clouds = [c for c in clouds if len(c[0])]
    if clouds:
        return _draw_clouds(clouds, base, frame, size)
    raise ValueError('nothing to draw: no mesh faces and no points')
