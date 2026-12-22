"""QR codes, for pairing a phone or computer with the panel: the page shows one, and the device's camera opens it.

Written out here, so the panel still needs nothing beyond Python itself. It makes byte-mode codes with medium error
correction (about 15% of a code can be scratched or covered), versions 1 to 10: up to 213 bytes, plenty for an address.

  rows(text)    the code as lines of 1s and 0s, which the page draws with the quiet border scanners need
  matrix(text)  the code as rows of True (dark) and False (light)
"""

# Medium error correction for each version: the error codewords in each block, and the blocks as (count, data codewords).
BLOCKS = {1: (10, [(1, 16)]), 2: (16, [(1, 28)]), 3: (26, [(1, 44)]), 4: (18, [(2, 32)]), 5: (24, [(2, 43)]),
          6: (16, [(4, 27)]), 7: (18, [(4, 31)]), 8: (22, [(2, 38), (2, 39)]), 9: (22, [(3, 36), (2, 37)]),
          10: (26, [(4, 43), (1, 44)])}
ALIGN = {1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34], 7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46], 10: [6, 28, 50]}
MEDIUM = 0b00  # the error correction level, as the format bits write it

EXP, LOG = [0] * 512, [0] * 256
_x = 1
for _i in range(255):
    EXP[_i], LOG[_x] = _x, _i
    _x <<= 1
    if _x & 0x100:
        _x ^= 0x11D
for _i in range(255, 512):
    EXP[_i] = EXP[_i - 255]


def multiply(a, b):
    return 0 if a == 0 or b == 0 else EXP[LOG[a] + LOG[b]]


def error_words(data, count):
    """Reed-Solomon: the remainder of the data, as a polynomial, by the generator with roots 1, a, a^2, ..."""
    generator = [1]
    for i in range(count):
        generator = [a ^ multiply(b, EXP[i]) for a, b in zip(generator + [0], [0] + generator)]
    rest = list(data) + [0] * count
    for i in range(len(data)):
        factor = rest[i]
        if factor:
            for j, g in enumerate(generator):
                rest[i + j] ^= multiply(g, factor)
    return rest[len(data):]


def codewords(text):
    data = text.encode("utf-8")
    for version, (ec, groups) in BLOCKS.items():
        capacity = sum(n * size for n, size in groups)
        length_bits = 8 if version < 10 else 16
        if 4 + length_bits + 8 * len(data) <= 8 * capacity:
            break
    else:
        raise ValueError("too long for a QR code here")
    bits = "0100" + format(len(data), f"0{length_bits}b") + "".join(format(b, "08b") for b in data)
    bits += "0" * min(4, 8 * capacity - len(bits))
    bits += "0" * (-len(bits) % 8)
    words = [int(bits[i:i + 8], 2) for i in range(0, len(bits), 8)]
    words += [0xEC, 0x11] * ((capacity - len(words)) // 2) + [0xEC] * ((capacity - len(words)) % 2)
    blocks, at = [], 0
    for n, size in groups:
        for _ in range(n):
            blocks.append(words[at:at + size])
            at += size
    errors = [error_words(block, ec) for block in blocks]
    out = [block[i] for i in range(max(map(len, blocks))) for block in blocks if i < len(block)]
    out += [e[i] for i in range(ec) for e in errors]
    return version, out


def bch(value, generator, shift):
    rest = value << shift
    top = generator.bit_length()
    while rest.bit_length() >= top:
        rest ^= generator << (rest.bit_length() - top)
    return (value << shift) | rest


MASKS = [lambda r, c: (r + c) % 2 == 0, lambda r, c: r % 2 == 0, lambda r, c: c % 3 == 0, lambda r, c: (r + c) % 3 == 0,
         lambda r, c: (r // 2 + c // 3) % 2 == 0, lambda r, c: r * c % 2 + r * c % 3 == 0,
         lambda r, c: (r * c % 2 + r * c % 3) % 2 == 0, lambda r, c: ((r + c) % 2 + r * c % 3) % 2 == 0]


def base(version):
    """The fixed patterns, with None where data goes."""
    size = 17 + 4 * version
    grid = [[None] * size for _ in range(size)]
    fixed = [[False] * size for _ in range(size)]

    def put(r, c, dark):
        if 0 <= r < size and 0 <= c < size:
            grid[r][c], fixed[r][c] = dark, True

    for top, left in ((0, 0), (0, size - 7), (size - 7, 0)):
        for r in range(-1, 8):
            for c in range(-1, 8):
                ring = max(abs(r - 3), abs(c - 3))
                put(top + r, left + c, ring != 2 and ring != 4 and 0 <= r <= 6 and 0 <= c <= 6)
    for i in range(8, size - 8):
        put(6, i, i % 2 == 0)
        put(i, 6, i % 2 == 0)
    spots = ALIGN[version]
    for r in spots:
        for c in spots:
            if (r, c) in ((spots[0], spots[0]), (spots[0], spots[-1]), (spots[-1], spots[0])):
                continue  # under a finder pattern
            for dr in range(-2, 3):
                for dc in range(-2, 3):
                    put(r + dr, c + dc, max(abs(dr), abs(dc)) != 1)
    put(size - 8, 8, True)  # always dark
    for i in range(9):  # kept for the format bits
        if not fixed[8][i]:
            put(8, i, False)
        if not fixed[i][8]:
            put(i, 8, False)
    for i in range(8):
        put(8, size - 1 - i, False)
        put(size - 1 - i, 8, False)
    if version >= 7:
        bits = bch(version, 0x1F25, 12)
        for i in range(18):
            dark = bool(bits >> i & 1)
            put(i // 3, size - 11 + i % 3, dark)
            put(size - 11 + i % 3, i // 3, dark)
    return grid, fixed


def place(grid, fixed, words):
    size = len(grid)
    bits = [w >> (7 - i) & 1 for w in words for i in range(8)]
    at, upward, c = 0, True, size - 1
    while c > 0:
        if c == 6:
            c -= 1  # the timing column is skipped
        for i in range(size):
            r = size - 1 - i if upward else i
            for cc in (c, c - 1):
                if not fixed[r][cc]:
                    grid[r][cc] = bool(bits[at]) if at < len(bits) else False
                    at += 1
        upward = not upward
        c -= 2


def format_bits(grid, mask):
    size = len(grid)
    bits = bch(MEDIUM << 3 | mask, 0x537, 10) ^ 0x5412
    spots = [(8, 0), (8, 1), (8, 2), (8, 3), (8, 4), (8, 5), (8, 7), (8, 8), (7, 8), (5, 8), (4, 8), (3, 8), (2, 8), (1, 8), (0, 8)]
    for i, (r, c) in enumerate(spots):  # bit 14 first
        grid[r][c] = bool(bits >> (14 - i) & 1)
    for i in range(15):
        dark = bool(bits >> (14 - i) & 1)
        if i < 7:
            grid[size - 1 - i][8] = dark
        else:
            grid[8][size - 15 + i] = dark


def penalty(grid):
    size, score = len(grid), 0
    lines = grid + [list(col) for col in zip(*grid)]
    for line in lines:
        run = 1
        for i in range(1, size + 1):
            if i < size and line[i] == line[i - 1]:
                run += 1
            else:
                score += run - 2 if run >= 5 else 0
                run = 1
        text = "".join("1" if x else "0" for x in line)
        score += 40 * sum(text.count(p) for p in ("10111010000", "00001011101"))
    for r in range(size - 1):
        for c in range(size - 1):
            if grid[r][c] == grid[r][c + 1] == grid[r + 1][c] == grid[r + 1][c + 1]:
                score += 3
    dark = sum(map(sum, grid)) * 100 // (size * size)
    return score + 10 * (abs(dark - 50) // 5)


def matrix(text):
    version, words = codewords(text)
    best = None
    for mask, rule in enumerate(MASKS):
        grid, fixed = base(version)
        place(grid, fixed, words)
        for r in range(len(grid)):
            for c in range(len(grid)):
                if not fixed[r][c] and rule(r, c):
                    grid[r][c] = not grid[r][c]
        format_bits(grid, mask)
        score = penalty(grid)
        if best is None or score < best[0]:
            best = (score, grid)
    return best[1]


def rows(text):
    """The code as lines of 1s and 0s, for a page to draw. 1 is dark."""
    return ["".join("1" if dark else "0" for dark in row) for row in matrix(text)]
