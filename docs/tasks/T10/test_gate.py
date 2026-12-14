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


def measure(kind, lifts, missing_eye=None, joints=None, texture=None, width=64, fixture=None):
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
        if fixture:
            fixture(cell, i)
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
    def test_idle_motion_is_relative_and_keeps_foot_anchors(self):
        transfer = runpy.run_path(str(Path(__file__).with_name('apply_idle.py')))['apply_idle']
        source = dict(samples=[0,1], frames=[
            dict(head=[.1,-.8], footN=[.1,0], footF=[.2,0]),
            dict(head=[.1,-.9], footN=[.2,0], footF=[.3,0])])
        neutral = dict(head=[20,10], footN=[12,36], footF=[21,36])
        for height in (20, 40):
            a,b = transfer(source, dict(height=height, rest=neutral))
            self.assertAlmostEqual(a['head'][1] - b['head'][1], .1*height)
            self.assertEqual(a['footN'], b['footN'])
            self.assertEqual(a['footF'], neutral['footF'])
        source['frames'][0]['head'][0] = float('nan')
        with self.assertRaises(ValueError):
            transfer(source, dict(height=40, rest=neutral))

    def test_idle_visor_height_locked_contacts_and_seam(self):
        def check(fault=''):
            def pose(cell, i):
                cell[:] = 0
                x = 25 if fault == 'drift' and i == 4 else 24
                cell[8:50, 19:46] = (53,56,99,255)
                cell[50:54,x:x+5] = cell[50:54,36:41] = (53,56,99,255)
                y = 16 if fault == 'still' else [15,15,16,17,17,16][i]
                cell[y:y+2,33] = cell[y,34] = (54,244,255,255)
                if i%2 and not (fault=='seam' and i==5):
                    cell[23:38,20:45] = (150,174,202,255)
                if fault == 'wide' and i==2:
                    cell[19,46:49] = (53,56,99,255)
                if fault == 'lift' and i==2:
                    cell[53,36:41] = 0
                # Frame 5 differs from frame 6 even though 6 loops back to 1.
                if fault == 'seam' and i==4:
                    cell[23:38,20:45] = (207,221,231,255)
            return measure('idle', [0]*6, fixture=pose)
        valid = check()
        self.assertNotIn('G8', valid)
        for rule in ('I1','I2','I3','I4'):
            self.assertTrue(valid[rule], rule)
        for case,rule in [('still','I1'),('wide','I2'),('drift','I3'),('lift','I3'),('seam','I4')]:
            self.assertFalse(check(case)[rule], case)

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


class AttackTests(unittest.TestCase):
    def setUp(self):
        script = Path(__file__).resolve().parents[3]/'.agents/skills/sprite-animation/scripts/gate.py'
        self.api = runpy.run_path(str(script))
        self.frames = np.zeros((9,64,96,4), np.uint8)
        self.frames[:,53,38:44,3] = 255
        self.frames[:,53,55:61,3] = 255
        self.masks = np.zeros_like(self.frames)
        self.frames[5:7,30,26:,3] = self.masks[5:7,30,26:,3] = 255
        self.idle = np.zeros((8,64,64,4), np.uint8)
        self.idle[:,10:20,10:20,3] = 255
        self.ms = [100]*5+[70,70,100,100]
        self.changes = [90]*8
        self.stats = [dict(h=h,w=w,n=180,bot=53) for h,w in
                      zip([53,53,45,46,46,52,43,41,42],[38,41,40,40,40,70,70,56,33])]

    def check(self):
        gates = {}
        self.api['attack_checks'](lambda name,rule,value,ok: gates.update({name:ok}),
                                  self.frames,self.stats,self.changes,self.idle,self.masks,self.ms)
        return gates

    def test_timing_and_nonfinite(self):
        self.assertEqual(self.check(),dict.fromkeys(['A1','A2','A3','A4','A5'],True))
        self.ms[5] = 90
        self.assertFalse(self.check()['A5'])
        self.ms[5] = 60
        self.changes[5] = float('nan')
        self.assertFalse(self.check()['A5'])

    def test_geometry_and_area(self):
        self.stats[2]['w'] = 42
        self.stats[6]['n'] = 200
        self.frames[7,53,38:44,3] = 0
        self.assertEqual(self.check(),dict(A1=False,A2=True,A3=False,A4=False,A5=True))

    def test_visible_arc(self):
        self.masks[5,30,80,3] = 0
        self.assertFalse(self.check()['A2'])
        self.masks[5,30,80,3] = 255
        self.frames[6,30,95,3] = 0
        self.assertFalse(self.check()['A2'])
        self.masks[6,30,95,3] = 0
        self.assertFalse(self.check()['A2'])

    def test_right_edge_at_95(self):
        a = np.zeros_like(self.frames[0])
        a[10:17,60:96] = (19,18,43,255)
        a[11:16,61:95] = (53,56,99,255)
        a[12,83:85] = (54,244,255,255)
        f = self.api['frame'](a)
        self.assertEqual(f['lone_pct'],0)
        self.assertFalse(f['outline_breaks'])
        a[12,95] = (53,56,99,255)
        self.assertIn([95,12], self.api['frame'](a)['outline_breaks'])


class ActionTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        path = Path(__file__).resolve().parents[3]/'.agents/skills/sprite-animation/scripts/gate.py'
        cls.api = runpy.run_path(str(path))

    def check(self, kind, heights, widths, changes, lifts=None, duration=100):
        count = len(heights)
        fr = np.zeros((count,64,64,4), dtype=np.uint8)
        for i, lift in enumerate(lifts or [0]*count):
            fr[i,53-lift,20:27,3] = fr[i,53-lift,34:41,3] = 255
        stats = [dict(h=h, w=w, top=54-h-lift, bot=53-lift, eye_x=34)
                 for h,w,lift in zip(heights,widths,lifts or [0]*count,strict=True)]
        result = {}
        self.api['action_checks'](lambda k,r,v,ok: result.update({k:ok}), kind,
                                  fr, stats, changes, [duration]*count)
        return {k for k,v in result.items() if not v}

    def test_hurt_and_time(self):
        self.assertEqual(self.check('hurt',[45]*4,[28]*4,[70,120,80]),set())
        self.assertEqual(self.check('hurt',[45]*4,[28]*4,[69,120,80],[1,0,0,0],90),
                         {'T1','T2','H3','H4'})

    def test_death_final_pair_and_flight(self):
        h,w = [45]*6+[26]*5,[30]*6+[56]*5
        self.assertEqual(self.check('death',h,w,[90]*8+[15,43],[0,1,4,2]+[0]*7),set())
        self.assertEqual(self.check('death',h,w,[90]*8+[14,43]),{'D1','D4'})

    def test_crouch_constant_width(self):
        h = [41,32,32,32,36,41]
        self.assertEqual(self.check('crouch',h,[30]*6,[0]*5),set())
        self.assertEqual(self.check('crouch',h,[30]*5+[29],[0]*5),{'C2'})

    def test_dashes_and_slides_use_only_the_hold(self):
        self.assertEqual(self.check('dash',[40]*4+[41,43,44],[40]*7,
                                    [17,30,18,75,90,80]),set())
        self.assertEqual(self.check('dash',[40]*4+[41,43,44],[40]*7,
                                    [17,float('nan'),18,75,90,80]),{'DA2'})
        self.assertEqual(self.check('slide',[26,26,26,30,40],[42]*5,[5,16,90,90]),set())
        self.assertEqual(self.check('slide',[26,26,26,30,40],[42]*5,[5,17,90,90]),{'S2'})

    def test_braking_is_additive(self):
        def failures(h,eyes,ms):
            stats = [dict(h=v,w=42,bot=53,eye_x=x) for v,x in zip(h,eyes,strict=True)]
            result = set()
            self.api['action_checks'](lambda k,r,v,ok: None if ok else result.add(k),
                'slide', [], stats, [8,12,78,90,85,63,49], ms, brake=True)
            return result
        h = [26,26,26,30,40,37,42,45]
        x = [29,29,29,35,38,33,35,38]
        self.assertEqual(failures(h,x,[100]*8),set())
        self.assertEqual(failures(h,x,[100]*5),{'T1'})
        self.assertEqual(failures(h[:5]+[40,42,45],x,[100]*8),{'BR1'})
        self.assertEqual(failures(h,[34]*8,[100]*8),{'BR2'})
        self.assertEqual(failures(h[:4]+[39,37,42,45],x,[100]*8),{'S3'})

    def test_fallen_visor_must_exist(self):
        a = np.zeros((64,64,4),dtype=np.uint8)
        a[24:54,5:61] = (19,18,43,255)
        self.assertTrue(np.isnan(self.api['frame'](a,fallen=True)['eye_x']))
        a[42,10] = (54,244,255,255)
        self.assertTrue(np.isnan(self.api['frame'](a)['eye_x']))
        self.assertEqual(self.api['frame'](a,fallen=True)['eye_x'],10)


if __name__ == '__main__':
    unittest.main()
