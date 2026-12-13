"""
calibrate.py — ước lượng Elo của từng mức độ AI trên web bằng cách đấu với Stockfish.

Chạy (trong thư mục ai-services):
    python calibrate.py --quick          # chạy thử vài phút, kiểm tra mọi thứ hoạt động
    python calibrate.py                  # đo thật (chạy lại cùng lệnh để tiếp tục nếu bị ngắt)
    python calibrate.py --apply          # đo xong (hoặc đã đo xong) thì ghi elo vào levels.ts

Cần: pip install chess torch numpy  (+ matplotlib nếu muốn có biểu đồ)
     Stockfish: Colab/Ubuntu `apt-get install stockfish`; Windows tải tại stockfishchess.org
     rồi chạy với --stockfish C:\\duong\\dan\\stockfish.exe

Cách đo:
    * AI chơi giống hệt trên web: chỉ nhận FEN (không có lịch sử ván), temperature=0,
      số simulations đọc từ web-platform/lib/levels.ts.
    * Mốc cố định: Stockfish UCI_LimitStrength ở 1320/1500/1700.
    * Stockfish không yếu hơn 1320 được, nên có thêm "bậc thang": Random và
      Stockfish depth 1 trộn nước ngẫu nhiên (SF-mix). Elo của chúng được suy ra
      từ các ván đấu với nhau và với mốc.
    * Elo được ước lượng đồng thời cho tất cả bằng hợp lý cực đại (mô hình logistic),
      khoảng tin cậy 95% bằng bootstrap.

Kết quả (../results/calibration/): games.csv, meta.json, calibration.json,
calibration_report.md, calibration.png.
Lưu ý: .gitignore đang chặn *.csv và *.png — dùng `git add -f` nếu muốn commit.
"""
import argparse
import csv
import hashlib
import json
import math
import os
import random
import re
import shutil
import sys
import time
from collections import defaultdict
from pathlib import Path

import chess
import chess.engine
import numpy as np

SCRIPT_DIR = Path(__file__).resolve().parent
RESULTS_DIR = SCRIPT_DIR.parent / "results"
LEVELS_TS = SCRIPT_DIR.parent / "web-platform" / "lib" / "levels.ts"
WEB_MODEL_PATH = RESULTS_DIR / "web_model" / "pretrained_lichess.pt"

SF_ANCHORS = [1320, 1500, 1700]
SF_MIX = [75, 50, 25, 15, 10, 5]  # % nước đi ngẫu nhiên (bậc dày hơn khi gần 1320)
PRIOR_MEAN, PRIOR_SD = 1000.0, 1500.0   # rất yếu, chỉ để Elo không chạy ra vô cực
C = math.log(10) / 400

# Mỗi khai cuộc được chơi 2 ván (đổi màu). Cần nhiều khai cuộc vì AI chơi tất định:
# cùng thế xuất phát thì đi y hệt.
OPENINGS = [line.split() for line in """
e4 e5 Nf3 Nc6
e4 e5 Nc3 Nf6
e4 e5 Bc4 Nf6
e4 c5 Nf3 d6
e4 c5 Nc3 Nc6
e4 c5 c3 Nf6
e4 e6 d4 d5
e4 c6 d4 d5
e4 d5 exd5 Qxd5
e4 d6 d4 Nf6
e4 g6 d4 Bg7
e4 Nf6 e5 Nd5
d4 d5 c4 e6
d4 d5 c4 c6
d4 d5 Nf3 Nf6
d4 d5 Bf4 Nf6
d4 Nf6 c4 e6
d4 Nf6 c4 g6
d4 Nf6 Nf3 d5
d4 Nf6 Bg5 e6
d4 f5 g3 Nf6
d4 e6 c4 b6
c4 e5 Nc3 Nf6
c4 c5 Nf3 Nc6
c4 Nf6 Nc3 e6
Nf3 d5 g3 Nf6
Nf3 Nf6 c4 g6
g3 d5 Bg2 e5
b3 e5 Bb2 Nc6
f4 d5 Nf3 g6
""".strip().splitlines()]


# --------------------------------------------------------------------------- người chơi
class RandomPlayer:
    anchor = None

    def __init__(self, name):
        self.name = name

    def move(self, board, game_key):
        return random.choice(list(board.legal_moves))


class StockfishPlayer:
    def __init__(self, name, path, limit, options=None, random_pct=0, anchor=None):
        self.name, self.limit, self.random_pct, self.anchor = name, limit, random_pct, anchor
        self.engine = chess.engine.SimpleEngine.popen_uci(path)
        self.engine.configure({"Threads": 1, "Hash": 16, **(options or {})})

    def move(self, board, game_key):
        if random.random() * 100 < self.random_pct:
            return random.choice(list(board.legal_moves))
        return self.engine.play(board, self.limit, game=game_key).move


class AIPlayer:
    anchor = None

    def __init__(self, level, model):
        self.level, self.model = level, model
        self.name = f"AI-L{level['id']}"
        self.seconds, self.moves = 0.0, 0

    def move(self, board, game_key):
        from mcts import mcts_search
        start = time.perf_counter()
        # chess.Board(fen) = đúng như run_web.py: mất lịch sử nên MCTS không thấy lặp thế.
        move = mcts_search(chess.Board(board.fen()), self.model,
                           num_simulations=self.level["simulations"])
        self.seconds += time.perf_counter() - start
        self.moves += 1
        return move


# --------------------------------------------------------------------------- chuẩn bị
def load_levels(path):
    text = Path(path).read_text(encoding="utf-8")
    found = re.findall(r'\{\s*id:\s*"([^"]+)",\s*label:\s*"([^"]+)",\s*simulations:\s*(\d+)', text)
    if not found:
        raise SystemExit(f"Không đọc được danh sách mức độ trong {path}")
    return [{"id": i, "label": label, "simulations": int(s)} for i, label, s in found]


def find_stockfish(explicit):
    for path in (explicit, os.environ.get("STOCKFISH_PATH"),
                 shutil.which("stockfish"), "/usr/games/stockfish"):
        if path and os.path.isfile(path):
            return path
    raise SystemExit("Không tìm thấy Stockfish. Cài đặt hoặc truyền --stockfish <đường dẫn>.")


def load_model(args):
    import torch
    from model import ChessNet, load_checkpoint, find_latest_checkpoint

    # Cùng thứ tự ưu tiên với run_web.py
    path = args.checkpoint or os.environ.get("CHESS_AI_CHECKPOINT")
    if not path and WEB_MODEL_PATH.exists():
        path = str(WEB_MODEL_PATH)
    if not path:
        path = find_latest_checkpoint()
    if not path and not args.allow_random_weights:
        raise SystemExit("Không tìm thấy checkpoint. Truyền --checkpoint <file.pt>.")

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    model = ChessNet().to(device)
    digest = "random-weights"
    if path:
        load_checkpoint(path, model, device=device)
        digest = hashlib.sha256(Path(path).read_bytes()).hexdigest()[:12]
    model.eval()
    print(f"Model: {path or 'trọng số ngẫu nhiên'} ({digest}) | thiết bị: {device}")
    return model, {"checkpoint": Path(path).name if path else None, "sha256": digest}


# --------------------------------------------------------------------------- ván đấu
def termination(board, max_plies):
    """Trả về (điểm của Trắng, lý do) hoặc None. Luật hòa giống chess.js trên web."""
    if board.is_checkmate():
        return (0.0 if board.turn == chess.WHITE else 1.0), "checkmate"
    if board.is_stalemate():
        return 0.5, "stalemate"
    if board.is_insufficient_material():
        return 0.5, "insufficient"
    if board.is_repetition(3):
        return 0.5, "repetition"
    if board.halfmove_clock >= 100:
        return 0.5, "fifty_move"
    if board.ply() >= max_plies:
        return 0.5, "max_plies"
    return None


def play_game(white, black, opening, max_plies):
    board = chess.Board()
    for san in OPENINGS[opening]:
        board.push_san(san)
    key = object()
    while (end := termination(board, max_plies)) is None:
        player = white if board.turn == chess.WHITE else black
        board.push(player.move(board, key))
    return end[0], end[1], board.ply()


# --------------------------------------------------------------------------- Elo
def fit_elo(games, anchors):
    """games: [(trắng, đen, điểm trắng)]. anchors: {tên: Elo cố định}. -> {tên: Elo}"""
    free = sorted({n for g in games for n in g[:2]} - set(anchors))
    ratings = {**{n: PRIOR_MEAN for n in free}, **anchors}
    if not free:
        return ratings
    names = free + [n for n in anchors]
    index = {n: i for i, n in enumerate(names)}
    w = np.array([index[g[0]] for g in games])
    b = np.array([index[g[1]] for g in games])
    s = np.array([g[2] for g in games], dtype=float)
    r = np.array([ratings[n] for n in names], dtype=float)
    k = len(free)
    for _ in range(200):
        e = 1 / (1 + 10 ** ((r[b] - r[w]) / 400))
        grad = np.zeros(len(names))
        np.add.at(grad, w, C * (s - e))
        np.add.at(grad, b, -C * (s - e))
        info = np.zeros((len(names), len(names)))
        h = C * C * e * (1 - e)
        for i, j, sign in ((w, w, 1), (b, b, 1), (w, b, -1), (b, w, -1)):
            np.add.at(info, (i, j), sign * h)
        grad = grad[:k] - (r[:k] - PRIOR_MEAN) / PRIOR_SD ** 2
        info = info[:k, :k] + np.eye(k) / PRIOR_SD ** 2
        step = np.clip(np.linalg.solve(info, grad), -200, 200)
        r[:k] += step
        if np.abs(step).max() < 0.01:
            break
    return {n: float(r[index[n]]) for n in names}


def bootstrap(games_rows, anchors, rounds, seed):
    """Lấy mẫu lại theo từng cặp (đối thủ, khai cuộc) -> khoảng tin cậy 95%."""
    strata = defaultdict(lambda: defaultdict(list))
    for g in games_rows:
        pair = tuple(sorted((g["white"], g["black"])))
        strata[pair][g["opening"]].append((g["white"], g["black"], g["score"]))
    rng = random.Random(seed)
    samples = defaultdict(list)
    for _ in range(rounds):
        resampled = []
        for blocks in strata.values():
            blocks = list(blocks.values())
            for block in rng.choices(blocks, k=len(blocks)):
                resampled.extend(block)
        for name, value in fit_elo(resampled, anchors).items():
            samples[name].append(value)
    return {n: (float(np.percentile(v, 2.5)), float(np.percentile(v, 97.5)))
            for n, v in samples.items()}


def record_of(games, name, opponents=None):
    win = draw = loss = 0
    for g in games:
        if name not in (g["white"], g["black"]):
            continue
        other = g["black"] if g["white"] == name else g["white"]
        if opponents is not None and other not in opponents:
            continue
        score = g["score"] if g["white"] == name else 1 - g["score"]
        win, draw, loss = win + (score == 1), draw + (score == 0.5), loss + (score == 0)
    return win, draw, loss


# --------------------------------------------------------------------------- giải đấu
FIELDS = ["white", "black", "opening", "score", "reason", "plies"]


class Tournament:
    def __init__(self, path, players, max_plies):
        self.path, self.players, self.max_plies = path, players, max_plies
        self.games = []
        if path.exists():
            with open(path, newline="", encoding="utf-8") as f:
                for row in csv.DictReader(f):
                    row.update(opening=int(row["opening"]), score=float(row["score"]),
                               plies=int(row["plies"]))
                    self.games.append(row)
            print(f"Tiếp tục: đã có {len(self.games)} ván trong {path}")

    def count(self, a, b):
        return sum({g["white"], g["black"]} == {a, b} for g in self.games)

    def play(self, a, b):
        """Ván tiếp theo giữa a và b: ván chẵn a cầm Trắng, ván lẻ đổi màu, cùng khai cuộc."""
        n = self.count(a, b)
        opening = (n // 2) % len(OPENINGS)
        white, black = (a, b) if n % 2 == 0 else (b, a)
        start = time.time()
        score, reason, plies = play_game(self.players[white], self.players[black],
                                         opening, self.max_plies)
        row = dict(white=white, black=black, opening=opening, score=score,
                   reason=reason, plies=plies)
        new_file = not self.path.exists()
        with open(self.path, "a", newline="", encoding="utf-8") as f:
            writer = csv.DictWriter(f, fieldnames=FIELDS)
            if new_file:
                writer.writeheader()
            writer.writerow(row)
        self.games.append(row)
        print(f"[{len(self.games):4d}] {white:>10} - {black:<10} {score:>3}  "
              f"{reason:<12} {plies:3d} ply  {time.time() - start:5.1f}s", flush=True)

    def estimates(self, anchors):
        return fit_elo([(g["white"], g["black"], g["score"]) for g in self.games], anchors)


# --------------------------------------------------------------------------- báo cáo
def summarize(t, levels, anchors, args):
    ratings = t.estimates(anchors)
    ci = bootstrap(t.games, anchors, args.bootstrap, args.seed)
    rows = []
    for level in levels:
        name = f"AI-L{level['id']}"
        win, draw, loss = record_of(t.games, name)
        n = win + draw + loss
        if not n:
            continue
        score = (win + 0.5 * draw) / n
        low, high = ci[name]
        player = t.players[name]
        problems = []
        if n < 30:
            problems.append("dưới 30 ván")
        if not 0.05 <= score <= 0.95:
            problems.append("thắng/thua gần tuyệt đối")
        if high - low > 300:
            problems.append("khoảng tin cậy quá rộng")
        rows.append({**level, "elo": ratings[name], "ci95": [low, high], "games": n,
                     "wins": win, "draws": draw, "losses": loss, "score": score,
                     "sec_per_move": player.seconds / player.moves if player.moves else None,
                     "problems": problems})
    helpers = [{"name": n, "elo": ratings[n], "ci95": list(ci[n]), "anchor": n in anchors}
               for n in ratings if not n.startswith("AI-")]
    return rows, sorted(helpers, key=lambda h: h["elo"])


def write_report(out, t, rows, helpers, meta, args):
    lines = ["# Đo Elo của AI bằng Stockfish", "",
             f"- Engine mốc: {meta['stockfish']}, {args.sf_time}s/nước, 1 luồng",
             f"- Model: {meta['checkpoint']} (sha256 {meta['sha256']})",
             f"- Tổng số ván: {len(t.games)}; số khai cuộc: {len(OPENINGS)}; "
             f"hòa do chạm {args.max_plies} ply: "
             f"{sum(g['reason'] == 'max_plies' for g in t.games)}",
             "", "## Kết quả theo mức độ", "",
             "| Mức | Simulations | Elo | KTC 95% | Ván | Thắng-Hòa-Thua | Điểm | Giây/nước | Ghi chú |",
             "|---|---|---|---|---|---|---|---|---|"]
    for r in rows:
        sec = f"{r['sec_per_move']:.2f}" if r["sec_per_move"] is not None else "—"
        lines.append(
            f"| {r['label']} | {r['simulations']} | {r['elo']:.0f} | "
            f"{r['ci95'][0]:.0f} … {r['ci95'][1]:.0f} | {r['games']} | "
            f"{r['wins']}-{r['draws']}-{r['losses']} | {r['score']:.0%} | {sec} | "
            f"{', '.join(r['problems']) or 'đạt'} |")
    lines += ["", "## Đối thủ dùng để đo", "", "| Đối thủ | Elo | KTC 95% |", "|---|---|---|"]
    for h in helpers:
        span = "mốc cố định" if h["anchor"] else f"{h['ci95'][0]:.0f} … {h['ci95'][1]:.0f}"
        lines.append(f"| {h['name']} | {h['elo']:.0f} | {span} |")
    lines += ["", "## Đối đầu trực tiếp (theo mức AI)", "",
              "| Mức | Đối thủ | Thắng-Hòa-Thua |", "|---|---|---|"]
    names = sorted({n for g in t.games for n in (g["white"], g["black"])})
    for r in rows:
        me = f"AI-L{r['id']}"
        for other in names:
            win, draw, loss = record_of(t.games, me, {other})
            if win + draw + loss:
                lines.append(f"| {r['label']} | {other} | {win}-{draw}-{loss} |")
    lines += [
        "", "## Giới hạn của phép đo (nên nêu trong báo cáo)", "",
        "- UCI_Elo của Stockfish được hiệu chuẩn theo thang CCRL 40/4 (xếp hạng engine) ở thời gian "
        "suy nghĩ dài hơn nhiều so với phép đo này. Con số trên là Elo *tương đối theo thang đó*, "
        "không tương đương Elo FIDE, Lichess hay Elo người chơi trên web.",
        "- Elo dưới 1320 được suy ra gián tiếp qua các đối thủ bậc thang nên sai số lớn hơn.",
        "- KTC 95% chỉ phản ánh sai số lấy mẫu của các ván, không gồm sai số của mốc Stockfish.",
        "- Mô hình Elo giả định sức mạnh có tính bắc cầu; engine yếu có thể không đúng hoàn toàn.",
    ]
    (out / "calibration_report.md").write_text("\n".join(lines) + "\n", encoding="utf-8")


def plot(out, rows):
    try:
        import matplotlib
        matplotlib.use("Agg")
        import matplotlib.pyplot as plt
    except ImportError:
        return
    if not rows:
        return
    x = [r["simulations"] for r in rows]
    y = [r["elo"] for r in rows]
    err = [[max(0, r["elo"] - r["ci95"][0]) for r in rows],
           [max(0, r["ci95"][1] - r["elo"]) for r in rows]]
    plt.figure(figsize=(8, 5))
    plt.errorbar(x, y, yerr=err, marker="o", capsize=4)
    plt.xscale("log")
    plt.xticks(x, x)
    plt.xlabel("Số simulations MCTS mỗi nước (thang log)")
    plt.ylabel("Elo ước tính (thang UCI_Elo của Stockfish)")
    plt.title("Sức mạnh của AI theo số simulations (KTC 95%)")
    plt.grid(alpha=0.3)
    plt.tight_layout()
    plt.savefig(out / "calibration.png", dpi=150)
    plt.close()


def apply_to_levels(path, rows):
    """Ghi elo (làm tròn 50) vào levels.ts, chỉ cho các mức đo đạt."""
    raw = Path(path).read_bytes().decode("utf-8")
    for r in rows:
        if r["problems"]:
            print(f"  Bỏ qua mức {r['label']}: {', '.join(r['problems'])}")
            continue
        elo = int(round(r["elo"] / 50) * 50)
        pattern = (rf'(\{{\s*id:\s*"{re.escape(r["id"])}",[^}}]*?simulations:\s*{r["simulations"]})'
                   rf'(?:,\s*elo:\s*-?\d+)?')
        raw, n = re.subn(pattern, rf"\g<1>, elo: {elo}", raw)
        print(f"  Mức {r['label']}: elo = {elo}" if n == 1 else f"  Không sửa được mức {r['label']}")
    Path(path).write_bytes(raw.encode("utf-8"))


# --------------------------------------------------------------------------- main
def main():
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description="Đo Elo các mức độ AI bằng Stockfish")
    ap.add_argument("--checkpoint", help="File .pt (mặc định: giống run_web.py)")
    ap.add_argument("--stockfish", help="Đường dẫn tới Stockfish")
    ap.add_argument("--levels-file", default=str(LEVELS_TS))
    ap.add_argument("--only", nargs="+", help="Chỉ đo các id mức độ này, vd: --only 1 2")
    ap.add_argument("--games", type=int, default=60, help="Số ván mỗi mức đấu với mốc/bậc thang")
    ap.add_argument("--ladder-games", type=int, default=40, help="Số ván mỗi cặp bậc thang")
    ap.add_argument("--level-games", type=int, default=20, help="Số ván giữa 2 mức kề nhau")
    ap.add_argument("--sf-time", type=float, default=0.1, help="Giây/nước của Stockfish mốc")
    ap.add_argument("--max-plies", type=int, default=300)
    ap.add_argument("--bootstrap", type=int, default=500)
    ap.add_argument("--seed", type=int, default=0)
    ap.add_argument("--out-dir", default=None)
    ap.add_argument("--quick", action="store_true", help="Chạy thử, số liệu KHÔNG dùng được")
    ap.add_argument("--apply", action="store_true", help="Ghi elo vào levels.ts")
    ap.add_argument("--allow-random-weights", action="store_true", help="Chỉ để kiểm thử")
    args = ap.parse_args()
    if args.quick:
        args.games, args.ladder_games, args.level_games, args.bootstrap = 4, 4, 2, 50
    if args.apply and (args.quick or args.allow_random_weights):
        raise SystemExit("--apply không dùng được với --quick hoặc --allow-random-weights.")

    random.seed(args.seed + int(time.time()))
    out = Path(args.out_dir or RESULTS_DIR / ("calibration_quick" if args.quick else "calibration"))
    out.mkdir(parents=True, exist_ok=True)

    levels = load_levels(args.levels_file)
    if args.only:
        levels = [lv for lv in levels if lv["id"] in args.only]
    sf_path = find_stockfish(args.stockfish)
    model, model_info = load_model(args)

    players = {"Random": RandomPlayer("Random")}
    for pct in SF_MIX:
        name = f"SF-mix{pct}"
        players[name] = StockfishPlayer(name, sf_path, chess.engine.Limit(depth=1), random_pct=pct)
    for elo in SF_ANCHORS:
        name = f"SF-{elo}"
        players[name] = StockfishPlayer(
            name, sf_path, chess.engine.Limit(time=args.sf_time),
            {"UCI_LimitStrength": True, "UCI_Elo": elo}, anchor=elo)
    opponents = list(players)
    for level in levels:
        player = AIPlayer(level, model)
        players[player.name] = player
    anchors = {n: p.anchor for n, p in players.items() if p.anchor}

    try:
        # Ván cũ chỉ dùng lại được nếu cùng model và cùng cấu hình
        meta = {**model_info, "stockfish": players["SF-1320"].engine.id.get("name"),
                "sf_time": args.sf_time, "max_plies": args.max_plies,
                "simulations": {lv["id"]: lv["simulations"] for lv in load_levels(args.levels_file)}}
        meta_path = out / "meta.json"
        if meta_path.exists() and json.loads(meta_path.read_text(encoding="utf-8")) != meta:
            raise SystemExit(f"Cấu hình khác với lần đo trước trong {out}. Dùng --out-dir khác.")
        meta_path.write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")

        t = Tournament(out / "games.csv", players, args.max_plies)

        print("\n== Bậc thang ==")
        ladder = ["Random"] + [f"SF-mix{p}" for p in SF_MIX] + ["SF-1320"]
        pairs = list(zip(ladder, ladder[1:])) + [("SF-mix10", "SF-1320"), ("SF-mix5", "SF-1500")]
        for a, b in pairs:
            while t.count(a, b) < args.ladder_games:
                t.play(a, b)

        for level in levels:
            me = f"AI-L{level['id']}"
            print(f"\n== {me} ({level['label']}, {level['simulations']} simulations) ==")
            while sum(record_of(t.games, me, set(opponents))) < args.games:
                # Đối thủ có Elo gần nhất cho nhiều thông tin nhất; chơi theo cặp đổi màu
                half = next((o for o in opponents if t.count(me, o) % 2), None)
                if half is None:
                    r = t.estimates(anchors)
                    half = min(opponents, key=lambda o: abs(r.get(o, PRIOR_MEAN) - r.get(me, PRIOR_MEAN)))
                t.play(me, half)

        for low, high in zip(levels, levels[1:]):
            a, b = f"AI-L{low['id']}", f"AI-L{high['id']}"
            while t.count(a, b) < args.level_games:
                t.play(a, b)

        rows, helpers = summarize(t, levels, anchors, args)
        (out / "calibration.json").write_text(
            json.dumps({"meta": meta, "levels": rows, "opponents": helpers},
                       ensure_ascii=False, indent=2), encoding="utf-8")
        write_report(out, t, rows, helpers, meta, args)
        plot(out, rows)

        print("\n== Kết quả ==")
        for r in rows:
            print(f"{r['label']:<8} sim={r['simulations']:<4} Elo {r['elo']:6.0f} "
                  f"[{r['ci95'][0]:.0f}, {r['ci95'][1]:.0f}]  {', '.join(r['problems'])}")
        if any(a["elo"] > b["elo"] for a, b in zip(rows, rows[1:])):
            print("CẢNH BÁO: Elo không tăng theo mức độ (nhiễu, hoặc thêm simulations không giúp).")
        print(f"Báo cáo: {out / 'calibration_report.md'}")
        if args.apply:
            print("\nGhi vào", args.levels_file)
            apply_to_levels(args.levels_file, rows)
    finally:
        for player in players.values():
            if isinstance(player, StockfishPlayer):
                player.engine.quit()


if __name__ == "__main__":
    main()
