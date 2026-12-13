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


def measure(kind, lifts, missing_eye=None):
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


if __name__ == '__main__':
    unittest.main()
