"""Cooperating local writers only; no TTL, remote lease or forced takeover."""
import json
import os
from pathlib import Path
import stat

MARKER = '.pipeline.json'


def check_owner(home, *, mutation=True):
    home = Path(home).resolve()
    marker = home / MARKER
    if not marker.exists():
        coordinator=os.environ.get('TEMPO_PIPELINE_HOME')
        if coordinator and str(home) in json.loads((Path(coordinator)/'pipeline.json').read_text())['stores'].values():
            raise ValueError('Missing pipeline binding')
        return
    if marker.is_symlink():
        raise ValueError('Invalid pipeline binding')
    binding = json.loads(marker.read_text())
    root = Path(binding['coordinator'])
    if str(root) != os.environ.get('TEMPO_PIPELINE_HOME'):
        raise ValueError('Bound store requires its pipeline owner')
    fd = int(os.environ.get('TEMPO_PIPELINE_FD', '-1'))
    held = os.fstat(fd)
    current = (root/'writer.lock').stat()
    if not stat.S_ISREG(held.st_mode) or (held.st_dev, held.st_ino) != (current.st_dev, current.st_ino):
        raise ValueError('Pipeline lock changed')
    owner = json.loads((root/'owner.json').read_text())
    if mutation and owner.get('operation') == 'restore':
        raise ValueError('Restore owner cannot mutate active stores')
    spec = json.loads((root/'pipeline.json').read_text())
    if (owner['token'] != os.environ.get('TEMPO_PIPELINE_TOKEN') or
            binding['id'] != spec['id'] or str(home) not in spec['stores'].values()):
        raise ValueError('Pipeline ownership lost or store relocated without recovery')
