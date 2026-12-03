"""Character-specific composition: keep rear curls visible around lowered hands.
Preserve upstream See-through layers rather than remove arm-gap hair.
The installed skill and its behavior for other characters stay unchanged.
"""
import inspect
import rigkit.seethrough as st
source=inspect.getsource(st)
old="if 'Hair_Back' in shapes and 'Body' in shapes:"
assert source.count(old)==1
source=source.replace(old,"if False:  # This chibi's rear curls are intentionally visible between arms and torso.")
exec(compile(source, st.__file__, 'exec'), st.__dict__)
st.main()
