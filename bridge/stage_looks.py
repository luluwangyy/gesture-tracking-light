"""Movement Lab lighting looks, composed around where the performer stands.

The ceiling pars hang in nine pairs from the audience end to the back wall.
The camera sits one pair in front of the performer and looks past them down the
room, so every look follows one rule:

* Clear zone: the performer's pair and everything on the audience side of it
  carry only the performer light. It stays on in every look so the hands stay
  readable; Open palm turns it red and the fist dims it.
* Gap: the pair just behind the performer stays dark, separating the figure
  from the picture behind.
* Backdrop: every effect lives from two pairs behind the performer onward,
  inside the camera's shot.
* Fixed Zoom: lights keep one Zoom all show, apart from the single wide pool in
  Open palm. Zoom is a motor; brightness and colour are not, so looks change
  instantly.

The back-wall lights point into the lens and are never used.
"""
import json
from pathlib import Path

CEILING = tuple(range(1, 19))
BACK_WALL = (28, 30, 31, 32)
PAIRS = 9
PERFORMER_DEFAULT, PERFORMER_LEVEL_DEFAULT = 6, 80
PERFORMER_MAX = 14              # Farther back leaves no room for a backdrop.
PERFORMER_COLOR = '#fff1e0'
SHOW_ZOOM = 20                  # Percent. One value for every effect light, all show.
PERFORMER_ZOOM = 30             # Percent. The performer light alone is a little wider.

BONE, SOFT, TUNGSTEN, AMBER = '#fff3e0', '#ffe2bd', '#ffc98a', '#ff9a3c'
EMBER, BLOOD, RED, DEEP_RED = '#ff5a1f', '#e0140f', '#ff1a14', '#b3100c'
ICE, DAYLIGHT, SILVER, GOLD = '#dcebff', '#f3f7ff', '#e8eeff', '#ffd58a'
INDIGO, HALO, BLUE = '#2f3bff', '#fff6dc', '#0a2cff'

BREATH_LEVELS = (85, 72, 60, 48, 38)
BREATH_COLORS = (BONE, SOFT, TUNGSTEN, AMBER, EMBER)


def performer_settings(channel=PERFORMER_DEFAULT, level=PERFORMER_LEVEL_DEFAULT):
    if isinstance(channel, bool) or not isinstance(channel, int) or not 1 <= channel <= PERFORMER_MAX:
        raise ValueError(f'The performer light must be a ceiling channel from 1 to {PERFORMER_MAX}')
    if isinstance(level, bool) or not isinstance(level, (int, float)) or not 10 <= level <= 100:
        raise ValueError('Set the performer light between 10% and 100%')
    return channel, float(level)


class _Rig:
    """Addresses lights by how many pairs they hang behind the performer."""

    def __init__(self, channel):
        self.home = (channel - 1) // 2
        self.odd = channel % 2 == 1
        self.depth = PAIRS - 1 - self.home     # Pairs between the performer and the back wall.

    def same(self, behind):
        return 2 * (self.home + behind) + (1 if self.odd else 2)

    def mate(self, behind):
        return 2 * (self.home + behind) + (2 if self.odd else 1)

    def backdrop(self):
        return range(2, self.depth + 1)


def fixed_zoom(channel, performer=PERFORMER_DEFAULT):
    """The one Zoom a light keeps all show, so each motor moves once and never again."""
    return PERFORMER_ZOOM if channel == performer else SHOW_ZOOM


# What a look does to the performer light itself. Any look not listed leaves it
# at the set level in its usual near-white.
PERFORMER_IN_LOOK = {
    'reveal': dict(color=RED),      # Open palm: the performer turns red.
    'blackout': dict(level=40, color='#ffffff'),  # Fist: the performer dims to 40%, pure white.
}


def _look(rig, performer_level, lit, performer=None):
    """All 22 show channels, so each look fully replaces the one before it."""
    rows = {channel: dict(channel=channel, level=0) for channel in (*CEILING, *BACK_WALL)}
    for channel, (level, color, *zoom) in lit.items():
        if level > 0:
            # A look may ask for its own Zoom; otherwise the light keeps the show Zoom.
            rows[channel] = dict(channel=channel, level=level, zoom=zoom[0] if zoom else fixed_zoom(channel, rig.same(0)), color=color)
    for row in performer_rows(rig.same(0), performer_level):
        rows[row['channel']] = dict(row, **(performer or {}))
    return [rows[channel] for channel in sorted(rows)]


def _pair(lit, rig, behind, same, beside, color):
    """Light one pair: the performer's row first, then the light beside it."""
    if behind in rig.backdrop():
        lit[rig.same(behind)] = (same, color)
        lit[rig.mate(behind)] = (beside, color)


def _dawn(rig):
    """One wide pool three pairs behind the performer, on their own row. Nothing else."""
    behind = min(3, rig.depth)
    return {rig.same(behind): (80, BLUE, 50)} if behind in rig.backdrop() else {}


def _ember(rig):
    lit, ramp = {}, (GOLD, AMBER, EMBER, BLOOD)
    for behind in rig.backdrop():
        far = (behind - 2) / max(1, rig.depth - 2)
        _pair(lit, rig, behind, round(18 + 22 * far), round(30 + 35 * far), ramp[min(3, int(far * 3.99))])
    return lit


def _halo(rig):
    lit = {}
    for behind in rig.backdrop():
        _pair(lit, rig, behind, 0, 8, INDIGO)
    column = min(4, rig.depth)
    if column in rig.backdrop():
        lit[rig.same(column)] = (95, HALO)
    return lit


def _first_light(rig):
    lit = {}
    for behind in rig.backdrop():
        _pair(lit, rig, behind, 95, 95, DAYLIGHT)
    return lit


def _trick(rig):
    lit = {}
    for behind in rig.backdrop():
        last = behind == rig.depth
        level, color = (85, GOLD) if last else (60, SILVER)
        tight = behind % 2 == 0
        _pair(lit, rig, behind, level if tight else 0, 0 if tight else level, color)
    return lit


def _wall(rig):
    lit = {}
    _pair(lit, rig, 2, 100, 35, RED)
    _pair(lit, rig, 3, 0, 22, DEEP_RED)
    return lit


def _command(rig):
    lit = {}
    for behind in rig.backdrop():
        _pair(lit, rig, behind, 85, 0, ICE)
    return lit


def _afterglow(rig):
    lit = {}
    _pair(lit, rig, 2, 0, 16, AMBER)
    return lit


LOOKS = (
    ('reveal', 'Dawn', 'Open palm', ('Open_Palm',), _dawn,
     'The performer turns red. One wide blue pool opens behind them; everything else is dark.'),
    ('blackout', 'Black', 'Fist', ('Closed_Fist',), lambda rig: {},
     'The backdrop goes out. The performer light dims to 40% in pure white.'),
    ('fire', 'Ember', 'Fire gesture', ('Fire_Gesture',), _ember,
     'The far end burns deep red and cools to gold as it approaches. One row runs hotter.'),
    ('halo', 'Halo', 'Ankh pose', ('Ankh_Pose',), _halo,
     'One bright pale-gold column behind the performer, seen by the camera behind the head. Faint indigo beside it.'),
    ('white', 'First light', '“Let there be light”', ('speech_light',), _first_light,
     'The whole depth of the room switches to cool daylight at once.'),
    ('transformation', 'Trick', '“Abracadabra”', ('speech_abracadabra',), _trick,
     'A zigzag of small silver-white pools crosses into the distance. Only the last one is warm.'),
    ('barrier', 'Wall', '“They shall not pass”', ('speech_pass',), _wall,
     'One hard red column behind the performer, with a low red spill beside and beyond it.'),
    ('command', 'Command', '“At my command”', ('speech_command',), _command,
     'A single file of hard, cold columns lines up behind the performer on their own row.'),
    ('afterglow', 'Afterglow', '“Stand down”', ('speech_stand_down',), _afterglow,
     'One low amber pool is left behind the performer.'),
)


def build_looks(channel=PERFORMER_DEFAULT, level=PERFORMER_LEVEL_DEFAULT):
    channel, level = performer_settings(channel, level)
    rig = _Rig(channel)
    return [dict(id=identity, name=name, inputs=inputs, triggers=list(triggers), description=description,
                 channels=_look(rig, level, compose(rig), PERFORMER_IN_LOOK.get(identity)))
            for identity, name, inputs, triggers, compose, description in LOOKS]


def _approach(rig, group):
    """Steps from the back wall toward the performer: far ones dim and warm, near ones bright."""
    pairs = list(rig.backdrop())[-len(BREATH_LEVELS):]
    steps = [group(behind) for behind in pairs]
    # No Zoom here: each stepped light keeps the one show Zoom.
    styles = [dict(level=BREATH_LEVELS[index], color=BREATH_COLORS[index]) for index in range(len(pairs))]
    return dict(steps=steps[::-1], styles=styles[::-1])


def breath_steps(channel=PERFORMER_DEFAULT):
    """Hand-distance steps that bring light up the room toward the performer, a pair at a time."""
    channel, _ = performer_settings(channel)
    rig = _Rig(channel)
    return _approach(rig, lambda behind: sorted((rig.same(behind), rig.mate(behind))))


def row_steps(channel=PERFORMER_DEFAULT):
    """The same approach along the performer's own row only, one light at a time."""
    channel, _ = performer_settings(channel)
    rig = _Rig(channel)
    return _approach(rig, lambda behind: [rig.same(behind)])


def clear_zone(channel=PERFORMER_DEFAULT):
    """Ceiling channels that carry only the performer light: the audience side, the performer and the gap."""
    channel, _ = performer_settings(channel)
    return list(range(1, 2 * (_Rig(channel).home + 2) + 1))


def performer_rows(channel=PERFORMER_DEFAULT, level=PERFORMER_LEVEL_DEFAULT):
    channel, level = performer_settings(channel, level)
    rig = _Rig(channel)
    # One light only. Its pair-mate stays dark.
    return [dict(channel=rig.same(0), level=level, zoom=PERFORMER_ZOOM, color=PERFORMER_COLOR)]


def asset_document():
    return dict(title='Movement Lab channel looks', performer_channel=PERFORMER_DEFAULT,
                performer_level=PERFORMER_LEVEL_DEFAULT, looks=build_looks())


if __name__ == '__main__':
    asset = Path(__file__).resolve().parent.parent / 'web' / 'assets' / 'movement-lab-channel-looks.json'
    asset.write_text(json.dumps(asset_document(), ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(f'Wrote {asset}')
