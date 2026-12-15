"""Install two local launchd definitions or verify the private source pin before a tick."""
import hashlib
import json
import os
from pathlib import Path
import plistlib
import subprocess
import sys

ROOT=Path(__file__).resolve().parents[1]
HOME=ROOT/'.local/production'
MODULES={'production-refresh':'analytics.refresh','broad-history':'analytics.history_runner'}
PIN=HOME/'runtime.json'


def manifest():
    paths=subprocess.check_output(['git','ls-files','--cached','--others','--exclude-standard','-z','--',
        'analytics','scripts','lib','deploy','data','public-site','overview.css','browser/verify-release.mjs'])
    return {p:hashlib.sha256(Path(p).read_bytes()).hexdigest()
            for p in paths.decode().split('\x00') if p and not p.endswith('.md')}


if __name__=='__main__':
    os.chdir(ROOT)
    os.umask(0o077)
    action,=sys.argv[1:]
    if action=='install':
        if subprocess.check_output(['git','status','--porcelain']):
            raise ValueError('Require clean reviewed checkout')
        revision=subprocess.check_output(['git','rev-parse','HEAD'],text=True).strip()
        files=manifest()
        folder=Path.home()/'Library/LaunchAgents'
        if PIN.exists() or any((folder/f'com.tempo-mpp.{name}.plist').exists() for name in MODULES):
            raise ValueError('Existing install requires explicit retirement')
        PIN.write_text(json.dumps(dict(revision=revision,files=files)))
        for name in MODULES:
            label='com.tempo-mpp.'+name
            spec=dict(Label=label,ProgramArguments=[sys.executable,str(Path(__file__).resolve()),name],
                      WorkingDirectory=str(ROOT),RunAtLoad=True,StartInterval=300,
                      EnvironmentVariables=dict(PATH='/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin',
                          TEMPO_BACKEND='duckdb',PYTHONUNBUFFERED='1'),
                      StandardOutPath=str(HOME/(name+'.log')),StandardErrorPath=str(HOME/(name+'.err')))
            with (folder/(label+'.plist')).open('xb') as f:
                plistlib.dump(spec,f)
    else:
        if json.loads(PIN.read_bytes())['files']!=manifest():
            raise ValueError('Runtime files changed. Review and repin before restarting.')
        os.execv(sys.executable,[sys.executable,'-m',MODULES[action],str(ROOT/'.local/production.json')])
