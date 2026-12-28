"""How much of the memory it was given a game uses.

What the whole process takes says little about that: Java keeps memory it once needed, Zomboid's takes all of it right at the start, and
running Java costs some more besides. But Java counts what's really in use, and keeps the counts in a small file that its own user can read
(jstat reads the same one). So the helpers that run as the game's user look here, and nothing has to be asked of the game.
"""
import os
import pwd
import struct

BIG = 1 << 20  # it's 32 KB, unless someone made it bigger


def counters(data):
    """{name: number or text} from Java's own file, version 2.0 of it, which every Java since 5 writes."""
    if data[:4] != b"\xca\xfe\xc0\xc0" or data[5] != 2 or not data[7]:  # the last one is 0 while Java still starts
        raise ValueError("not Java's counters")
    order, found = "<" if data[4] == 1 else ">", {}
    place, count = struct.unpack_from(order + "ii", data, 24)
    for _ in range(count):
        size, name, many, kind, _, _, _, value = struct.unpack_from(order + "iiibbbbi", data, place)
        if size <= 0:
            raise ValueError("a broken count")
        name = data[place + name:data.index(b"\0", place + name)].decode("ascii")
        if many:
            found[name] = data[place + value:place + value + many].split(b"\0")[0].decode("utf-8", "replace")
        elif kind == ord("J"):
            found[name], = struct.unpack_from(order + "q", data, place + value)
        place += size
    return found


def in_use(found):
    """What was still in use when Java last cleaned up, and the most it can get, in bytes. Between two times, G1 fills its "eden" with what
    nearly all goes again, so counting that would only make the number jump."""
    used, most = 0, []
    gc = "sun.gc.generation."
    names = [str(found.get(f"sun.gc.collector.{i}.name", "")) for i in range(4)]
    for i in range(4):
        if f"{gc}{i}.name" not in found:
            break
        most.append(found[f"{gc}{i}.maxCapacity"])
        for j in range(found.get(f"{gc}{i}.spaces", 0)):
            if not (found[f"{gc}{i}.space.{j}.name"] == "eden" and any("G1" in name for name in names)):
                used += found[f"{gc}{i}.space.{j}.used"]
    # The older ways to clean up split the memory in two. For the newer ones each part can become all of it.
    whole = max(most) if any(name.startswith(("G1", "ZGC", "Shenandoah")) for name in names) else sum(most)
    if not 0 < whole < 1 << 50 or not 0 <= used:
        raise ValueError("that can't be")
    return min(used, whole), whole


def look(pid):
    """{"used", "most"} for a game of this same user, or {} if its Java doesn't say. Some start commands switch the file off."""
    if type(pid) is not int or pid <= 1:
        return {}
    try:
        # In the game's own /tmp, which can be another one than ours.
        path = f"/proc/{pid}/root/tmp/hsperfdata_{pwd.getpwuid(os.getuid()).pw_name}/{pid}"
        with open(os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), "rb") as f:
            used, most = in_use(counters(f.read(BIG)))
        return {"used": used, "most": most}
    except (OSError, ValueError, KeyError, IndexError, TypeError, struct.error):
        return {}
