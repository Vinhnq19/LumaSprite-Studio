"""Compatibility entry point for T10 commands and existing inspection scripts."""
from pathlib import Path
import runpy

_script = Path(__file__).resolve().parents[3] / '.agents/skills/sprite-animation/scripts/gate.py'
_gate = runpy.run_path(str(_script))
cells, frame, components, change_pct, main = (_gate[k] for k in
    ('cells', 'frame', 'components', 'change_pct', 'main'))

if __name__ == '__main__':
    main()
