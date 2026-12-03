"""Whale-specific occlusion: raised hands pass in front of hanging side locks.
Keep the face and head accessories protected; do not change installed skill.
"""
import inspect
import rigkit.extras as ex
source=inspect.getsource(ex)
source=source.replace("_, above = over(base[last+1:], L)","_, above = over([n for n in base[last+1:] if not n.startswith('Hair_Side')], L)")
source=source.replace("after=body+[p for p in POSES.values()]", "after=base+[p for p in POSES.values()]")
source=source.replace("model, _ = over(base[:first]+[layer]+base[last+1:], L)","model, _ = over([n for n in base if n not in body]+[layer], L)")
exec(compile(source,ex.__file__,'exec'),ex.__dict__)
ex.main()
