"""Numerical checks for II.1. Run with Python 3; standard library only.

Byte-pair encoding is run on the corpus printed with Algorithm 1 of Sennrich,
Haddow and Birch (2016). The end-of-word marker, </w> in the paper, is written
_ here. Every number quoted in the chapter, its four propositions, its five
problems and its ten exercises is asserted or printed below.
"""
import unicodedata
from itertools import product
from math import cos, exp, inf, isclose, log, prod, sin, sqrt


def close(actual, expected, tol=1e-9):
    assert isclose(actual, expected, rel_tol=tol, abs_tol=tol), (actual, expected)


def six(values):
    return [round(v, 6) + 0.0 for v in values]


# ── Strings, bytes and normalisation ──────────────────────────────────────
def strip_accents(text):
    """The uncased BERT step: lower-case, decompose, drop every Mn character."""
    text = unicodedata.normalize("NFD", text.lower())
    return "".join(c for c in text if unicodedata.category(c) != "Mn")


flower, fruit = "\u09ab\u09c1\u09b2", "\u09ab\u09b2"
assert flower != fruit and strip_accents(flower) == fruit
assert (len(flower), len(fruit)) == (3, 2)
assert unicodedata.category("\u09c1") == "Mn"
for a, b in (("Résumé", "resume"), ("Polish", "polish"), ("US", "us")):
    assert strip_accents(a) == b
composed, decomposed = "\u00e9", "e\u0301"
assert composed != decomposed
assert unicodedata.normalize("NFC", decomposed) == composed
assert [len(s.encode()) for s in (composed, decomposed)] == [2, 3]
squared = "10\u00b2"
assert unicodedata.normalize("NFKC", squared) == "102"
assert unicodedata.normalize("NFC", squared) == squared
bangla = "\u09ac\u09be\u0982\u09b2\u09be"
assert (len(bangla), len(bangla.encode())) == (5, 15)
assert (len("unhappiness"), len("unhappiness".encode())) == (11, 11)
assert unicodedata.normalize("NFC", flower) == flower
rra, dda_nukta = "\u09dc", "\u09a1\u09bc"
assert unicodedata.normalize("NFC", rra) == unicodedata.normalize("NFC", dda_nukta) == dda_nukta
print("X03 NFC joins both spellings of e-acute, keeps 10^2 and the flower, and writes",
      "U+09DC as", len(unicodedata.normalize("NFC", rra)), "code points")


def entropy_of(ps):
    return -sum(p*log(p) for p in ps if p)


close(entropy_of([0.5, 0.5]) - entropy_of([1.0]), log(2))
print("P01 two equally likely strings merged lose", round(log(2), 6), "nats, one bit")
print("P01 accent stripping sends flower to fruit: True; e-acute is 2 or 3 bytes;",
      "NFKC sends 10^2 to", unicodedata.normalize("NFKC", squared) + ";",
      "Bangla:", len(bangla), "characters,", len(bangla.encode()), "bytes")


def chunk_left(digits, k=3):
    return [digits[i:i + k] for i in range(0, len(digits), k)]


def chunk_right(digits, k=3):
    head = len(digits) % k
    return ([digits[:head]] if head else []) + chunk_left(digits[head:], k)


assert chunk_left("1234567") == ["123", "456", "7"]
assert chunk_right("1234567") == ["1", "234", "567"]
assert [int("456" + "0"*(n - 6)) for n in (7, 8, 9)] == [4560, 45600, 456000]
assert [chunk_left("123456789"[:n])[1] for n in (7, 8, 9)] == ["456"]*3
print("P01 1234567 from the left", chunk_left("1234567"), "from the right",
      chunk_right("1234567"))


# ── Byte-pair encoding ────────────────────────────────────────────────────
def count_pairs(words):
    pairs = {}
    for symbols, freq in words:
        for pair in zip(symbols, symbols[1:]):
            pairs[pair] = pairs.get(pair, 0) + freq
    return pairs


def merge(symbols, pair):
    out, i = [], 0
    while i < len(symbols):
        if symbols[i:i + 2] == pair:
            out.append(symbols[i] + symbols[i + 1])
            i += 2
        else:
            out.append(symbols[i])
            i += 1
    return tuple(out)


def size(words):
    return sum(freq*len(symbols) for symbols, freq in words)


def learn(words, steps, last_tie=False):
    """Merge the most frequent pair; a tie goes to the pair met first."""
    merges, history = [], []
    for _ in range(steps):
        pairs = count_pairs(words)
        order = list(pairs)[::-1] if last_tie else list(pairs)
        best = max(order, key=pairs.get)
        before = size(words)
        words = [(merge(symbols, best), freq) for symbols, freq in words]
        merges.append(best)
        history.append((best[0] + best[1], pairs[best], before - size(words)))
    return merges, history, words


def encode(word, merges):
    symbols = tuple(word)
    for pair in merges:
        symbols = merge(symbols, pair)
    return list(symbols)


def corpus(table):
    return [(tuple(word), freq) for word, freq in table]


paper = corpus([("low_", 5), ("lower_", 2), ("newest_", 6), ("widest_", 3)])
first = count_pairs(paper)
alphabet = {s for symbols, _ in paper for s in symbols}
assert size(paper) == 95 and len(alphabet) == 11
assert {p: n for p, n in first.items() if n >= 7} == {
    ("l", "o"): 7, ("o", "w"): 7, ("w", "e"): 8,
    ("e", "s"): 9, ("s", "t"): 9, ("t", "_"): 9}
merges, history, final = learn(paper, 5)
assert history == [("es", 9, 9), ("est", 9, 9), ("est_", 9, 9), ("lo", 7, 7), ("low", 7, 7)]
assert size(final) == 54
assert encode("lowest_", merges) == ["low", "est_"]
assert sum(f for symbols, f in paper if "".join(symbols).endswith("est_")) == 9
assert sum(f for _, f in paper) == 16
assert encode("newer_", merges) == ["n", "e", "w", "e", "r", "_"]
print("B01 95 symbols, 11 distinct; merges", ", ".join(f"{m} ({n})" for m, n, _ in history),
      "-> 54 symbols, 16 pieces; lowest_ ->", encode("lowest_", merges),
      "newer_ ->", len(encode("newer_", merges)), "pieces")
sizes = [size(learn(paper, k)[2]) for k in range(6)]
assert sizes == [95, 86, 77, 68, 61, 54]
assert count_pairs(learn(paper, 3)[2])["w", "e"] == 2
later = learn(paper, 8)
assert [(m, n) for m, n, _ in later[1][5:]] == [("ne", 6), ("new", 6), ("newest_", 6)]
assert size(later[2]) == 36
print("B01 sizes", sizes, "; merges 6 to 8:", [m for m, _, _ in later[1][5:]], "->", size(later[2]))
other, other_history, _ = learn(paper, 5, last_tie=True)
print("B01 ties broken the other way:", [m for m, _, _ in other_history])
assert [m for m, _, _ in other_history] == ["t_", "st_", "est_", "ow", "low"]
assert encode("west_", merges) == ["w", "est_"] == encode("west_", other)
assert encode("lowest_", other) == ["low", "est_"]
assert encode("host_", merges) == ["h", "o", "s", "t", "_"]
assert encode("host_", other) == ["h", "o", "st_"]
print("B01 host_ under the two merge lists:", encode("host_", merges), encode("host_", other))


def sequences(n):
    """Every sequence of the pieces a, b and ab that spells n letters."""
    if n == 0:
        return [()]
    short = [seq + (v,) for seq in sequences(n - 1) for v in "ab"]
    return short + ([seq + ("ab",) for seq in sequences(n - 2)] if n > 1 else [])


assert [len(sequences(n)) for n in range(4)] == [1, 2, 5, 12]
strings = ["".join(s) for s in product("ab", repeat=3)]
produced = {tuple(encode(s, [("a", "b")])) for s in strings}
never = sorted(" ".join(s) for s in sequences(3) if s not in produced)
assert len(strings) == len(produced) == 8
assert never == ["a a b", "a b a", "a b b", "b a b"]
print("X02", len(sequences(3)), "sequences spell", len(strings), "strings; never produced:", never)
assert count_pairs([(tuple("aaaa"), 1)]) == {("a", "a"): 3}
assert merge(tuple("aaaa"), ("a", "a")) == ("aa", "aa")
print("P02 in aaaa the pair aa is counted 3 times and replaced", 4 - len(merge(tuple("aaaa"), ("a", "a"))))

cats = corpus([("cat_", 3), ("cats_", 2), ("bat_", 3), ("bats_", 2)])
cat_merges, cat_history, cat_final = learn(cats, 3)
assert cat_history == [("at", 10, 10), ("at_", 6, 6), ("ats", 4, 4)]
tied = count_pairs(learn(cats, 2)[2])
assert tied["at", "s"] == tied["s", "_"] == max(tied.values()) == 4
assert size(cats) == 44 and size(cat_final) == 24
assert encode("rats_", cat_merges) == ["r", "ats", "_"]
assert encode("cats_", cat_merges) == ["c", "ats", "_"]
known = {s for symbols, _ in cats for s in symbols} | {a + b for a, b in cat_merges}
assert "r" not in known and len(known) == 9
print("X01", [f"{m} ({n})" for m, n, _ in cat_history], "44 symbols ->", size(cat_final),
      "; rats_ ->", encode("rats_", cat_merges), "with r unknown")

chain = corpus([("ab", 2), ("cd", 2), ("abcd", 3), ("bc", 3)])
assert count_pairs(chain) == {("a", "b"): 5, ("c", "d"): 5, ("b", "c"): 6}
greedy = size(learn(chain, 2)[2])


def best_two(words):
    sizes = {}
    for p in count_pairs(words):
        once = [(merge(s, p), f) for s, f in words]
        for q in count_pairs(once):
            sizes[p, q] = size([(merge(s, q), f) for s, f in once])
    return min(sizes.items(), key=lambda kv: kv[1])


best_pair, best_size = best_two(chain)
assert (size(chain), greedy, best_size) == (26, 17, 16)
assert set(best_pair) == {("a", "b"), ("c", "d")}
print("X05 26 symbols; two greedy merges leave", greedy, "; ab then cd leaves", best_size)

# ── Unigram segmentation ──────────────────────────────────────────────────
P = {"u": .10, "n": .10, "a": .10, "b": .05, "l": .10, "e": .15,
     "un": .10, "ab": .05, "le": .05, "able": .12, "una": .03, "ble": .05}
close(sum(P.values()), 1)
word, longest = "unable", max(map(len, P))


def segmentations(s, pieces):
    n, out = len(s), []
    for cuts in product((0, 1), repeat=n - 1):
        parts, start = [], 0
        for i, cut in enumerate(cuts, 1):
            if cut:
                parts.append(s[start:i])
                start = i
        parts.append(s[start:])
        if all(p in pieces for p in parts):
            out.append(parts)
    return out


def viterbi(s, p):
    best, back = [0.0] + [-inf]*len(s), [None]*(len(s) + 1)
    longest = max(map(len, p))
    for j in range(1, len(s) + 1):
        for i in range(max(0, j - longest), j):
            if s[i:j] in p and best[i] + log(p[s[i:j]]) > best[j]:
                best[j], back[j] = best[i] + log(p[s[i:j]]), i
    parts, j = [], len(s)
    while j:
        parts.append(s[back[j]:j])
        j = back[j]
    return best, parts[::-1]


def forward(s, p):
    total = [1.0] + [0.0]*len(s)
    longest = max(map(len, p))
    for j in range(1, len(s) + 1):
        total[j] = sum(total[i]*p[s[i:j]] for i in range(max(0, j - longest), j) if s[i:j] in p)
    return total


def longest_match(s, pieces):
    parts, i = [], 0
    while i < len(s):
        j = max(k for k in range(i + 1, len(s) + 1) if s[i:k] in pieces)
        parts.append(s[i:j])
        i = j
    return parts


def score(parts):
    return prod(P[p] for p in parts)


options = segmentations(word, P)
scored = sorted(((score(o), "|".join(o)) for o in options), reverse=True)
table, best_parts = viterbi(word, P)
total = forward(word, P)
assert best_parts == ["un", "able"] and longest_match(word, P) == ["una", "ble"]
close(score(best_parts), 0.012)
close(score(["una", "ble"]), 0.0015)
close(score(best_parts)/score(["una", "ble"]), 8)
close(exp(table[-1]), scored[0][0])
close(total[-1], sum(s for s, _ in scored))
print("B02", len(options), "segmentations; best", scored[0][1], f"{scored[0][0]:.6f}",
      "; next", ", ".join(f"{n} {s:.6f}" for s, n in scored[1:4]))
print("B02 best(j):", six(exp(t) for t in table), "log best", round(table[-1], 6))
print("B02 total(j):", six(total), "log total", round(log(total[-1]), 6),
      "; share of the best", round(scored[0][0]/total[-1], 6))
print("B02 greedy longest match", longest_match(word, P), f"{score(['una', 'ble']):.6f}")
ones = [round(c) for c in forward(word, dict.fromkeys(P, 1.0))]
assert ones == [1, 1, 2, 3, 5, 5, 15] and ones[-1] == len(options)
print("B02 the sum pass with every probability 1 counts segmentations:", ones,
      "; shares of the next two", [round(q/total[-1], 6) for q, _ in scored[1:3]])
lookups = sum(min(j, longest) for j in range(1, len(word) + 1))
assert (longest, lookups) == (4, 18)

threshold = P["un"]*P["able"]/P["ble"]
close(threshold, 0.24)
close(log(threshold) + log(P["ble"]), log(P["un"]) + log(P["able"]))
gain = P["un"]/(P["u"]*P["n"])
close(gain, 10)
weights = {**P, "una": threshold}
scaled = {v: w/sum(weights.values()) for v, w in weights.items()}
close(sum(weights.values()), 1.21)
for change, winner in ((0.999, ["un", "able"]), (1.001, ["una", "ble"])):
    trial = {**P, "una": threshold*change}
    trial = {v: w/sum(trial.values()) for v, w in trial.items()}
    assert viterbi(word, trial)[1] == winner
print("X06 una|ble overtakes un|able once the weight of una passes", round(threshold, 6),
      "which is p(una) =", round(scaled["una"], 6),
      "; un for u|n multiplies by", round(gain, 6), "log", round(log(gain), 6))


def paths(n, m):
    """Segmentations of n characters into pieces of at most m characters."""
    f = [1]
    for j in range(1, n + 1):
        f.append(sum(f[max(0, j - m):j]))
    return f[n]


def cells(n, m):
    return sum(min(j, m) for j in range(1, n + 1))


assert paths(6, 6) == 2**5 and cells(6, 4) == lookups
assert cells(50, 16) == 16*17//2 + 34*16 == 680
assert (cells(10, 2), paths(10, 2)) == (19, 89)
assert [paths(n, 2) for n in range(6)] == [1, 1, 2, 3, 5, 8]
print("X07 10 characters, pieces up to 2: 19 lookups, 89 segmentations;",
      "the 50-character count at 1e9 a second takes", round(paths(50, 16)/1e9/86400, 2), "days")
print("X07 50 characters, pieces up to 16:", cells(50, 16), "lookups against",
      f"{paths(50, 16):.6e}", "segmentations; unbounded pieces 2^49 =", f"{2**49:.6e}",
      "; segmentations per lookup", f"{paths(50, 16)/cells(50, 16):.3e}")

# ── The embedding table ───────────────────────────────────────────────────
E = [[1.0, 0.0], [0.0, 1.0], [1.0, 1.0], [-1.0, 0.0]]
U = [[1.0, 0.0], [0.0, 1.0], [1.0, -1.0], [0.0, 0.0]]
ids, target = [0, 2, 0], 1


def softmax(z):
    top = max(z)
    e = [exp(v - top) for v in z]
    return [v/sum(e) for v in e]


def mv(m, v):
    return [sum(p*q for p, q in zip(row, v)) for row in m]


def state(table):
    return [sum(table[i][c] for i in ids)/len(ids) for c in range(2)]


def loss(table, readout):
    return -log(softmax(mv(readout, state(table)))[target])


def gradients(table, tied):
    readout = table if tied else U
    h = state(table)
    p = softmax(mv(readout, h))
    err = [pv - (v == target) for v, pv in enumerate(p)]
    dh = [sum(err[v]*readout[v][c] for v in range(4)) for c in range(2)]
    lookup = [[ids.count(v)/len(ids)*g for g in dh] for v in range(4)]
    output = [[err[v]*hc for hc in h] for v in range(4)] if tied else [[0.0]*2]*4
    close(sum(err), 0)
    return h, p, dh, [[a + b for a, b in zip(r, s)] for r, s in zip(lookup, output)], lookup, output


def numeric(tied, eps=1e-6):
    out = []
    for v in range(4):
        row = []
        for c in range(2):
            up, down = [r[:] for r in E], [r[:] for r in E]
            up[v][c] += eps
            down[v][c] -= eps
            row.append((loss(up, up if tied else U) - loss(down, down if tied else U))/(2*eps))
        out.append(row)
    return out


one_hot = [[float(v == i) for v in range(4)] for i in ids]
assert [[sum(o[v]*E[v][c] for v in range(4)) for c in range(2)] for o in one_hot] == [E[i] for i in ids]
for tied in (False, True):
    h, p, dh, grad, lookup, output = gradients(E, tied)
    for a, b in zip(sum(grad, []), sum(numeric(tied), [])):
        close(a, b, 1e-7)
    name = "tied" if tied else "untied"
    print(f"B03 {name}: h {six(h)}; p {six(p)}; loss {-log(p[target]):.6f}; dL/dh {six(dh)}")
    print(f"B03 {name}: dL/dE rows", [six(r) for r in grad],
          "norms", six(sqrt(sum(c*c for c in r)) for r in grad))
    print(f"B03 {name}: reading term", [six(r) for r in lookup], "scoring term", [six(r) for r in output])
    unused = [v for v in range(4) if v not in ids]
    assert unused == [1, 3]
    assert all((max(map(abs, grad[v])) == 0) != tied for v in unused)

eta, lam, steps = 1e-3, 0.1, 100_000
kept = (1 - eta*lam)**steps
half = log(0.5)/log(1 - eta*lam)
print("X04 an unused row after", steps, "steps of decoupled weight decay:", f"{kept:.6e}",
      "of its start; halved every", round(half), "steps; exp(-10) =", f"{exp(-10):.6e}")

d, vocab, context, layers = 768, 50_257, 1024, 12
block = (d*3*d + 3*d) + (d*d + d) + (d*4*d + 4*d) + (4*d*d + d) + 2*2*d
token_table = vocab*d
gpt2 = token_table + context*d + layers*block + 2*d
assert (block, token_table, gpt2) == (7_087_872, 38_597_376, 124_439_808)
rest = gpt2 - token_table
byte_table = 256*d
print("B04 table", token_table, "of", gpt2, "parameters,", f"{token_table/gpt2:.4f};",
      f"{4*token_table} bytes in float32; untied would add", f"{token_table/gpt2:.4f}")
two_tables = 2*token_table/(gpt2 + token_table)
print("B04 with a second table for the output:", gpt2 + token_table, "parameters, tables",
      f"{two_tables:.4f}")
assert block == 12*d*d + 13*d
for size_v in (200_000,):
    print("B04 vocabulary", size_v, "table", size_v*d, "share", f"{size_v*d/(rest + size_v*d):.4f}")
print("B04 bytes: table", byte_table, "share", f"{byte_table/(rest + byte_table):.4f};",
      "at 4 bytes a token, attention entries", context**2, "->", (4*context)**2,
      "ratio", (4*context)**2//context**2)
batch = 8
shapes = {"ids": batch*context, "embeddings": batch*context*d, "logits": batch*context*vocab}
assert shapes == {"ids": 8192, "embeddings": 6_291_456, "logits": 411_705_344}
print("X08 numbers held:", shapes, "; logits", 4*shapes["logits"], "bytes, whole model", 4*gpt2, "bytes")
onehot_macs, reads = context*vocab*d, context*d
assert (onehot_macs, reads) == (39_523_713_024, 786_432)
assert 3 < shapes["logits"]/gpt2 < 4
print("X08 one-hot product", onehot_macs, "multiply-adds; lookup", reads, "reads; ratio", onehot_macs//reads)


def position_norm(pos, width):
    angles = [pos/10000**(2*i/width) for i in range(width//2)]
    return sqrt(sum(sin(a)**2 + cos(a)**2 for a in angles))


for pos in (0, 7, 500):
    close(position_norm(pos, 512), 16)
print("P03 d = 512: a row with entries of variance 1/d has squared norm 1 on average;",
      "times sqrt(d) its norm is about", round(sqrt(512), 6),
      "; every sinusoidal position vector has norm", round(position_norm(7, 512), 6))

# ── Static and contextual vectors ─────────────────────────────────────────
S = {"the": [0.0, 0.0], "river": [1.0, 0.0], "central": [0.0, 1.0], "bank": [0.5, 0.5]}


def mix(words):
    vecs = [S[w] for w in words]
    mean = [sum(v[c] for v in vecs)/len(vecs) for c in range(2)]
    return [[a + b for a, b in zip(v, mean)] for v in vecs]


def cosine(a, b):
    return sum(x*y for x, y in zip(a, b))/sqrt(sum(x*x for x in a)*sum(y*y for y in b))


one, two = mix(["the", "river", "bank"])[-1], mix(["the", "central", "bank"])[-1]
gap = sqrt(sum((a - b)**2 for a, b in zip(one, two)))
close(cosine(one, two), 12/13)
shuffled = mix(["bank", "river", "the"])[0]
assert all(isclose(a, b) for a, b in zip(shuffled, one))
print("B05 bank after one mixing step:", six(one), six(two), "distance", round(gap, 6),
      "cosine", round(cosine(one, two), 6), "; reordering the sentence changes nothing: True")
close(gap, sqrt(2)/3)
print("B05 in a sentence of 30 words the gap is sqrt(2)/30 =", round(sqrt(2)/30, 6))
share = 0.8
entropy = entropy_of([share, 1 - share])
centre = [share, 1 - share]
close(sum(q*sum((a - b)**2 for a, b in zip(centre, s)) for q, s in ((share, (1, 0)), (1 - share, (0, 1)))),
      2*share*(1 - share))
print("P04 senses 0.8 and 0.2: entropy", round(entropy, 6), "nats; best single vector", six(centre),
      "cosines", round(cosine(centre, [1, 0]), 6), round(cosine(centre, [0, 1]), 6))

old, new = [0.8, 0.2], [0.1, 0.9]
cross = -sum(p*log(q) for p, q in zip(new, old))
divergence = sum(p*log(p/q) for p, q in zip(new, old))
close(cross, entropy_of(new) + divergence)
print("X09 old bet on the old text", round(entropy_of(old), 6), "; on the new text", round(cross, 6),
      "= entropy", round(entropy_of(new), 6), "+ divergence", round(divergence, 6),
      "; ratio", round(cross/entropy_of(old), 2), "; cosine of the two rows", round(cosine(old, new), 6))


def matmul(a, b):
    return [[sum(x*y for x, y in zip(row, col)) for col in zip(*b)] for row in a]


def same(a, b):
    return all(isclose(x, y, abs_tol=1e-12) for r, s in zip(a, b) for x, y in zip(r, s))


r = 1/sqrt(2)
turn = [[r, r], [-r, r]]
back = [list(col) for col in zip(*turn)]
rows, W = [[1.0, 0.0], [1.0, 1.0]], [[2.0, -1.0], [0.5, 3.0]]
turned = matmul(rows, turn)
assert same(matmul(turn, back), [[1, 0], [0, 1]])
assert same(matmul(turned, matmul(back, W)), matmul(rows, W))
close(cosine(*turned), cosine(*rows))
order = [2, 0, 3, 1]
moved = [None]*4
for v, new_id in enumerate(order):
    moved[new_id] = E[v]
assert [moved[order[i]] for i in ids] == [E[i] for i in ids]
relu = [[max(c, 0.0) for c in row] for row in ([1.0, -1.0], matmul([[1.0, -1.0]], turn)[0])]
print("X10 rows", rows, "turned by 45 degrees", [six(t) for t in turned], "; cosine of both pairs",
      round(cosine(*turned), 6), "; ReLU of (1, -1)", six(relu[0]),
      ", turned, cut and turned back", six(matmul([relu[1]], back)[0]))
