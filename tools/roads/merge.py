"""Merge strip outputs (dirs with d/, c/, index.json) into the repo's roads/ folder."""
import json,os,shutil,sys
dst=sys.argv[1];idx=json.load(open(f'{dst}/index.json'))
for src in sys.argv[2:]:
    s=json.load(open(f'{src}/index.json'))
    for lv,L in s['levels'].items():
        T=idx['levels'][lv]['tiles'];assert idx['levels'][lv]['deg']==L['deg']
        for k,n in L['tiles'].items():
            assert k not in T,(src,lv,k)
            shutil.copy(f'{src}/{lv}/{k}.bin.gz',f'{dst}/{lv}/{k}.bin.gz');T[k]=n
json.dump(idx,open(f'{dst}/index.json','w'),separators=(',',':'))
print({lv:len(L['tiles']) for lv,L in idx['levels'].items()})
