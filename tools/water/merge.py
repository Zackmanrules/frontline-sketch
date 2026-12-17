"""Merge built lake folders into the game's water/ folder: python3 merge.py ../../water out/*"""
import json,os,shutil,sys
dst=sys.argv[1];os.makedirs(dst+'/t',exist_ok=True)
idx=json.load(open(dst+'/index.json')) if os.path.exists(dst+'/index.json') else None
for src in sys.argv[2:]:
    if not os.path.exists(src+'/index.json'):continue
    s=json.load(open(src+'/index.json'))
    if idx is None:idx={**s,'tiles':{}}
    for k,n in s['tiles'].items():
        assert k not in idx['tiles'],(src,k);shutil.copy(f'{src}/t/{k}.bin.gz',f'{dst}/t/{k}.bin.gz');idx['tiles'][k]=n
json.dump(idx,open(dst+'/index.json','w'),separators=(',',':'));print('tiles',len(idx['tiles']))
