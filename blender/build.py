"""Rebuild every model:  npm run assets            (all)
                       npm run assets -- ships      (one group: ships captains props islands)
                       npm run assets -- ships --preview /some/dir   (also render stills)"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True
import importlib
args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
pv = None
if '--preview' in args:
    i = args.index('--preview'); pv = args[i + 1]; os.makedirs(pv, exist_ok=True); del args[i:i + 2]
groups = [a for a in args if ':' not in a] or (['ships', 'captains', 'props', 'islands'] if not args else [])
for g in groups: importlib.import_module(g).build_all(pv=pv)
for a in args:
    if ':' in a: g, only = a.split(':'); importlib.import_module(g).build_all(only=only.split(','), pv=pv)
