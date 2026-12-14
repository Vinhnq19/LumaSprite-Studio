"""T10 gate regression tests. Synthetic arrays only. Run with python -I docs/tasks/T10/test_gate.py."""
import contextlib
import io
import json
import runpy
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import numpy as np
from PIL import Image


def measure(kind, lifts, missing_eye=None, joints=None, texture=None, width=64):
    sheet = np.zeros((64, width * len(lifts), 4), dtype=np.uint8)
    for i, lift in enumerate(lifts):
        cell = sheet[:, i * width:(i + 1) * width]
        if kind == 'noise':
            # The fixture argument is ink coverage here, not a vertical pose offset.
            cell[:10,-10:] = (53,56,99,255)
            for index in range(lift):
                cell[index//10,-10+index%10] = (19,18,43,255)
            continue
        bottom = 53 - lift
        cell[bottom-39:bottom+1, 15:48] = (19, 18, 43, 255)
        if texture is not None:
            texture(cell[bottom-38:bottom, 16:47], i)
        if i != missing_eye:
            cell[bottom-35, 43] = (54, 244, 255, 255)
    gate = Path(__file__).with_name("gate.py")
    with tempfile.TemporaryDirectory() as folder:
        result = Path(folder) / 'report.json'
        args = [str(gate), kind, 'fixture', '--json', str(result)]
        if kind == 'noise':
            args.extend(['--cell-w', str(width)])
        if joints is not None:
            path = Path(folder) / 'joints.json'
            path.write_text(json.dumps(joints))
            args.extend(['--joints', str(path)])
        with patch.object(sys, 'argv', args), patch.object(Image, 'open', return_value=Image.fromarray(sheet)):
            with contextlib.redirect_stdout(io.StringIO()):
                try:
                    runpy.run_path(str(gate), run_name='__main__')
                except SystemExit as status:
                    if status.code not in (0, 1):
                        raise
        raw = result.read_text()
        if 'NaN' in raw or 'Infinity' in raw:
            raise AssertionError('invalid JSON number')
        return {g['id']: g['pass_'] for g in json.loads(raw)['gates']}


class Rhythm(unittest.TestCase):
    def test_generic_noise_is_per_cell_and_checks_last_column_of_wide_cells(self):
        ok = measure('noise', [28] * 9, width=96)
        self.assertEqual(ok, dict(G0=True, N1=True, N2=True, N3=True, N4=True))
        self.assertFalse(measure('noise', [28]*8+[29], width=96)['N2'])
        self.assertFalse(measure('noise', [100])['G0'])

    def test_skill_copies_match(self):
        root = Path(__file__).resolve().parents[3]
        for name in ['sprite-animation/SKILL.md', 'sprite-animation/scripts/gate.py',
                     'sprite-pipeline/SKILL.md']:
            self.assertEqual((root/'.agents/skills'/name).read_bytes(),
                             (root/'.claude/skills'/name).read_bytes(), name)

    def test_noise_per_frame_four_way_components_and_palette(self):
        def solid(tile, i):
            tile[:] = (53,56,99,255)
        def checker(tile, i):
            solid(tile, i)
            if i == 7:
                tile[np.indices(tile.shape[:2]).sum(axis=0) % 2 == 0] = (150,174,202,255)
        def bands(tile, i):
            solid(tile, i)
            if i == 0:
                for k, band in enumerate(np.array_split(tile, 10)):
                    band[:] = (100+k,20,120,255)
        def banned(tile, i):
            solid(tile, i)
            if i == 1:
                tile[0,0] = (34,35,68,255)
        for kind, n in [('run',8), ('air',8), ('jump',10)]:
            def check(texture):
                return measure(kind, [0]*n, texture=texture)
            ok = check(solid)
            self.assertTrue(all(ok['N'+str(i)] for i in range(1,5)))
            self.assertFalse(check(checker)['N1'])
            self.assertFalse(check(None)['N2'])
            self.assertFalse(check(bands)['N3'])
            self.assertFalse(check(banned)['N4'])

    def test_air_knee_gain_and_signed_torso_shift(self):
        rows = [dict(frame=i, knee_deg_NF=[80 if i<26 else 100]*2,
                     ankle_row_NF=[43,43], hip_x=31 if i<26 else 34) for i in range(21,29)]
        def check():
            return measure('air', [0]*8, joints=rows)
        ok = check()
        self.assertTrue(ok['J11'] and ok['J12'])
        def grounded_ink(tile, i):
            if i not in (2,11):
                tile[:] = (53,56,99,255)
        staged = measure('staged', [0]*3+[0,2,4,6,8,6,4,2]+[0]*3, joints=rows, texture=grounded_ink)
        self.assertFalse(staged['N2'])
        self.assertTrue(staged['J8'] and staged['J8b'] and staged['J11'] and staged['J12'])
        rows[-1].update(knee_deg_NF=[99,100], hip_x=33)
        bad = check()
        self.assertFalse(bad['J11'] or bad['J12'])
        for row in rows[-3:]:
            row['hip_x'] = 28
        self.assertFalse(check()['J12'])
        rows[0].pop('hip_x')
        self.assertFalse(check()['J12'])
        rows.pop()
        self.assertFalse(check()['J11'])

    def test_run_phase_and_lift(self):
        correct = measure('run', [0, 4, 3, 0] * 2)
        self.assertTrue(correct['R4'] and correct['R4b'] and correct['R8'])
        self.assertIn('G8', correct)
        self.assertFalse(measure('run', [4, 3, 0, 0] * 2)['R4'])
        self.assertFalse(measure('run', [0, 2, 3, 0] * 2)['R4b'])

    def test_jump_changes_use_air_only(self):
        # Three two-row shifts on 40px bars change 10% per transition.
        jump = measure('jump', [0, 0, 0, 2, 4, 6, 4, 0, 0, 0])
        self.assertNotIn('G8', jump)
        self.assertTrue(jump['J8'])
        self.assertFalse(measure('jump', [0] * 10)['J8'])

    def test_missing_eye_outside_j6_still_fails(self):
        self.assertFalse(measure('jump', [0] * 10, missing_eye=0)['G0'])

    def test_air_checks_internal_changes_boundaries_and_loop_seams(self):
        passing = measure('air', [0,2,4,6,8,6,4,2])
        self.assertTrue(passing['J8'] and passing['J8b'])
        self.assertNotIn('G8', passing)
        self.assertFalse(measure('air', [0,2,4,4,8,6,4,2])['J8'])
        self.assertFalse(measure('air', [0,2,0,2,4,6,4,2])['J8b'])

    def test_joint_thresholds_and_missing_or_nonfinite_data(self):
        rows = [dict(frame=i, knee_deg_NF=[85,160], ankle_row_NF=[41,44]) for i in range(14,18)]
        def check():
            return measure('jump', [0] * 10, joints=rows)
        valid = check()
        self.assertTrue(valid['J9'] and valid['J10'])
        rows[0].update(knee_deg_NF=[161,86], ankle_row_NF=[40,44])
        invalid = check()
        self.assertFalse(invalid['J9'] or invalid['J10'])
        rows[0].update(knee_deg_NF=[float('nan'),86], ankle_row_NF=[44,44])
        self.assertFalse(check()['J9'])
        rows.pop(0)
        self.assertFalse(check()['J10'])


if __name__ == '__main__':
    unittest.main()
