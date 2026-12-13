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


def measure(kind, lifts, missing_eye=None, joints=None):
    sheet = np.zeros((64, 64 * len(lifts), 4), dtype=np.uint8)
    for i, lift in enumerate(lifts):
        cell = sheet[:, i * 64:(i + 1) * 64]
        bottom = 53 - lift
        cell[bottom-39:bottom+1, 15:48] = (19, 18, 43, 255)
        if i != missing_eye:
            cell[bottom-35, 43] = (54, 244, 255, 255)
    gate = Path(__file__).with_name("gate.py")
    with tempfile.TemporaryDirectory() as folder:
        result = Path(folder) / 'report.json'
        args = [str(gate), kind, 'fixture', '--json', str(result)]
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
